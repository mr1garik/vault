"""
Чтение сохранённых паролей (Keychain) из ЗАШИФРОВАННОЙ резервной копии.

Важно (ограничение Apple, не программы):
  - Из НЕзашифрованного бэкапа пароли достать нельзя — Keychain там защищён
    ключами устройства и вне телефона не читается.
  - Из ЗАШИФРОВАННОГО бэкапа — можно, зная пароль бэкапа: связка ключей
    перешифрована ключом из этого пароля.

Что вытаскиваем: пароли сайтов/приложений (класс inet/genp) и пароли Wi-Fi.
Экспорт — в CSV, совместимый с менеджерами паролей.

Опционально: требует пакет `iOSbackup`. Если его нет — available() == False.

ВНИМАНИЕ: расшифровка файлов бэкапа выполняется проверенными средствами
iOSbackup; разбор структуры самого Keychain (ниже) отмечен как требующий
проверки на реальной зашифрованной копии — конкретное устройство/копия здесь
недоступны. Если формат не распознан, возвращается понятная ошибка, а не мусор.
"""

from __future__ import annotations

import csv
import plistlib

try:
    from iOSbackup import iOSbackup as _IB
    _OK = True
except Exception:  # noqa: BLE001
    _OK = False

_KEYCHAIN_REL = "keychain-backup.plist"


def available() -> bool:
    return _OK


# --------------------------------------------------------------------------- #
#  Вспомогательное
# --------------------------------------------------------------------------- #
def _txt(v) -> str:
    """Поле-метаданные в читаемую строку."""
    if v is None:
        return ""
    if isinstance(v, bytes):
        v = v.split(b"\x00")[0]
        try:
            return v.decode("utf-8")
        except Exception:  # noqa: BLE001
            return v.decode("utf-8", "ignore")
    return str(v)


def _secret(v) -> tuple[str, bool]:
    """Секрет (пароль). Возвращает (текст, распознан_ли).

    Если значение не декодируется как текст — считаем нераспознанным и НЕ
    показываем мусор.
    """
    if isinstance(v, str):
        return v, True
    if isinstance(v, bytes):
        raw = v.split(b"\x00")[0] if b"\x00" in v else v
        try:
            s = raw.decode("utf-8")
        except Exception:  # noqa: BLE001
            return "", False
        if s and all(ch.isprintable() or ch in "\t" for ch in s):
            return s, True
        return "", False
    return "", False


def _record(item: dict, kind_key: str) -> dict | None:
    acct = _txt(item.get("acct"))
    svce = _txt(item.get("svce"))
    srvr = _txt(item.get("srvr"))
    labl = _txt(item.get("labl")) or _txt(item.get("desc"))
    secret, ok = _secret(item.get("v_Data"))

    service = svce or srvr or labl
    # Wi-Fi: generic-пароли сервиса AirPort
    is_wifi = kind_key == "genp" and svce == "AirPort"

    if not (service or acct) and not secret:
        return None
    return {
        "kind": "wifi" if is_wifi else ("site" if srvr else "app"),
        "service": service,
        "account": acct,
        "password": secret,
        "readable": ok,
    }


# --------------------------------------------------------------------------- #
#  Основное
# --------------------------------------------------------------------------- #
def read_passwords(backup_path: str, udid: str, password: str) -> dict:
    """
    backup_path — папка копии (та, что СОДЕРЖИТ подпапку <udid>).
    Возвращает {"items":[...], "wifi":[...]} либо {"error": code, "detail": ...}.
    Коды ошибок: lib_missing, open, no_keychain, parse, empty.
    """
    if not _OK:
        return {"error": "lib_missing"}

    try:
        b = _IB(udid=udid, cleartextpassword=password, backuproot=backup_path)
    except Exception as e:  # noqa: BLE001  (неверный пароль / копия не зашифрована)
        return {"error": "open", "detail": str(e)}

    try:
        try:
            b.getManifestDB()
        except Exception:  # noqa: BLE001
            pass

        data = None
        try:
            _info, data = b.getRelativePathDecryptedData(_KEYCHAIN_REL)
        except Exception:  # noqa: BLE001
            data = _find_keychain(b)
        if not data:
            return {"error": "no_keychain"}

        try:
            pl = plistlib.loads(data)
        except Exception as e:  # noqa: BLE001
            return {"error": "parse", "detail": str(e)}

        items, wifi = [], []
        for kind_key in ("genp", "inet"):
            for it in (pl.get(kind_key) or []):
                if not isinstance(it, dict):
                    continue
                rec = _record(it, kind_key)
                if not rec:
                    continue
                (wifi if rec["kind"] == "wifi" else items).append(rec)

        if not items and not wifi:
            return {"error": "empty"}
        items.sort(key=lambda r: (r["service"].lower(), r["account"].lower()))
        wifi.sort(key=lambda r: r["account"].lower())
        return {"items": items, "wifi": wifi}
    finally:
        try:
            b.close()
        except Exception:  # noqa: BLE001
            pass


def _find_keychain(b) -> bytes | None:
    """Запасной поиск файла связки ключей по каталогу Manifest.db."""
    import sqlite3
    try:
        con = sqlite3.connect(b.manifestDB)
        con.row_factory = sqlite3.Row
        row = con.execute(
            "SELECT relativePath FROM Files "
            "WHERE relativePath LIKE '%keychain-backup.plist' LIMIT 1"
        ).fetchone()
        con.close()
    except Exception:  # noqa: BLE001
        return None
    if not row:
        return None
    try:
        _info, data = b.getRelativePathDecryptedData(row["relativePath"])
        return data
    except Exception:  # noqa: BLE001
        return None


def export_csv(items: list[dict], dest_path: str) -> int:
    """Записать пароли в CSV (формат, понятный большинству менеджеров)."""
    n = 0
    with open(dest_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["name", "url", "username", "password"])
        for r in items:
            if not r.get("readable"):
                continue
            w.writerow([r.get("service", ""), r.get("service", ""),
                        r.get("account", ""), r.get("password", "")])
            n += 1
    return n
