#!/usr/bin/env python3
"""
Vault — резервные копии iPhone.

Нативное окно (pywebview) с веб-интерфейсом (папка web/) и Python-логикой
(imobile — бэкап/восстановление через libimobiledevice, extractor — просмотр
и извлечение данных из копии).

Запуск:
    pip install pywebview
    python app.py
"""

from __future__ import annotations

import os
import sys
import json
import threading
import plistlib

import webview

import imobile
import extractor
import tray as traymod
import appdata
import passwords as pwmod
import android as androidmod
import updates as updatesmod
import tempfile
import shutil
import webbrowser

__version__ = "1.2.3"

# В собранном приложении (PyInstaller) ресурсы лежат рядом с исполняемым
# файлом в sys._MEIPASS; в обычном запуске — рядом с app.py.
if getattr(sys, "frozen", False):
    _BASE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(sys.executable)))
else:
    _BASE = os.path.dirname(os.path.abspath(__file__))

WEB_DIR = os.path.join(_BASE, "web")
DEFAULT_BASE = os.path.join(os.path.expanduser("~"), "iPhoneBackups")


# --- постоянные настройки (сохраняются между запусками) --------------------
def _config_dir() -> str:
    if sys.platform.startswith("win"):
        root = os.environ.get("APPDATA") or os.path.expanduser("~")
        return os.path.join(root, "Vault")
    if sys.platform == "darwin":
        return os.path.join(os.path.expanduser("~"),
                            "Library", "Application Support", "Vault")
    root = os.environ.get("XDG_CONFIG_HOME") or \
        os.path.join(os.path.expanduser("~"), ".config")
    return os.path.join(root, "vault")


def _config_path() -> str:
    return os.path.join(_config_dir(), "config.json")


def _load_config() -> dict:
    try:
        with open(_config_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except Exception:  # noqa: BLE001  (нет файла / битый json — не беда)
        return {}


def _save_config(cfg: dict) -> None:
    try:
        os.makedirs(_config_dir(), exist_ok=True)
        with open(_config_path(), "w", encoding="utf-8") as fh:
            json.dump(cfg, fh, ensure_ascii=False, indent=2)
    except Exception:  # noqa: BLE001
        pass


def _fmt(n: float) -> str:
    for u in ("Б", "КБ", "МБ", "ГБ"):
        if n < 1024 or u == "ГБ":
            return f"{int(n)} Б" if u == "Б" else f"{n:.1f} {u}"
        n /= 1024
    return f"{n:.1f} ГБ"


def _free_space(path: str):
    """Свободно байт на диске назначения (ищем ближайшую существующую папку)."""
    p = os.path.abspath(path)
    while p and not os.path.isdir(p):
        parent = os.path.dirname(p)
        if parent == p:
            break
        p = parent
    return shutil.disk_usage(p).free


class Api:
    def __init__(self):
        self._cfg = _load_config()
        saved = self._cfg.get("dest")
        self.base = saved if isinstance(saved, str) and saved else DEFAULT_BASE
        self.window: webview.Window | None = None
        self.runner = None
        self._dev: imobile.Device | None = None
        self.tray = None
        self._busy = False
        self._ab_cancel = threading.Event()

    # --- мост в JS -------------------------------------------------------
    def _js(self, fn: str, *args) -> None:
        if not self.window:
            return
        payload = ",".join(json.dumps(a, ensure_ascii=False) for a in args)
        try:
            self.window.evaluate_js(f"window.{fn}&&window.{fn}({payload})")
        except Exception:
            pass

    # --- устройство / копии ---------------------------------------------
    def get_config(self):
        enc = False
        if self._dev:
            enc = imobile.is_encryption_enabled(self._dev.udid) is True
        return {"dest": self.base, "encryption": enc}

    def get_device(self):
        missing = imobile.missing_tools()
        if missing:
            return {"error": "no_tools", "missing": missing, "os": sys.platform}
        devs = imobile.list_devices()
        self._dev = devs[0] if devs else None
        if not self._dev:
            return None
        d = self._dev
        info = {"name": d.name, "model": _model(d.model), "ios": d.ios,
                "udid": d.udid}
        try:
            cap, used = imobile.disk_usage(d.udid)
            if cap and used is not None:
                info["capacity"] = cap
                info["used"] = used
        except Exception:  # noqa: BLE001
            pass
        return info

    def list_backups(self):
        if not self._dev:
            devs = imobile.list_devices()
            self._dev = devs[0] if devs else None
        if not self._dev:
            return []
        out = []
        for b in imobile.list_backups(self.base, self._dev.udid):
            out.append({
                "date": b.when.strftime("%d.%m.%Y %H:%M"),
                "size": _fmt(b.size), "path": b.path, "udid": b.udid,
                "encrypted": _backup_encrypted(b.path, b.udid),
            })
        return out

    def choose_dir(self):
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if res:
            self.base = res[0] if isinstance(res, (list, tuple)) else res
            self._cfg["dest"] = self.base
            _save_config(self._cfg)          # запомнить между запусками
        return self.base

    def delete_backup(self, path):
        """Удалить сохранённую копию. Только папку внутри каталога копий."""
        try:
            if not path:
                return {"error": "bad_path"}
            real = os.path.realpath(path)
            base = os.path.realpath(self.base)
            # защита: нельзя удалить сам каталог копий или что-то вне его
            if real == base or os.path.commonpath([real, base]) != base:
                return {"error": "outside"}
            if not os.path.isdir(real):
                return {"error": "not_found"}
            shutil.rmtree(real)
            return {"ok": True}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}

    def check_space(self):
        """Перед бэкапом: хватает ли места на диске назначения под копию."""
        try:
            free = _free_space(self.base)
        except Exception:  # noqa: BLE001  (не смогли узнать — не мешаем)
            return {"ok": True}
        need = None
        if self._dev:
            try:
                _cap, need = imobile.disk_usage(self._dev.udid)
            except Exception:  # noqa: BLE001
                need = None
        if need and free is not None and free < need:
            return {"ok": False, "free": free, "need": need,
                    "free_h": _fmt(free), "need_h": _fmt(need)}
        return {"ok": True, "free": free}

    # --- бэкап -----------------------------------------------------------
    def start_backup(self, encrypt=False, password=""):
        dev = self._dev
        if not dev:
            self._js("vaultError", "Устройство не найдено")
            return
        if not imobile.is_paired(dev.udid):
            ok, msg = imobile.pair(dev.udid)
            self._js("vaultLog", msg)
            if not ok:
                self._js("vaultError", "Подтвердите «Доверять» на телефоне")
                return
        dest = imobile.new_backup_dir(self.base, dev.name)
        if encrypt:
            cur = imobile.is_encryption_enabled(dev.udid)
            if cur is not True:
                if not password:
                    self._js("vaultError", "Введите пароль шифрования")
                    return
                ok, msg = imobile.set_encryption(dev.udid, True, password, dest)
                self._js("vaultLog", msg)
                if not ok:
                    self._js("vaultError", msg)
                    return
        self.runner = imobile.BackupRunner(dev.udid, dest)
        self._js("vaultStart")
        self._busy = True
        if self.tray:
            self.tray.set_busy("Бэкап…")
        self.runner.start(
            on_progress=lambda p: self._progress(p),
            on_log=lambda s: self._js("vaultLog", s),
            on_speed=lambda s, b, t: self._js("vaultSpeed", s, b, t),
            on_done=lambda ok, m: self._on_done(ok, m),
            on_resume=lambda kind: self._resume(kind),
        )

    def _resume(self, kind):
        self._js("vaultResume", kind)
        if self.tray:
            if kind == "lost":
                self.tray.set_busy("Переподключение…")
            else:
                self.tray.set_busy("Бэкап…")

    def _progress(self, p):
        self._js("vaultProgress", p)
        if self.tray:
            try:
                self.tray.set_progress(float(p))
            except Exception:  # noqa: BLE001
                pass

    def _on_done(self, ok, msg):
        self._busy = False
        self._js("vaultDone", bool(ok), msg)
        if self.tray:
            self.tray.set_idle()

    def cancel(self):
        if self.runner:
            self.runner.cancel()

    def restore(self, path, password=""):
        dev = self._dev
        if not dev:
            self._js("vaultError", "Устройство не найдено")
            return
        self.runner = imobile.RestoreRunner(dev.udid, path, password=password or "")
        self._js("vaultStart", "restore")
        self._busy = True
        if self.tray:
            self.tray.set_busy("Восстановление…")
        self.runner.start(
            on_progress=lambda p: self._progress(p),
            on_log=lambda s: self._js("vaultLog", s),
            on_speed=lambda s, b, t: self._js("vaultSpeed", s, b, t),
            on_done=lambda ok, m: self._on_done(ok, m),
            on_resume=lambda kind: self._resume(kind),
        )

    # --- просмотр / извлечение ------------------------------------------
    def _archive(self, path):
        return extractor.BackupArchive(os.path.join(path, self._dev.udid))

    def categories(self, path):
        if not self._dev:
            return {"error": "Устройство не найдено"}
        try:
            cats = self._archive(path).categories()
        except extractor.BackupEncryptedError as e:
            return {"error": str(e)}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"cats": [{"key": c.key, "title": c.title, "count": c.count}
                         for c in cats]}

    def list_items(self, path, category):
        if not self._dev:
            return {"error": "Устройство не найдено"}
        try:
            items = self._archive(path).list_items(category)
        except extractor.BackupEncryptedError as e:
            return {"error": str(e)}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"items": items}

    def extract_items(self, path, category, ids):
        """Извлечь выбранные объекты. Папку выбирает пользователь."""
        if not self._dev:
            return {"error": "Устройство не найдено"}
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"cancelled": True}
        dest = res[0] if isinstance(res, (list, tuple)) else res
        try:
            n = self._archive(path).extract_selected(category, ids or [], dest)
        except extractor.BackupEncryptedError as e:
            return {"error": str(e)}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"n": n, "dest": dest}

    # --- доступные доп-возможности (для интерфейса) ----------------------
    def capabilities(self):
        return {"appdata": appdata.available(), "passwords": pwmod.available()}

    # --- пароли из зашифрованной копии ----------------------------------
    def read_passwords(self, path, password):
        if not pwmod.available():
            return {"error": "lib_missing"}
        if not self._dev:
            return {"error": "Устройство не найдено"}
        return pwmod.read_passwords(path, self._dev.udid, password or "")

    def export_passwords(self, items):
        res = self.window.create_file_dialog(
            webview.SAVE_DIALOG, save_filename="passwords.csv")
        if not res:
            return {"cancelled": True}
        dest = res if isinstance(res, str) else res[0]
        try:
            n = pwmod.export_csv(items or [], dest)
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"n": n, "dest": dest}

    # --- данные приложений вживую (AFC / house_arrest) ------------------
    def apps_list(self):
        if not appdata.available():
            return {"error": "lib_missing"}
        if not self._dev:
            self.get_device()
        if not self._dev:
            return {"error": "Устройство не найдено"}
        try:
            return {"apps": appdata.list_apps(self._dev.udid)}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}

    def app_browse(self, bundle, path="/", documents_only=False):
        if not appdata.available() or not self._dev:
            return {"error": "Недоступно"}
        try:
            entries = appdata.list_dir(self._dev.udid, bundle, path or "/",
                                       bool(documents_only))
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"entries": entries, "path": path or "/"}

    def app_extract(self, bundle, path="/", documents_only=False):
        if not appdata.available() or not self._dev:
            return {"error": "Недоступно"}
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"cancelled": True}
        dest = res[0] if isinstance(res, (list, tuple)) else res
        udid = self._dev.udid

        def _work():
            self._js("vaultAppStart")
            try:
                n = appdata.extract(
                    udid, bundle, path or "/", dest,
                    documents_only=bool(documents_only),
                    on_log=lambda s: self._js("vaultLog", s),
                    on_progress=lambda i: self._js("vaultAppProgress", i),
                )
                self._js("vaultAppDone", True, n, dest)
            except Exception as e:  # noqa: BLE001
                self._js("vaultAppDone", False, 0, str(e))

        threading.Thread(target=_work, daemon=True).start()
        return {"started": True, "dest": dest}

    def app_extract_sel(self, bundle, paths, documents_only=False):
        """Извлечь выбранные файлы/папки приложения в одну выбранную папку."""
        if not appdata.available() or not self._dev:
            return {"error": "Недоступно"}
        paths = [p for p in (paths or []) if p]
        if not paths:
            return {"error": "Ничего не выбрано"}
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"cancelled": True}
        dest = res[0] if isinstance(res, (list, tuple)) else res
        udid = self._dev.udid

        def _work():
            self._js("vaultAppStart")
            try:
                n = appdata.extract_many(
                    udid, bundle, paths, dest,
                    documents_only=bool(documents_only),
                    on_log=lambda s: self._js("vaultLog", s),
                    on_progress=lambda i: self._js("vaultAppProgress", i),
                )
                self._js("vaultAppDone", True, n, dest)
            except Exception as e:  # noqa: BLE001
                self._js("vaultAppDone", False, 0, str(e))

        threading.Thread(target=_work, daemon=True).start()
        return {"started": True, "dest": dest}

    def app_upload(self, bundle, remote_path="/", documents_only=False):
        """Залить выбранные файлы с компьютера в текущую папку приложения."""
        if not appdata.available() or not self._dev:
            return {"error": "Недоступно"}
        res = self.window.create_file_dialog(webview.OPEN_DIALOG,
                                             allow_multiple=True)
        if not res:
            return {"cancelled": True}
        files = list(res) if isinstance(res, (list, tuple)) else [res]
        udid = self._dev.udid

        def _work():
            self._js("vaultAppUpStart", len(files))
            try:
                n = appdata.push_files(
                    udid, bundle, files, remote_path or "/",
                    documents_only=bool(documents_only),
                    on_log=lambda s: self._js("vaultLog", s),
                    on_progress=lambda i: self._js("vaultAppProgress", i),
                )
                self._js("vaultAppUploaded", True, n, remote_path or "/")
            except Exception as e:  # noqa: BLE001
                self._js("vaultAppUploaded", False, 0, str(e))

        threading.Thread(target=_work, daemon=True).start()
        return {"started": True, "count": len(files)}

    # --- мост Android -> iPhone -----------------------------------------
    def android_available(self):
        return {"adb": androidmod.available()}

    def android_devices(self):
        if not androidmod.available():
            return {"error": "adb_missing"}
        return {"devices": androidmod.list_devices()}

    def android_scan(self, serial):
        if not androidmod.available():
            return {"error": "adb_missing"}
        try:
            return {"counts": androidmod.scan(serial)}
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}

    def android_cancel(self):
        self._ab_cancel.set()

    def android_bridge(self, serial, categories):
        if not androidmod.available():
            return {"error": "adb_missing"}
        cats = set(categories or [])
        media = {c for c in ("photos", "videos") if c in cats}
        folder = {c for c in ("files", "music", "contacts") if c in cats}
        if not media and not folder:
            return {"error": "nothing"}

        udid = None
        if media:
            if not self._dev:
                self.get_device()
            if not self._dev:
                return {"error": "no_iphone"}
            udid = self._dev.udid

        dest = None
        if folder:
            res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
            if not res:
                return {"cancelled": True}
            dest = res[0] if isinstance(res, (list, tuple)) else res

        self._ab_cancel.clear()
        threading.Thread(
            target=self._android_worker,
            args=(serial, media, folder, udid, dest), daemon=True,
        ).start()
        return {"started": True, "dest": dest}

    def _ab_prog(self, pct, done, total, speed, f):
        self._js("vaultAbProgress", pct,
                 {"done": done, "total": total, "speed": speed, "file": f})

    def _android_worker(self, serial, media, folder, udid, dest):
        cancelled = self._ab_cancel.is_set
        summary = {"phone": 0, "skipped": 0, "folder": dest, "folder_n": 0,
                   "contacts": 0}
        staging = None
        try:
            self._js("vaultAbStart")

            if media:
                staging = tempfile.mkdtemp(prefix="vault_android_")
                self._js("vaultAbPhase", "pull_media")
                dirs = sorted(set(
                    androidmod.DIRS["photos"] + androidmod.DIRS["videos"]))
                androidmod.pull_dirs(
                    serial, dirs, staging, on_progress=self._ab_prog,
                    on_log=lambda s: self._js("vaultLog", s), cancelled=cancelled)
                if cancelled():
                    self._js("vaultAbDone", False, "cancelled")
                    return
                files = androidmod.collect_media(
                    staging, want_video="videos" in media,
                    want_photo="photos" in media)
                # проверка свободного места на iPhone
                need = 0
                for fp in files:
                    try:
                        need += os.path.getsize(fp)
                    except OSError:
                        pass
                free = appdata.free_space(udid)
                if free and need and free < need:
                    self._js("vaultAbDone", False,
                             {"error": "no_space", "need": need, "free": free})
                    return
                self._js("vaultAbPhase", "push")
                res = appdata.push_media(
                    udid, files, on_log=lambda s: self._js("vaultLog", s),
                    on_progress=self._ab_prog)
                summary["phone"] = res.get("n", 0)
                summary["skipped"] = res.get("skipped", 0)

            if folder and not cancelled():
                self._js("vaultAbPhase", "pull_folder")
                dirs = []
                if "files" in folder:
                    dirs += androidmod.DIRS["files"]
                if "music" in folder:
                    dirs += androidmod.DIRS["music"]
                if dirs:
                    summary["folder_n"] = androidmod.pull_dirs(
                        serial, sorted(set(dirs)), dest, on_progress=self._ab_prog,
                        on_log=lambda s: self._js("vaultLog", s), cancelled=cancelled)
                if "contacts" in folder and not cancelled():
                    self._js("vaultAbPhase", "contacts")
                    vcf = os.path.join(dest, "contacts.vcf")
                    summary["contacts"] = androidmod.export_contacts(
                        serial, vcf, on_log=lambda s: self._js("vaultLog", s))

            self._js("vaultAbDone", True, summary)
        except Exception as e:  # noqa: BLE001
            self._js("vaultAbDone", False, str(e))
        finally:
            if staging:
                try:
                    shutil.rmtree(staging, ignore_errors=True)
                except Exception:  # noqa: BLE001
                    pass

    # --- импорт фото/видео с компьютера на iPhone -----------------------
    def import_media(self):
        """Выбрать папку на компьютере и залить из неё фото/видео в медиатеку iPhone.

        Единственный путь дозаписи на iPhone по USB без джейлбрейка — медиатека
        (DCIM) через AFC; контакты/календарь так добавить в iOS нельзя.
        """
        if not self._dev:
            self.get_device()
        if not self._dev:
            return {"error": "no_iphone"}
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"cancelled": True}
        folder = res[0] if isinstance(res, (list, tuple)) else res
        threading.Thread(
            target=self._import_worker, args=(self._dev.udid, folder), daemon=True,
        ).start()
        return {"started": True, "folder": folder}

    def _imp_prog(self, pct, done, total, speed, f):
        self._js("vaultImpProgress", pct,
                 {"done": done, "total": total, "speed": speed, "file": f})

    def _import_worker(self, udid, folder):
        try:
            self._js("vaultImpStart")
            files = androidmod.collect_media(folder, want_video=True, want_photo=True)
            self._push_media_files(udid, files)
        except Exception as e:  # noqa: BLE001
            self._js("vaultImpDone", False, {"error": "failed", "msg": str(e)})

    def _push_media_files(self, udid, files):
        """Проверка свободного места + заливка медиа на iPhone + итог (vaultImp*)."""
        if not files:
            self._js("vaultImpDone", False, {"error": "no_media"})
            return
        need = 0
        for fp in files:
            try:
                need += os.path.getsize(fp)
            except OSError:
                pass
        free = appdata.free_space(udid)
        if free and need and free < need:
            self._js("vaultImpDone", False,
                     {"error": "no_space", "need": need, "free": free})
            return
        res = appdata.push_media(
            udid, files, on_log=lambda s: self._js("vaultLog", s),
            on_progress=self._imp_prog)
        self._js("vaultImpDone", True,
                 {"n": res.get("n", 0), "skipped": res.get("skipped", 0)})

    # --- перенос фото/видео с другого iPhone (через копию) --------------
    def transfer_media(self):
        """Выборочный перенос iPhone→iPhone: фото/видео из копии старого iPhone
        заливаются на подключённый (новый). Ничего не стирает."""
        if not self._dev:
            self.get_device()
        if not self._dev:
            return {"error": "no_iphone"}
        res = self.window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"cancelled": True}
        folder = res[0] if isinstance(res, (list, tuple)) else res
        arch_dir = self._resolve_archive_dir(folder)
        if not arch_dir:
            return {"error": "no_backup"}
        threading.Thread(target=self._transfer_worker,
                         args=(self._dev.udid, arch_dir), daemon=True).start()
        return {"started": True}

    @staticmethod
    def _resolve_archive_dir(folder):
        """Папка копии с Manifest.db: сама выбранная либо её единственная
        подпапка-копия (каталоги <udid>)."""
        if not folder or not os.path.isdir(folder):
            return None
        if os.path.exists(os.path.join(folder, "Manifest.db")):
            return folder
        subs = []
        try:
            for name in sorted(os.listdir(folder)):
                d = os.path.join(folder, name)
                if os.path.isdir(d) and os.path.exists(os.path.join(d, "Manifest.db")):
                    subs.append(d)
        except OSError:
            return None
        return subs[0] if len(subs) == 1 else None

    def _transfer_worker(self, udid, arch_dir):
        staging = None
        try:
            self._js("vaultImpStart")
            staging = tempfile.mkdtemp(prefix="vault_transfer_")
            arch = extractor.BackupArchive(arch_dir)
            try:
                ids = [it["id"] for it in arch.list_photos()]
                if not ids:
                    self._js("vaultImpDone", False, {"error": "no_media"})
                    return
                arch.extract_selected("photos", ids, staging)
            except extractor.BackupEncryptedError:
                self._js("vaultImpDone", False, {"error": "encrypted"})
                return
            files = androidmod.collect_media(staging, want_video=True, want_photo=True)
            self._push_media_files(udid, files)
        except Exception as e:  # noqa: BLE001
            self._js("vaultImpDone", False, {"error": "failed", "msg": str(e)})
        finally:
            if staging:
                shutil.rmtree(staging, ignore_errors=True)

    def open_folder(self, path):
        """Открыть папку в системном файловом менеджере."""
        if not path or not os.path.exists(path):
            return {"error": "not_found"}
        try:
            if sys.platform == "darwin":
                subprocess.Popen(["open", path])
            elif sys.platform.startswith("win"):
                os.startfile(path)  # type: ignore[attr-defined]  # noqa: S606
            else:
                subprocess.Popen(["xdg-open", path])
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"ok": True}

    def open_url(self, url):
        """Открыть ссылку в браузере по умолчанию."""
        if not url or not str(url).startswith(("http://", "https://")):
            return {"error": "bad_url"}
        try:
            webbrowser.open(url)
        except Exception as e:  # noqa: BLE001
            return {"error": str(e)}
        return {"ok": True}

    # --- версия и проверка обновлений -----------------------------------
    def app_version(self):
        return {"version": __version__}

    def check_update(self):
        """Проверить последний релиз на GitHub (тихо, без ошибок наружу)."""
        try:
            return updatesmod.check(__version__)
        except Exception:  # noqa: BLE001
            return {"update": False}

    def download_update(self):
        """Скачать установщик последнего релиза под текущую ОС и открыть папку.

        Файл не запускается автоматически — пользователь ставит его сам
        (безопаснее: подпись кода, права доступа). Возвращает {started} и
        шлёт ход загрузки колбэками vaultUpd*.
        """
        import urllib.request
        info = self.check_update()
        if not info.get("update"):
            return {"error": "no_update"}
        url = info.get("asset_url")
        if not url:
            # сборки под эту ОС в релизе нет — пусть откроется страница релиза
            return {"error": "no_asset", "url": info.get("url")}
        name = info.get("asset_name") or "Vault-update"
        dest_dir = os.path.join(os.path.expanduser("~"), "Downloads")
        if not os.path.isdir(dest_dir):
            dest_dir = os.path.expanduser("~")
        dest = os.path.join(dest_dir, name)

        def _work():
            self._js("vaultUpdStart")
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": "Vault-Updater"})
                with urllib.request.urlopen(req, timeout=60) as r, \
                        open(dest, "wb") as f:
                    total = int(r.headers.get("Content-Length") or 0)
                    done = 0
                    while True:
                        chunk = r.read(65536)
                        if not chunk:
                            break
                        f.write(chunk)
                        done += len(chunk)
                        if total:
                            self._js("vaultUpdProgress",
                                     round(done / total * 100))
                self._js("vaultUpdProgress", 100)
                try:
                    self.open_folder(os.path.dirname(dest))
                except Exception:  # noqa: BLE001
                    pass
                self._js("vaultUpdDone", True, dest)
            except Exception as e:  # noqa: BLE001
                try:
                    if os.path.exists(dest):
                        os.remove(dest)
                except Exception:  # noqa: BLE001
                    pass
                self._js("vaultUpdDone", False, str(e))

        threading.Thread(target=_work, daemon=True).start()
        return {"started": True, "dest": dest}


def _backup_encrypted(path: str, udid: str) -> bool:
    """Зашифрована ли копия — по флагу IsEncrypted в Manifest.plist."""
    mp = os.path.join(path, udid, "Manifest.plist")
    try:
        with open(mp, "rb") as fh:
            return bool(plistlib.load(fh).get("IsEncrypted"))
    except Exception:  # noqa: BLE001
        return False


def _model(product_type: str) -> str:
    """Короткое человекочитаемое имя по ProductType, если известно."""
    names = {
        "iPhone16,2": "iPhone 15 Pro Max", "iPhone16,1": "iPhone 15 Pro",
        "iPhone15,5": "iPhone 15 Plus", "iPhone15,4": "iPhone 15",
        "iPhone15,3": "iPhone 14 Pro Max", "iPhone15,2": "iPhone 14 Pro",
        "iPhone14,8": "iPhone 14 Plus", "iPhone14,7": "iPhone 14",
    }
    return names.get(product_type, product_type)


def main():
    api = Api()
    window = webview.create_window(
        "Vault", os.path.join(WEB_DIR, "index.html"),
        js_api=api, width=760, height=1000, min_size=(620, 680),
        background_color="#eef0f5",
    )
    api.window = window

    def on_show():
        try:
            window.restore()
        except Exception:  # noqa: BLE001
            pass
        try:
            window.show()
        except Exception:  # noqa: BLE001
            pass

    def on_cancel():
        api.cancel()

    def on_closing():
        # Идёт копирование → не выходим, а прячем окно (процесс живёт в трее).
        # В простое — обычное закрытие.
        if api._busy and getattr(api.tray, "available", False):
            try:
                window.hide()
            except Exception:  # noqa: BLE001
                pass
            return False
        return True

    def on_quit():
        try:
            if api.tray:
                api.tray.stop()
        except Exception:  # noqa: BLE001
            pass
        try:
            window.destroy()
        except Exception:  # noqa: BLE001
            try:
                webview.destroy()
            except Exception:  # noqa: BLE001
                pass

    tray = traymod.create_tray(on_show=on_show, on_cancel=on_cancel, on_quit=on_quit)
    api.tray = tray

    try:
        window.events.closing += on_closing
    except Exception:  # noqa: BLE001
        pass

    if sys.platform == "darwin":
        # На macOS значок строится в главном потоке уже после старта Cocoa-цикла.
        webview.start(tray.start)
    else:
        # Windows / Linux: pystray крутится в фоновом потоке.
        tray.start()
        webview.start()


if __name__ == "__main__":
    main()
