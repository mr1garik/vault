"""
Мост Android → iPhone.

Снимает данные с Android по USB через ADB (Android Debug Bridge) и отдаёт их
для заливки на iPhone (фото/видео — через AFC в медиатеку, см. app.py) либо
сохраняет на компьютер (файлы, музыка, контакты в .vcf).

Что реально переносится и почему именно так:
  • Фото/видео   — ADB вытягивает из /sdcard/DCIM, Pictures, Movies; затем
                   заливаются в медиатеку iPhone (папка DCIM) через AFC.
  • Файлы/музыка — вытягиваются на компьютер; на iPhone их переносит сам
                   пользователь (Finder/«Файлы»/AirDrop) — iOS не даёт писать
                   в чужие песочницы по кабелю.
  • Контакты     — читаются через `content query` и собираются в .vcf; iOS не
                   позволяет писать контакты по USB, поэтому .vcf импортирует
                   сам пользователь (один тап: AirDrop/почта/«Файлы»).
  • SMS/iMessage, чаты приложений — НЕ переносятся ничем, кроме официального
                   «Move to iOS» на НОВОМ (сброшенном) iPhone. Это ограничение
                   Apple, а не Vault.

Требование: на Android включена «Отладка по USB» и подтверждено «Разрешить».
Всё опционально: нет adb → available() == False, приложение работает как обычно.

API (синхронное, безопасно звать из рабочего потока):
    android.available() -> bool
    android.list_devices() -> list[dict]        # {serial, model, android, ready}
    android.scan(serial) -> dict                # counts по категориям
    android.pull_dirs(serial, dirs, dest, on_progress, on_log, cancelled) -> int
    android.export_contacts(serial, dest_vcf, on_log) -> int
"""

from __future__ import annotations

import os
import re
import time
import shutil
import subprocess

# Стандартные папки пользовательского хранилища Android.
DIRS = {
    "photos": ["/sdcard/DCIM", "/sdcard/Pictures"],
    "videos": ["/sdcard/DCIM", "/sdcard/Movies"],
    "music":  ["/sdcard/Music"],
    "files":  ["/sdcard/Download", "/sdcard/Documents"],
}

EXT = {
    "photos": {"jpg", "jpeg", "png", "heic", "heif", "gif", "webp", "bmp",
               "dng", "tif", "tiff"},
    "videos": {"mp4", "mov", "m4v", "3gp", "avi", "mkv", "webm", "mts"},
    "music":  {"mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "wma"},
}

_ADB = None


# --------------------------------------------------------------------------- #
#  Поиск adb
# --------------------------------------------------------------------------- #
def _adb_bin() -> str | None:
    global _ADB
    if _ADB is not None:
        return _ADB or None
    cand = os.environ.get("VAULT_ADB") or shutil.which("adb")
    if not cand:
        for p in (
            "/opt/homebrew/bin/adb", "/usr/local/bin/adb",
            os.path.expanduser("~/Library/Android/sdk/platform-tools/adb"),
            os.path.expanduser("~/Android/Sdk/platform-tools/adb"),
            r"C:\platform-tools\adb.exe",
            os.path.expanduser(r"~\AppData\Local\Android\Sdk\platform-tools\adb.exe"),
        ):
            if os.path.exists(p):
                cand = p
                break
    _ADB = cand or ""
    return _ADB or None


def available() -> bool:
    return _adb_bin() is not None


def _run(args, serial=None, timeout=60):
    adb = _adb_bin()
    if not adb:
        raise RuntimeError("adb не найден")
    cmd = [adb]
    if serial:
        cmd += ["-s", serial]
    cmd += list(args)
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                          errors="replace")


# --------------------------------------------------------------------------- #
#  Список устройств
# --------------------------------------------------------------------------- #
def list_devices() -> list[dict]:
    if not available():
        return []
    try:
        r = _run(["devices", "-l"], timeout=15)
    except Exception:  # noqa: BLE001
        return []
    out = []
    for line in r.stdout.splitlines()[1:]:
        line = line.strip()
        if not line or "\t" not in line and " " not in line:
            continue
        parts = line.split()
        serial = parts[0]
        state = parts[1] if len(parts) > 1 else ""
        ready = state == "device"           # не "unauthorized"/"offline"
        model = ""
        for p in parts[2:]:
            if p.startswith("model:"):
                model = p.split(":", 1)[1].replace("_", " ")
        info = {"serial": serial, "state": state, "ready": ready,
                "model": model, "android": ""}
        if ready:
            info["model"] = model or _prop(serial, "ro.product.model")
            info["android"] = _prop(serial, "ro.build.version.release")
        out.append(info)
    return out


def _prop(serial, name) -> str:
    try:
        r = _run(["shell", "getprop", name], serial=serial, timeout=10)
        return r.stdout.strip()
    except Exception:  # noqa: BLE001
        return ""


# --------------------------------------------------------------------------- #
#  Подсчёт того, что можно перенести
# --------------------------------------------------------------------------- #
def scan(serial: str) -> dict:
    """Пробегает по стандартным папкам и считает файлы по категориям."""
    all_dirs = sorted({d for lst in DIRS.values() for d in lst})
    paths = _find_files(serial, all_dirs)
    counts = {"photos": 0, "videos": 0, "music": 0, "files": 0}
    for p in paths:
        cat = _classify(p)
        if cat:
            counts[cat] += 1
    counts["total"] = sum(v for k, v in counts.items() if k != "total")
    return counts


def _find_files(serial, dirs) -> list[str]:
    quoted = " ".join(f"'{d}'" for d in dirs)
    # toybox find есть на всех современных Android; ошибки по несуществующим
    # папкам гасим, чтобы одна отсутствующая не роняла весь список.
    try:
        r = _run(["shell", f"find {quoted} -type f 2>/dev/null"],
                 serial=serial, timeout=120)
    except Exception:  # noqa: BLE001
        return []
    return [ln.strip() for ln in r.stdout.splitlines() if ln.strip()]


def _classify(path: str) -> str | None:
    ext = path.rsplit(".", 1)[-1].lower() if "." in path else ""
    for cat in ("photos", "videos", "music"):
        if ext in EXT[cat]:
            return cat
    # всё остальное из Download/Documents считаем «файлами»
    low = path.lower()
    if "/download" in low or "/documents" in low:
        return "files"
    return None


# --------------------------------------------------------------------------- #
#  Размер папок на устройстве (для прогресса по байтам)
# --------------------------------------------------------------------------- #
def dir_size(serial, dirs) -> int:
    """Суммарный размер папок устройства в байтах (через du -sk)."""
    if not dirs:
        return 0
    quoted = " ".join(f"'{d}'" for d in dirs)
    try:
        r = _run(["shell", f"du -sk {quoted} 2>/dev/null"], serial=serial, timeout=180)
    except Exception:  # noqa: BLE001
        return 0
    total = 0
    for ln in r.stdout.splitlines():
        m = re.match(r"^\s*(\d+)", ln)
        if m:
            total += int(m.group(1)) * 1024
    return total


def _scan_dest(dest):
    """Вернуть (сумму байт, имя самого свежего файла) в папке dest."""
    total = 0
    newest = (0.0, "")
    for base, _dirs, files in os.walk(dest):
        for f in files:
            try:
                st = os.stat(os.path.join(base, f))
                total += st.st_size
                if st.st_mtime > newest[0]:
                    newest = (st.st_mtime, f)
            except OSError:
                pass
    return total, newest[1]


# --------------------------------------------------------------------------- #
#  Копирование папок на компьютер (adb pull) с живым прогрессом
# --------------------------------------------------------------------------- #
def pull_dirs(serial, dirs, dest, on_progress=None, on_log=None,
              cancelled=None, total_bytes=None) -> int:
    """Скопировать папки устройства в dest.

    on_progress(pct, done_bytes, total_bytes, speed_bps, current_file) вызывается
    во время копирования. Вернуть число скопированных файлов.
    """
    os.makedirs(dest, exist_ok=True)
    existing = [d for d in dirs if _exists(serial, d)]
    total = total_bytes if total_bytes is not None else dir_size(serial, existing)
    total = total or 1
    adb = _adb_bin()

    state = {"prev": 0, "t": time.time(), "speed": 0.0}

    def tick():
        done, cur = _scan_dest(dest)
        now = time.time()
        dt = now - state["t"]
        if dt >= 0.5:
            inst = max(0, done - state["prev"]) / dt
            state["speed"] = inst if state["speed"] <= 0 else state["speed"] * 0.6 + inst * 0.4
            state["prev"] = done
            state["t"] = now
        if on_progress:
            on_progress(min(99.0, done / total * 100.0), done, total, state["speed"], cur)

    for d in existing:
        if cancelled and cancelled():
            break
        if on_log:
            on_log(d)
        sub = os.path.join(dest, os.path.basename(d.rstrip("/")))
        os.makedirs(sub, exist_ok=True)
        try:
            p = subprocess.Popen([adb, "-s", serial, "pull", "-a", d, sub],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception as e:  # noqa: BLE001
            if on_log:
                on_log(f"! {d}: {e}")
            continue
        while p.poll() is None:
            if cancelled and cancelled():
                try:
                    p.terminate()
                except Exception:  # noqa: BLE001
                    pass
                break
            tick()
            time.sleep(0.7)
        tick()

    n = 0
    for _root, _dirs, fs in os.walk(dest):
        n += len(fs)
    if on_progress:
        on_progress(100.0, total, total, state["speed"], "")
    return n


def _exists(serial, path) -> bool:
    try:
        r = _run(["shell", f"[ -e '{path}' ] && echo Y || echo N"],
                 serial=serial, timeout=15)
        return "Y" in r.stdout
    except Exception:  # noqa: BLE001
        return False


def collect_media(root: str, want_video=True, want_photo=True) -> list[str]:
    """Собрать пути к фото/видео из уже скачанной папки (для заливки на iPhone)."""
    out = []
    for base, _dirs, files in os.walk(root):
        for f in files:
            ext = f.rsplit(".", 1)[-1].lower() if "." in f else ""
            if want_photo and ext in EXT["photos"]:
                out.append(os.path.join(base, f))
            elif want_video and ext in EXT["videos"]:
                out.append(os.path.join(base, f))
    return out


# --------------------------------------------------------------------------- #
#  Контакты -> vCard
# --------------------------------------------------------------------------- #
_ROW_RE = re.compile(r"^Row:\s*\d+\s+(.*)$")


def export_contacts(serial, dest_vcf, on_log=None) -> int:
    """Прочитать контакты через content query и собрать .vcf. Вернуть число."""
    phones = _query_contacts(serial, "vnd.android.cursor.item/phone_v2")
    emails = _query_contacts(serial, "vnd.android.cursor.item/email_v2")
    names = []
    seen = {}
    for name, val in phones + emails:
        if not name:
            continue
        if name not in seen:
            seen[name] = {"tel": [], "email": []}
            names.append(name)
    for name, val in phones:
        if name and val:
            seen[name]["tel"].append(val)
    for name, val in emails:
        if name and val:
            seen[name]["email"].append(val)

    n = 0
    with open(dest_vcf, "w", encoding="utf-8") as fh:
        for name in names:
            rec = seen[name]
            if not rec["tel"] and not rec["email"]:
                continue
            fh.write("BEGIN:VCARD\r\nVERSION:3.0\r\n")
            fh.write(f"FN:{_esc(name)}\r\n")
            fh.write(f"N:{_esc(name)};;;;\r\n")
            for t in dict.fromkeys(rec["tel"]):
                fh.write(f"TEL;TYPE=CELL:{_esc(t)}\r\n")
            for e in dict.fromkeys(rec["email"]):
                fh.write(f"EMAIL:{_esc(e)}\r\n")
            fh.write("END:VCARD\r\n")
            n += 1
            if on_log:
                on_log(name)
    return n


def _query_contacts(serial, mimetype) -> list[tuple[str, str]]:
    uri = "content://com.android.contacts/data"
    where = f"mimetype='{mimetype}'"
    try:
        r = _run(["shell", "content", "query", "--uri", uri,
                  "--projection", "display_name:data1", "--where", where],
                 serial=serial, timeout=120)
    except Exception:  # noqa: BLE001
        return []
    rows = []
    for line in r.stdout.splitlines():
        m = _ROW_RE.match(line.strip())
        if not m:
            continue
        body = m.group(1)
        name, val = _parse_row(body)
        rows.append((name, val))
    return rows


def _parse_row(body: str) -> tuple[str, str]:
    """`display_name=John Doe, data1=+123` -> ('John Doe', '+123')."""
    name = ""
    val = ""
    mv = re.search(r", data1=(.*)$", body)
    if mv:
        val = mv.group(1).strip()
        body = body[:mv.start()]
    mn = re.search(r"display_name=(.*)$", body)
    if mn:
        name = mn.group(1).strip()
    if val.lower() == "null":
        val = ""
    return name, val


def _esc(s: str) -> str:
    return (s.replace("\\", "\\\\").replace(";", r"\;")
            .replace(",", r"\,").replace("\n", r"\n"))
