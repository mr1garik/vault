"""
Обёртка над утилитами libimobiledevice (idevice_id, ideviceinfo,
idevicepair, idevicebackup2).

Ищет бинарники в двух местах:
  1. в системном PATH (после `brew install libimobiledevice` на macOS
     или установки пакета на Linux);
  2. в папке bin/<platform>/ рядом с программой (туда можно положить
     готовые .exe для Windows).

Весь обмен с устройством идёт по USB и требует подтверждения
"Доверять этому компьютеру" на самом iPhone — это защита Apple,
обойти её нельзя и не нужно.
"""

from __future__ import annotations

import os
import re
import sys
import time
import shutil
import datetime
import subprocess
import threading
from dataclasses import dataclass


# ---------------------------------------------------------------------------
# Поиск бинарников
# ---------------------------------------------------------------------------

_APP_DIR = os.path.dirname(os.path.abspath(__file__))

if sys.platform.startswith("win"):
    _PLATFORM_DIR = os.path.join(_APP_DIR, "bin", "windows")
    _EXE = ".exe"
elif sys.platform == "darwin":
    _PLATFORM_DIR = os.path.join(_APP_DIR, "bin", "macos")
    _EXE = ""
else:
    _PLATFORM_DIR = os.path.join(_APP_DIR, "bin", "linux")
    _EXE = ""


def _find(tool: str) -> str | None:
    """Вернуть путь к утилите или None, если не найдена."""
    # 1) рядом с программой
    local = os.path.join(_PLATFORM_DIR, tool + _EXE)
    if os.path.isfile(local):
        return local
    # 2) в PATH
    return shutil.which(tool)


class ToolsMissingError(RuntimeError):
    pass


def missing_tools() -> list:
    """Список недостающих утилит libimobiledevice (пустой — всё на месте)."""
    needed = ["idevice_id", "ideviceinfo", "idevicepair", "idevicebackup2"]
    return [t for t in needed if _find(t) is None]


def check_tools() -> None:
    """Проверить, что все нужные утилиты на месте. Иначе — понятная ошибка."""
    missing = missing_tools()
    if missing:
        raise ToolsMissingError(
            "Не найдены утилиты libimobiledevice: "
            + ", ".join(missing)
            + ".\nСм. README — как их установить для вашей ОС."
        )


def _run(tool: str, *args: str, timeout: int = 30) -> subprocess.CompletedProcess:
    exe = _find(tool)
    if exe is None:
        raise ToolsMissingError(f"Утилита {tool} не найдена")
    return subprocess.run(
        [exe, *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        creationflags=_no_window(),
    )


def _no_window() -> int:
    """Не открывать чёрное окно консоли на Windows."""
    if sys.platform.startswith("win"):
        return getattr(subprocess, "CREATE_NO_WINDOW", 0)
    return 0


def disk_usage(udid: str):
    """(ёмкость, занято) устройства в байтах, или (None, None), если не узнать."""
    def _val(key: str):
        try:
            r = _run("ideviceinfo", "-u", udid,
                     "-q", "com.apple.disk_usage", "-k", key, timeout=15)
        except Exception:  # noqa: BLE001
            return None
        if r.returncode != 0:
            return None
        try:
            return int(r.stdout.strip())
        except (ValueError, AttributeError):
            return None
    cap = _val("TotalDiskCapacity")
    avail = _val("TotalDataAvailable")
    if cap is None or avail is None:
        return (None, None)
    used = cap - avail
    return (cap, used if used >= 0 else None)


# ---------------------------------------------------------------------------
# Информация об устройстве
# ---------------------------------------------------------------------------

@dataclass
class Device:
    udid: str
    name: str
    model: str
    ios: str

    @property
    def label(self) -> str:
        return f"{self.name} — {self.model}, iOS {self.ios}"


@dataclass
class BackupInfo:
    """Одна датированная копия: папка-родитель, в которой лежит <udid>/."""
    path: str                    # папка копии (внутри неё подпапка udid)
    udid: str
    when: datetime.datetime
    size: int


_TS_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})")


def _parse_ts(name: str) -> datetime.datetime | None:
    m = _TS_RE.search(name)
    if not m:
        return None
    try:
        return datetime.datetime(*(int(x) for x in m.groups()))
    except ValueError:
        return None


def new_backup_dir(base_dir: str, device_name: str) -> str:
    """Путь новой папки копии вида <base>/<имя>_<ГГГГ-ММ-ДД_ЧЧ-ММ-СС>."""
    ts = datetime.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    safe = re.sub(r"[^\w.-]+", "_", device_name).strip("_") or "iPhone"
    return os.path.join(base_dir, f"{safe}_{ts}")


def _looks_like_backup(bdir: str) -> bool:
    return any(
        os.path.exists(os.path.join(bdir, f))
        for f in ("Status.plist", "Manifest.plist", "Info.plist")
    )


def list_backups(base_dir: str, udid: str) -> list[BackupInfo]:
    """
    Найти все датированные копии данного устройства внутри base_dir.
    Также учитывает «старую» копию прямо в base_dir/<udid>.
    Возвращает список, новые — первыми.
    """
    found: list[BackupInfo] = []

    def _add(parent: str) -> None:
        bdir = os.path.join(parent, udid)
        if os.path.isdir(bdir) and _looks_like_backup(bdir):
            when = _parse_ts(os.path.basename(parent))
            if when is None:
                when = datetime.datetime.fromtimestamp(os.path.getmtime(bdir))
            found.append(BackupInfo(parent, udid, when, _dir_size(bdir)))

    # копия в корне (старый формат)
    _add(base_dir)
    # датированные подпапки
    try:
        for name in os.listdir(base_dir):
            sub = os.path.join(base_dir, name)
            if os.path.isdir(sub):
                _add(sub)
    except OSError:
        pass

    found.sort(key=lambda b: b.when, reverse=True)
    return found


# ---------------------------------------------------------------------------
# Резервное копирование
# ---------------------------------------------------------------------------


def list_devices() -> list[Device]:
    """Список подключённых по USB устройств."""
    res = _run("idevice_id", "-l")
    udids = [u.strip() for u in res.stdout.splitlines() if u.strip()]
    devices = []
    for udid in udids:
        devices.append(
            Device(
                udid=udid,
                name=_info(udid, "DeviceName") or "iPhone",
                model=_info(udid, "ProductType") or "?",
                ios=_info(udid, "ProductVersion") or "?",
            )
        )
    return devices


def _info(udid: str, key: str) -> str | None:
    try:
        res = _run("ideviceinfo", "-u", udid, "-k", key)
    except Exception:
        return None
    val = res.stdout.strip()
    return val or None


# ---------------------------------------------------------------------------
# Доверие / сопряжение
# ---------------------------------------------------------------------------

def is_paired(udid: str) -> bool:
    try:
        res = _run("idevicepair", "-u", udid, "validate")
    except Exception:
        return False
    return res.returncode == 0


def pair(udid: str) -> tuple[bool, str]:
    """
    Попытаться создать доверие. Возвращает (успех, сообщение).
    Пользователю может потребоваться нажать "Доверять" на телефоне.
    """
    try:
        res = _run("idevicepair", "-u", udid, "pair", timeout=60)
    except subprocess.TimeoutExpired:
        return False, "Таймаут. Разблокируйте телефон и подтвердите доверие."
    out = (res.stdout + res.stderr).strip()
    if res.returncode == 0:
        return True, "Устройство доверено."
    return False, out or "Не удалось создать доверие."


# ---------------------------------------------------------------------------
# Шифрование бэкапа
# ---------------------------------------------------------------------------
#
# Шифрование включается на САМОМ устройстве: после `encryption on <пароль>`
# все последующие бэкапы этого iPhone шифруются заданным паролем, пока его
# не выключат. Пароль задаёт пользователь и ОБЯЗАН его запомнить — без него
# восстановить бэкап невозможно, и Apple не умеет его сбрасывать.

def is_encryption_enabled(udid: str) -> bool | None:
    """
    Включено ли шифрование бэкапов на устройстве.
    None — если статус узнать не удалось.
    """
    try:
        res = _run(
            "ideviceinfo", "-u", udid,
            "-q", "com.apple.mobile.backup", "-k", "WillEncrypt",
        )
    except Exception:
        return None
    val = res.stdout.strip().lower()
    if val in ("true", "1", "yes"):
        return True
    if val in ("false", "0", "no"):
        return False
    return None


def set_encryption(udid: str, enable: bool, password: str,
                   dest_dir: str) -> tuple[bool, str]:
    """
    Включить или выключить шифрование бэкапов на устройстве.

    enable=True  -> encryption on  <password>
    enable=False -> encryption off <password>   (нужен текущий пароль)

    Может потребовать ввода код-пароля на самом телефоне.
    Возвращает (успех, сообщение).
    """
    exe = _find("idevicebackup2")
    if exe is None:
        return False, "idevicebackup2 не найден"
    os.makedirs(dest_dir, exist_ok=True)

    mode = "on" if enable else "off"
    cmd = [exe, "-u", udid, "encryption", mode, password, dest_dir]
    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=120,
            creationflags=_no_window(),
        )
    except subprocess.TimeoutExpired:
        return False, "Таймаут. Подтвердите действие на телефоне и повторите."

    out = (res.stdout + res.stderr).strip()
    if res.returncode == 0:
        return True, ("Шифрование включено." if enable
                      else "Шифрование выключено.")
    return False, out or "Не удалось изменить настройку шифрования."


# ---------------------------------------------------------------------------
# Резервное копирование
# ---------------------------------------------------------------------------

_PCT = re.compile(r"(\d{1,3})\s*%")
_FINISHED = re.compile(r"Backup Successful", re.IGNORECASE)
_RESTORE_OK = re.compile(r"Restore Successful", re.IGNORECASE)


def _dir_size(path: str) -> int:
    """Суммарный размер файлов в папке (байты). 0, если папки нет."""
    total = 0
    try:
        with os.scandir(path) as it:
            for entry in it:
                try:
                    if entry.is_file(follow_symlinks=False):
                        total += entry.stat(follow_symlinks=False).st_size
                    elif entry.is_dir(follow_symlinks=False):
                        total += _dir_size(entry.path)
                except OSError:
                    pass
    except OSError:
        pass
    return total


class _SpeedMeter:
    """Сглаженная оценка скорости по приросту переданных байтов."""

    def __init__(self):
        self._last_t = time.monotonic()
        self._last_b = 0
        self._speed = 0.0

    def update(self, total_bytes: int) -> float:
        now = time.monotonic()
        dt = now - self._last_t
        if dt >= 0.3:
            inst = max(0.0, (total_bytes - self._last_b) / dt)
            # экспоненциальное сглаживание, чтобы цифра не прыгала
            self._speed = inst if self._speed == 0 else 0.6 * self._speed + 0.4 * inst
            self._last_t = now
            self._last_b = total_bytes
        return self._speed


def _device_present(udid: str) -> bool:
    try:
        res = _run("idevice_id", "-l", timeout=10)
        return udid in res.stdout
    except Exception:  # noqa: BLE001
        return False


def wait_for_device(udid: str, timeout: float, retry_wait: float,
                    cancelled) -> bool:
    """Ждать возврата устройства (появилось и доверено).

    cancelled — функция без аргументов, возвращающая True при отмене.
    True — устройство вернулось; False — таймаут или отмена.
    """
    deadline = time.monotonic() + timeout
    while not cancelled() and time.monotonic() < deadline:
        if _device_present(udid) and is_paired(udid):
            time.sleep(1.0)      # дать устройству «устояться»
            return True
        time.sleep(retry_wait)
    return False


class BackupRunner:
    """
    Запускает полный бэкап в отдельном потоке и отдаёт события в колбэки:
      on_progress(percent: int)
      on_log(line: str)
      on_done(success: bool, message: str)
    """

    def __init__(self, udid: str, dest_dir: str,
                 max_retries: int = 30, retry_wait: float = 3.0,
                 reconnect_timeout: float = 600.0):
        self.udid = udid
        self.dest_dir = dest_dir
        self.max_retries = max_retries          # сколько раз пытаться продолжить
        self.retry_wait = retry_wait            # пауза между опросами устройства
        self.reconnect_timeout = reconnect_timeout  # сколько ждать возврата, сек
        self._proc: subprocess.Popen | None = None
        self._thread: threading.Thread | None = None
        self._cancelled = False
        self._running = False
        self._last_pct = 0

    def start(self, on_progress, on_log, on_done, on_speed=None,
              on_resume=None) -> None:
        self._thread = threading.Thread(
            target=self._run,
            args=(on_progress, on_log, on_done, on_speed, on_resume),
            daemon=True,
        )
        self._thread.start()

    def cancel(self) -> None:
        self._cancelled = True
        if self._proc and self._proc.poll() is None:
            try:
                self._proc.terminate()
            except Exception:
                pass

    def _sample_speed(self, on_speed) -> None:
        """Фоново мерит прирост размера папки бэкапа -> скорость и объём.

        on_speed(speed_bps, downloaded_bytes, est_total_bytes)
        est_total оценивается из процента (0, если ещё неизвестен).
        """
        target = os.path.join(self.dest_dir, self.udid)
        meter = _SpeedMeter()
        while self._running and not self._cancelled:
            downloaded = _dir_size(target)
            speed = meter.update(downloaded)
            est_total = 0
            if self._last_pct > 0:
                est_total = int(downloaded * 100 / self._last_pct)
            on_speed(speed, downloaded, est_total)
            time.sleep(0.5)

    def _attempt(self, exe, on_progress, on_log) -> tuple[bool, int]:
        """Один запуск idevicebackup2. Возвращает (успех, код возврата)."""
        cmd = [exe, "-u", self.udid, "backup", "--full", self.dest_dir]
        on_log("Запуск: " + " ".join(cmd))
        try:
            self._proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                creationflags=_no_window(),
            )
        except Exception as e:  # noqa: BLE001
            on_log(f"Не удалось запустить бэкап: {e}")
            return False, -1

        success = False
        assert self._proc.stdout is not None
        for raw in self._proc.stdout:
            line = raw.rstrip("\n")
            if line:
                on_log(line)
            m = _PCT.search(line)
            if m:
                pct = max(0, min(100, int(m.group(1))))
                self._last_pct = pct
                on_progress(pct)
            if _FINISHED.search(line):
                success = True

        return success, self._proc.wait()

    def _wait_for_device(self) -> bool:
        return wait_for_device(self.udid, self.reconnect_timeout,
                               self.retry_wait, lambda: self._cancelled)

    def _run(self, on_progress, on_log, on_done, on_speed=None,
             on_resume=None) -> None:
        exe = _find("idevicebackup2")
        if exe is None:
            on_done(False, "idevicebackup2 не найден")
            return
        os.makedirs(self.dest_dir, exist_ok=True)

        self._running = True
        if on_speed is not None:
            threading.Thread(
                target=self._sample_speed, args=(on_speed,), daemon=True
            ).start()

        try:
            attempt = 0
            while not self._cancelled:
                attempt += 1
                success, code = self._attempt(exe, on_progress, on_log)

                if self._cancelled:
                    on_done(False, "Бэкап отменён.")
                    return
                if success or code == 0:
                    on_progress(100)
                    on_done(True, f"Готово. Бэкап сохранён в:\n{self.dest_dir}")
                    return

                # Неуспех без отмены — считаем обрывом связи и пробуем продолжить.
                if attempt > self.max_retries:
                    on_done(False, "Бэкап прерывался слишком много раз "
                                   f"({self.max_retries}). Код {code}.")
                    return

                on_log(f"Связь прервана (код {code}). Жду переподключения…")
                if on_resume:
                    on_resume("lost")
                if not self._wait_for_device():
                    if self._cancelled:
                        on_done(False, "Бэкап отменён.")
                    else:
                        on_done(False, "Устройство не вернулось — бэкап остановлен. "
                                       "Подключите iPhone и запустите снова — "
                                       "копирование продолжится с места обрыва.")
                    return
                on_log("Устройство на связи. Продолжаю бэкап с места обрыва…")
                if on_resume:
                    on_resume("resume")
        finally:
            self._running = False


class RestoreRunner:
    """
    Восстанавливает устройство из бэкапа командой `idevicebackup2 restore`.

    ВНИМАНИЕ: восстановление перезаписывает данные на iPhone.
    Для зашифрованного бэкапа нужен его пароль (передаётся в stdin —
    idevicebackup2 запрашивает его интерактивно).

    Колбэки те же, что у BackupRunner:
      on_progress(percent), on_log(line), on_done(success, message)
    """

    def __init__(self, udid: str, src_dir: str, password: str = "",
                 reboot: bool = True, max_retries: int = 30,
                 retry_wait: float = 3.0, reconnect_timeout: float = 600.0):
        self.udid = udid
        self.src_dir = src_dir
        self.password = password
        self.reboot = reboot
        self.max_retries = max_retries
        self.retry_wait = retry_wait
        self.reconnect_timeout = reconnect_timeout
        self._proc: subprocess.Popen | None = None
        self._thread: threading.Thread | None = None
        self._cancelled = False

    def start(self, on_progress, on_log, on_done, on_speed=None,
              on_resume=None) -> None:
        self._thread = threading.Thread(
            target=self._run,
            args=(on_progress, on_log, on_done, on_speed, on_resume),
            daemon=True,
        )
        self._thread.start()

    def cancel(self) -> None:
        self._cancelled = True
        if self._proc and self._proc.poll() is None:
            try:
                self._proc.terminate()
            except Exception:
                pass

    def _attempt(self, exe, on_progress, on_log, on_speed, total_size) -> tuple[bool, int]:
        """Один прогон idevicebackup2 restore. Возвращает (успех, код)."""
        cmd = [exe, "-u", self.udid, "restore", "--settings"]
        if self.reboot:
            cmd.append("--reboot")
        cmd.append(self.src_dir)
        on_log("Запуск: " + " ".join(cmd))

        try:
            self._proc = subprocess.Popen(
                cmd,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                creationflags=_no_window(),
            )
        except Exception as e:  # noqa: BLE001
            on_log(f"Не удалось запустить восстановление: {e}")
            return False, -1

        # Пароль зашифрованного бэкапа — на случай интерактивного запроса.
        if self.password and self._proc.stdin:
            try:
                self._proc.stdin.write(self.password + "\n")
                self._proc.stdin.flush()
            except Exception:
                pass

        meter = _SpeedMeter()
        success = False
        assert self._proc.stdout is not None
        for raw in self._proc.stdout:
            line = raw.rstrip("\n")
            if line:
                on_log(line)
            m = _PCT.search(line)
            if m:
                pct = max(0, min(100, int(m.group(1))))
                on_progress(pct)
                if on_speed is not None and total_size:
                    done = int(total_size * pct / 100)
                    on_speed(meter.update(done), done, total_size)
            if _RESTORE_OK.search(line):
                success = True

        return success, self._proc.wait()

    def _run(self, on_progress, on_log, on_done, on_speed=None,
             on_resume=None) -> None:
        exe = _find("idevicebackup2")
        if exe is None:
            on_done(False, "idevicebackup2 не найден")
            return
        if not os.path.isdir(os.path.join(self.src_dir, self.udid)):
            on_done(
                False,
                "В выбранной папке нет бэкапа этого устройства "
                f"(ожидалась подпапка {self.udid}).",
            )
            return

        # Размер бэкапа — чтобы оценить скорость восстановления по проценту.
        total_size = _dir_size(os.path.join(self.src_dir, self.udid))

        attempt = 0
        while not self._cancelled:
            attempt += 1
            success, code = self._attempt(exe, on_progress, on_log, on_speed,
                                          total_size)

            if self._cancelled:
                on_done(False, "Восстановление отменено.")
                return
            if success or code == 0:
                on_progress(100)
                msg = "Восстановление завершено."
                if self.reboot:
                    msg += " Устройство перезагрузится."
                on_done(True, msg)
                return

            # Обрыв связи — ждём устройство и повторяем restore.
            # (restore не инкрементальный, поэтому это повтор, а не докачка.)
            if attempt > self.max_retries:
                on_done(False, "Восстановление прерывалось слишком много раз "
                               f"({self.max_retries}). Код {code}.")
                return

            on_log(f"Связь прервана (код {code}). Жду переподключения…")
            if on_resume:
                on_resume("lost")
            if not wait_for_device(self.udid, self.reconnect_timeout,
                                   self.retry_wait, lambda: self._cancelled):
                if self._cancelled:
                    on_done(False, "Восстановление отменено.")
                else:
                    on_done(False, "Устройство не вернулось — восстановление "
                                   "остановлено. Подключите iPhone и запустите "
                                   "восстановление снова.")
                return
            on_log("Устройство на связи. Повторяю восстановление…")
            if on_resume:
                on_resume("resume")
