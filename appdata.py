"""
Доступ к данным установленных приложений вживую по USB — без полного бэкапа.

Использует pymobiledevice3 (чистый Python, кроссплатформенно):
  - список приложений            -> InstallationProxyService.get_apps
  - доступ к «песочнице» одного   -> HouseArrestService (AFC)
    приложения (контейнер или
    только папка Documents)

Ограничение Apple: для большинства приложений доступен весь контейнер через
VendContainer; но некоторые отдают только Documents. Полный контейнер системных
приложений недоступен. Это не обход защиты — ровно то, что Apple разрешает
механизмом house_arrest.

Всё опционально: если pymobiledevice3 не установлен, available() == False и
приложение работает как обычно (просто без этого раздела).

API (синхронное, безопасно звать из рабочего потока):
    appdata.available() -> bool
    appdata.list_apps(udid) -> list[dict]        # {bundle, name, kind, version}
    appdata.list_dir(udid, bundle, path, documents_only) -> list[dict]
    appdata.extract(udid, bundle, path, dest, documents_only, on_log, on_progress)
"""

from __future__ import annotations

import os
import asyncio

try:
    from pymobiledevice3.lockdown import create_using_usbmux
    from pymobiledevice3.services.installation_proxy import InstallationProxyService
    from pymobiledevice3.services.house_arrest import HouseArrestService
    from pymobiledevice3.services.afc import AfcService
    _OK = True
except Exception:  # noqa: BLE001
    _OK = False


async def _maybe(x):
    """Разные версии pymobiledevice3 отдают AFC-методы то sync, то async."""
    import inspect
    if inspect.isawaitable(x):
        return await x
    return x


def _need(obj, name):
    """Вернуть метод объекта или понятную ошибку при несовместимой версии."""
    fn = getattr(obj, name, None)
    if not callable(fn):
        raise RuntimeError(
            "Несовместимая версия pymobiledevice3: нет метода '"
            + name + "'. Обновите пакет: pip install -U pymobiledevice3")
    return fn


def available() -> bool:
    return _OK


def _run(coro):
    """Выполнить корутину в своём event loop (мы живём в обычном потоке)."""
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        try:
            loop.run_until_complete(loop.shutdown_asyncgens())
        except Exception:  # noqa: BLE001
            pass
        loop.close()


# --------------------------------------------------------------------------- #
#  Список приложений
# --------------------------------------------------------------------------- #
async def _alist_apps(udid):
    ld = await create_using_usbmux(serial=udid)
    ip = None
    try:
        ip = InstallationProxyService(ld)
        apps = await ip.get_apps(application_type="User")
    finally:
        try:
            if ip:
                ip.close()
        except Exception:  # noqa: BLE001
            pass
        try:
            ld.close()
        except Exception:  # noqa: BLE001
            pass

    out = []
    for bundle, info in (apps or {}).items():
        out.append({
            "bundle": bundle,
            "name": info.get("CFBundleDisplayName")
                    or info.get("CFBundleName") or bundle,
            "version": info.get("CFBundleShortVersionString", ""),
            # отдаёт ли приложение файловый обмен (обычно = доступ к Documents)
            "sharing": bool(info.get("UIFileSharingEnabled")),
        })
    out.sort(key=lambda a: a["name"].lower())
    return out


def list_apps(udid: str) -> list[dict]:
    return _run(_alist_apps(udid))


# --------------------------------------------------------------------------- #
#  Обзор контейнера приложения
# --------------------------------------------------------------------------- #
async def _aopen(udid, bundle, documents_only):
    ld = await create_using_usbmux(serial=udid)
    try:
        ha = await HouseArrestService.create(ld, bundle,
                                             documents_only=documents_only)
    except Exception:
        try:
            ld.close()
        except Exception:  # noqa: BLE001
            pass
        raise
    return ld, ha


async def _aclose(ld, ha):
    try:
        await ha.aclose()
    except Exception:  # noqa: BLE001
        try:
            await ha.close()
        except Exception:  # noqa: BLE001
            pass
    try:
        ld.close()
    except Exception:  # noqa: BLE001
        pass


async def _alist_dir(udid, bundle, path, documents_only):
    ld, ha = await _aopen(udid, bundle, documents_only)
    try:
        base = path or "/"
        names = await _maybe(_need(ha, "listdir")(base))
        out = []
        for n in names:
            if n in (".", ".."):
                continue
            full = (base.rstrip("/") + "/" + n) or "/"
            entry = {"name": n, "path": full, "dir": False, "size": 0}
            try:
                st = await _maybe(ha.stat(full))
                entry["dir"] = st.get("st_ifmt") == "S_IFDIR"
                entry["size"] = int(st.get("st_size", 0) or 0)
            except Exception:  # noqa: BLE001
                pass
            out.append(entry)
        out.sort(key=lambda e: (not e["dir"], e["name"].lower()))
        return out
    finally:
        await _aclose(ld, ha)


def list_dir(udid: str, bundle: str, path: str = "/",
             documents_only: bool = False) -> list[dict]:
    return _run(_alist_dir(udid, bundle, path, documents_only))


# --------------------------------------------------------------------------- #
#  Извлечение
# --------------------------------------------------------------------------- #
async def _aextract(udid, bundle, path, dest, documents_only, on_log, on_progress):
    ld, ha = await _aopen(udid, bundle, documents_only)
    count = {"n": 0}

    def _cb(src, dst_):
        count["n"] += 1
        if on_log:
            on_log(src)
        if on_progress:
            on_progress(count["n"])

    try:
        os.makedirs(dest, exist_ok=True)
        await _maybe(_need(ha, "pull")(path or "/", dest, callback=_cb, progress_bar=False))
        return count["n"]
    finally:
        await _aclose(ld, ha)


def extract(udid: str, bundle: str, path: str, dest: str,
            documents_only: bool = False, on_log=None, on_progress=None) -> int:
    """Скопировать файл/папку из контейнера приложения в dest. Вернуть число файлов."""
    return _run(_aextract(udid, bundle, path, dest, documents_only,
                          on_log, on_progress))


async def _aextract_many(udid, bundle, paths, dest, documents_only,
                         on_log, on_progress):
    ld, ha = await _aopen(udid, bundle, documents_only)
    count = {"n": 0}

    def _cb(src, dst_):
        count["n"] += 1
        if on_log:
            on_log(src)
        if on_progress:
            on_progress(count["n"])

    try:
        os.makedirs(dest, exist_ok=True)
        for p in paths:
            await _maybe(_need(ha, "pull")(p or "/", dest, callback=_cb, progress_bar=False))
        return count["n"]
    finally:
        await _aclose(ld, ha)


def extract_many(udid: str, bundle: str, paths: list, dest: str,
                 documents_only: bool = False, on_log=None, on_progress=None) -> int:
    """Скопировать несколько выбранных файлов/папок приложения в dest рядом друг с другом."""
    return _run(_aextract_many(udid, bundle, list(paths or []), dest,
                               documents_only, on_log, on_progress))


# --------------------------------------------------------------------------- #
#  Заливка файлов В приложение (файловый обмен)
# --------------------------------------------------------------------------- #
async def _apush_files(udid, bundle, files, remote_dir, documents_only,
                       on_log, on_progress):
    ld, ha = await _aopen(udid, bundle, documents_only)
    done = {"n": 0}
    try:
        base = (remote_dir or "/").rstrip("/")
        for src in files:
            name = os.path.basename(src)
            remote = (base + "/" + name) if base else "/" + name
            await _maybe(_need(ha, "push")(src, remote, progress_bar=False))
            done["n"] += 1
            if on_log:
                on_log(name)
            if on_progress:
                on_progress(done["n"])
        return done["n"]
    finally:
        await _aclose(ld, ha)


def push_files(udid: str, bundle: str, files: list, remote_dir: str = "/",
               documents_only: bool = False, on_log=None, on_progress=None) -> int:
    """Залить файлы с компьютера в папку контейнера приложения. Вернуть число файлов.

    Работает для приложений с файловым обменом (UIFileSharingEnabled) — ровно
    то, что делает «Общие файлы» в iTunes/Finder (например, добавить фильм в
    плеер или документ в приложение). AFC для контейнера разрешён Apple.
    """
    return _run(_apush_files(udid, bundle, list(files or []), remote_dir,
                             documents_only, on_log, on_progress))


# --------------------------------------------------------------------------- #
#  Заливка медиа в медиатеку iPhone (мост Android -> iPhone)
# --------------------------------------------------------------------------- #
#  Пишем в раздел DCIM через штатный com.apple.afc — ровно то, что делают
#  ifuse/iMazing. Файлы кладутся в /DCIM/100VAULT; в «Фото» они появляются
#  после того, как iOS просканирует медиатеку (иногда нужно переподключить
#  устройство). Это не обход защиты — AFC для медиа разрешён Apple.
MEDIA_DIR = "/DCIM/100VAULT"


def _safe_size(path) -> int:
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


async def _apush_media(udid, files, on_log, on_progress):
    import time
    ld = await create_using_usbmux(serial=udid)
    afc = None
    n = 0
    skipped = 0
    total = sum(_safe_size(f) for f in files) or 1
    st = {"done": 0, "prev": 0, "t": time.time(), "speed": 0.0}

    def report(name):
        now = time.time()
        dt = now - st["t"]
        if dt >= 0.5:
            inst = max(0, st["done"] - st["prev"]) / dt
            st["speed"] = inst if st["speed"] <= 0 else st["speed"] * 0.6 + inst * 0.4
            st["prev"] = st["done"]
            st["t"] = now
        if on_progress:
            on_progress(min(99.0, st["done"] / total * 100.0), st["done"], total,
                        st["speed"], name)

    try:
        afc = AfcService(ld)
        try:
            await _maybe(afc.makedirs(MEDIA_DIR))
        except Exception:  # noqa: BLE001
            pass
        for src in files:
            name = os.path.basename(src)
            sz = _safe_size(src)
            remote = MEDIA_DIR + "/" + name
            # уже залито этим инструментом (то же имя и размер) — пропускаем
            try:
                if await _maybe(afc.exists(remote)):
                    rst = await _maybe(afc.stat(remote))
                    if rst and int(rst.get("st_size", -1)) == sz:
                        skipped += 1
                        st["done"] += sz
                        report(name)
                        continue
            except Exception:  # noqa: BLE001
                pass
            try:
                await _maybe(afc.push(src, remote, progress_bar=False))
                n += 1
                st["done"] += sz
                if on_log:
                    on_log(name)
                report(name)
            except Exception as e:  # noqa: BLE001
                if on_log:
                    on_log(f"! {name}: {e}")
        if on_progress:
            on_progress(100.0, total, total, st["speed"], "")
        return {"n": n, "skipped": skipped}
    finally:
        try:
            if afc is not None:
                await _maybe(afc.close())
        except Exception:  # noqa: BLE001
            pass
        try:
            ld.close()
        except Exception:  # noqa: BLE001
            pass


def push_media(udid: str, files: list, on_log=None, on_progress=None) -> dict:
    """Залить фото/видео в медиатеку iPhone. Вернуть {n, skipped}."""
    if not files:
        return {"n": 0, "skipped": 0}
    return _run(_apush_media(udid, files, on_log, on_progress))


async def _afree_space(udid):
    ld = await create_using_usbmux(serial=udid)
    try:
        v = await _maybe(ld.get_value(domain="com.apple.disk_usage",
                                      key="AmountDataAvailable"))
        if v is None:
            d = await _maybe(ld.get_value(domain="com.apple.disk_usage"))
            if isinstance(d, dict):
                v = d.get("AmountDataAvailable")
        return int(v or 0)
    finally:
        try:
            ld.close()
        except Exception:  # noqa: BLE001
            pass


def free_space(udid: str) -> int:
    """Свободно байт на iPhone (0, если не удалось определить)."""
    try:
        return _run(_afree_space(udid))
    except Exception:  # noqa: BLE001
        return 0
