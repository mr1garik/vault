"""
Просмотр и выборочное извлечение данных из бэкапа iPhone.

Бэкап iTunes/idevicebackup2 — это папка <udid>/ с файлом-индексом
Manifest.db (обычная база SQLite), в котором для каждого файла указаны
домен (domain) и путь (relativePath), а сами файлы лежат в подпапках по
хешу имени: <udid>/<hash[:2]>/<hash>.

Этот модуль умеет:
  • определить, зашифрован ли бэкап;
  • посчитать, сколько в нём фото/видео, контактов, заметок, событий;
  • извлечь фото и видео в папку;
  • выгрузить контакты -> CSV, календарь -> CSV, заметки -> текст.

Для ЗАШИФРОВАННОГО бэкапа Manifest.db тоже зашифрован — читать его без
пароля и разбора keybag нельзя, поэтому методы бросают BackupEncryptedError.
Работает только на стандартной библиотеке Python.
"""

from __future__ import annotations

import os
import csv
import gzip
import html
import shutil
import sqlite3
import tempfile
import datetime
import plistlib
from dataclasses import dataclass


class _Conn(sqlite3.Connection):
    """Подкласс, которому можно присвоить путь временной копии."""
    tmp_path: str | None = None


class BackupEncryptedError(RuntimeError):
    pass


class NotABackupError(RuntimeError):
    pass


# Время в базах Apple — секунды с 2001-01-01 UTC (CFAbsoluteTime).
_EPOCH_2001 = datetime.datetime(2001, 1, 1)

_RU_MON = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен",
           "окт", "ноя", "дек"]
_RU_MON_FULL = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль",
                "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"]
_EV_COLORS = ["#0a84ff", "#30d158", "#ff8e24", "#7c5cff", "#ff445a", "#12b5c9"]
_VIDEO_EXT = (".mov", ".mp4", ".m4v", ".avi", ".hevc")


def _month_full(dt: datetime.datetime) -> str:
    return f"{_RU_MON_FULL[dt.month - 1]} {dt.year}"


def _safe_name(s: str, fallback: str) -> str:
    s = "".join(c for c in (s or "") if c not in '\\/:*?"<>|\n\r\t').strip()
    return s[:80] or fallback


def _ics_escape(s) -> str:
    """Экранирование текста для iCalendar (RFC 5545)."""
    return (str(s or "").replace("\\", "\\\\").replace(";", "\\;")
            .replace(",", "\\,").replace("\r", "").replace("\n", "\\n"))


def _ics_dt(dt) -> str:
    """Дата-время события в формате iCalendar (локальное «плавающее» время)."""
    return dt.strftime("%Y%m%dT%H%M%S") if dt else ""


def _uniq_path(dest, base, ext) -> str:
    """Неконфликтующий путь dest/base+ext (добавляет _1, _2, … при совпадении)."""
    path = os.path.join(dest, base + ext)
    n = 1
    while os.path.exists(path):
        path = os.path.join(dest, f"{base}_{n}{ext}")
        n += 1
    return path


def _build_messages_html(title, rows) -> str:
    """HTML-переписка (открывается в любом браузере). rows: (ts, who, text, is_me)."""
    esc = html.escape
    parts = [
        "<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'>",
        "<meta name='viewport' content='width=device-width,initial-scale=1'>",
        f"<title>{esc(title)}</title>",
        "<style>body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;"
        "max-width:720px;margin:24px auto;padding:0 16px;background:#fff;color:#111}"
        "h1{font-size:18px}.row{overflow:hidden;margin:6px 0}"
        ".m{padding:8px 12px;border-radius:14px;background:#ececef;max-width:80%;float:left}"
        ".me{background:#0a84ff;color:#fff;float:right}"
        ".t{font-size:11px;color:#8a8a8f;margin-bottom:2px}.me .t{color:#dfeeff}</style>",
        "</head><body>", f"<h1>{esc(title)}</h1>",
    ]
    for ts, who, text, is_me in rows:
        cls = "m me" if is_me else "m"
        body = esc(text).replace("\n", "<br>")
        parts.append(f"<div class='row'><div class='{cls}'>"
                     f"<div class='t'>{esc(ts)} · {esc(who)}</div>{body}</div></div>")
    parts.append("</body></html>")
    return "\n".join(parts)


def _build_ics(events) -> str:
    """Собрать текст iCalendar (.ics) из событий (uid, summary, start_dt, end_dt)."""
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0",
             "PRODID:-//Vault//iPhone Backup//RU", "CALSCALE:GREGORIAN"]
    for uid, summary, start, end in events:
        if not start:
            continue
        lines += ["BEGIN:VEVENT", f"UID:{uid}@vault",
                  f"DTSTAMP:{stamp}", f"DTSTART:{_ics_dt(start)}"]
        if end:
            lines.append(f"DTEND:{_ics_dt(end)}")
        lines += [f"SUMMARY:{_ics_escape(summary)}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


def _cfabs_to_dt(value) -> datetime.datetime | None:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    if v <= 0:
        return None
    # иногда значения в наносекундах
    if v > 1e11:
        v = v / 1e9
    try:
        return _EPOCH_2001 + datetime.timedelta(seconds=v)
    except OverflowError:
        return None


@dataclass
class Category:
    key: str
    title: str
    count: int


class BackupArchive:
    def __init__(self, backup_dir: str):
        """backup_dir — папка <udid> с Manifest.db внутри."""
        self.dir = backup_dir
        self.manifest_db = os.path.join(backup_dir, "Manifest.db")
        self.encrypted = self._is_encrypted()

    # -------------------------------------------------- служебное
    def _is_encrypted(self) -> bool:
        plist = os.path.join(self.dir, "Manifest.plist")
        if not os.path.exists(plist):
            return False
        try:
            with open(plist, "rb") as f:
                data = plistlib.load(f)
            return bool(data.get("IsEncrypted", False))
        except Exception:
            return False

    def _connect(self) -> sqlite3.Connection:
        if self.encrypted:
            raise BackupEncryptedError(
                "Бэкап зашифрован — просмотр содержимого недоступен без "
                "расшифровки (нужен пароль и разбор ключей)."
            )
        if not os.path.exists(self.manifest_db):
            raise NotABackupError(
                "В папке нет Manifest.db — это не похоже на бэкап "
                "современного iOS."
            )
        # Работаем с копией, чтобы не трогать оригинал.
        tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
        tmp.close()
        shutil.copy2(self.manifest_db, tmp.name)
        conn = sqlite3.connect(tmp.name, factory=_Conn)
        conn.row_factory = sqlite3.Row
        conn.tmp_path = tmp.name
        return conn

    @staticmethod
    def _close(conn: sqlite3.Connection) -> None:
        path = getattr(conn, "tmp_path", None)
        try:
            conn.close()
        finally:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass

    def _file_on_disk(self, file_id: str) -> str | None:
        """Путь к реальному файлу по его хешу (fileID)."""
        p = os.path.join(self.dir, file_id[:2], file_id)
        if os.path.exists(p):
            return p
        p2 = os.path.join(self.dir, file_id)  # старый плоский формат
        return p2 if os.path.exists(p2) else None

    def _query(self, conn, where: str, params=()) -> list[sqlite3.Row]:
        sql = ("SELECT fileID, domain, relativePath, flags FROM Files "
               "WHERE " + where)
        return conn.execute(sql, params).fetchall()

    # -------------------------------------------------- SQL-фильтры категорий
    _PHOTOS = ("(domain='CameraRollDomain' AND relativePath LIKE 'Media/DCIM/%'"
               " AND flags=1)")
    _CONTACTS = ("domain='HomeDomain' AND "
                 "relativePath='Library/AddressBook/AddressBook.sqlitedb'")
    _CALENDAR = ("domain='HomeDomain' AND "
                 "relativePath='Library/Calendar/Calendar.sqlitedb'")
    _NOTES_NEW = "relativePath LIKE '%NoteStore.sqlite'"
    _NOTES_OLD = ("domain='HomeDomain' AND "
                  "relativePath='Library/Notes/notes.sqlite'")
    _SMS = "domain='HomeDomain' AND relativePath='Library/SMS/sms.db'"
    _VOICEMEMOS = "relativePath LIKE 'Media/Recordings/%' AND flags=1"
    _ALL_FILES = "flags=1"

    # -------------------------------------------------- подсчёт
    def categories(self) -> list[Category]:
        """Сколько чего есть в бэкапе (быстрый обзор)."""
        conn = self._connect()
        try:
            photos = len(self._query(conn, self._PHOTOS))
            contacts = self._count_contacts(conn)
            notes = self._count_notes(conn)
            calendar = self._count_calendar(conn)
            messages = self._count_messages(conn)
            voicememos = len(self._query(conn, self._VOICEMEMOS))
            files = len(self._query(conn, self._ALL_FILES))
        finally:
            self._close(conn)
        return [
            Category("photos", "Фото и видео", photos),
            Category("messages", "Сообщения", messages),
            Category("contacts", "Контакты", contacts),
            Category("notes", "Заметки", notes),
            Category("voicememos", "Голосовые заметки", voicememos),
            Category("calendar", "События календаря", calendar),
            Category("files", "Все файлы", files),
        ]

    def _count_messages(self, conn) -> int:
        db = self._open_db_file(conn, self._SMS)
        if not db:
            return 0
        try:
            return db.execute("SELECT COUNT(*) FROM chat").fetchone()[0]
        except Exception:
            return 0
        finally:
            self._close(db)

    def _open_db_file(self, conn, where: str) -> sqlite3.Connection | None:
        rows = self._query(conn, where)
        for r in rows:
            disk = self._file_on_disk(r["fileID"])
            if disk:
                tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
                tmp.close()
                shutil.copy2(disk, tmp.name)
                c = sqlite3.connect(tmp.name, factory=_Conn)
                c.row_factory = sqlite3.Row
                c.tmp_path = tmp.name
                return c
        return None

    def _count_contacts(self, conn) -> int:
        c = self._open_db_file(conn, self._CONTACTS)
        if not c:
            return 0
        try:
            return c.execute("SELECT COUNT(*) FROM ABPerson").fetchone()[0]
        except Exception:
            return 0
        finally:
            self._close(c)

    def _count_calendar(self, conn) -> int:
        c = self._open_db_file(conn, self._CALENDAR)
        if not c:
            return 0
        try:
            return c.execute("SELECT COUNT(*) FROM CalendarItem").fetchone()[0]
        except Exception:
            return 0
        finally:
            self._close(c)

    def _count_notes(self, conn) -> int:
        c = self._open_db_file(conn, self._NOTES_NEW)
        if c:
            try:
                return c.execute(
                    "SELECT COUNT(*) FROM ZICCLOUDSYNCINGOBJECT "
                    "WHERE ZTITLE1 IS NOT NULL"
                ).fetchone()[0]
            except Exception:
                return 0
            finally:
                self._close(c)
        c = self._open_db_file(conn, self._NOTES_OLD)
        if c:
            try:
                return c.execute("SELECT COUNT(*) FROM ZNOTE").fetchone()[0]
            except Exception:
                return 0
            finally:
                self._close(c)
        return 0

    # -------------------------------------------------- извлечение
    def export_photos(self, dest: str) -> int:
        os.makedirs(dest, exist_ok=True)
        conn = self._connect()
        copied = 0
        try:
            for r in self._query(conn, self._PHOTOS):
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                name = os.path.basename(r["relativePath"]) or r["fileID"]
                out = os.path.join(dest, name)
                n = 1
                base, ext = os.path.splitext(name)
                while os.path.exists(out):
                    out = os.path.join(dest, f"{base}_{n}{ext}")
                    n += 1
                try:
                    shutil.copy2(disk, out)
                    copied += 1
                except OSError:
                    pass
        finally:
            self._close(conn)
        return copied

    def export_contacts(self, dest: str) -> int:
        os.makedirs(dest, exist_ok=True)
        conn = self._connect()
        try:
            db = self._open_db_file(conn, self._CONTACTS)
        finally:
            self._close(conn)
        if not db:
            return 0
        try:
            persons = db.execute(
                "SELECT ROWID, First, Last, Organization FROM ABPerson"
            ).fetchall()
            values: dict[int, list[str]] = {}
            try:
                for row in db.execute(
                    "SELECT record_id, value FROM ABMultiValue "
                    "WHERE value IS NOT NULL"
                ):
                    values.setdefault(row["record_id"], []).append(
                        str(row["value"])
                    )
            except Exception:
                pass

            out = os.path.join(dest, "contacts.csv")
            with open(out, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow(["Имя", "Фамилия", "Организация",
                            "Телефоны", "Email"])
                for p in persons:
                    vals = values.get(p["ROWID"], [])
                    emails = [v for v in vals if "@" in v]
                    phones = [v for v in vals if "@" not in v]
                    w.writerow([
                        p["First"] or "", p["Last"] or "",
                        p["Organization"] or "",
                        "; ".join(phones), "; ".join(emails),
                    ])
            return len(persons)
        finally:
            self._close(db)

    def export_calendar(self, dest: str) -> int:
        os.makedirs(dest, exist_ok=True)
        conn = self._connect()
        try:
            db = self._open_db_file(conn, self._CALENDAR)
        finally:
            self._close(conn)
        if not db:
            return 0
        try:
            rows = db.execute(
                "SELECT summary, start_date, end_date FROM CalendarItem "
                "ORDER BY start_date"
            ).fetchall()
            out = os.path.join(dest, "calendar.csv")
            with open(out, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow(["Событие", "Начало", "Конец"])
                for r in rows:
                    s = _cfabs_to_dt(r["start_date"])
                    e = _cfabs_to_dt(r["end_date"])
                    w.writerow([
                        r["summary"] or "",
                        s.strftime("%d.%m.%Y %H:%M") if s else "",
                        e.strftime("%d.%m.%Y %H:%M") if e else "",
                    ])
            return len(rows)
        except Exception:
            return 0
        finally:
            self._close(db)

    def export_notes(self, dest: str) -> int:
        os.makedirs(dest, exist_ok=True)
        conn = self._connect()
        try:
            db_new = self._open_db_file(conn, self._NOTES_NEW)
            db_old = None if db_new else self._open_db_file(conn, self._NOTES_OLD)
        finally:
            self._close(conn)

        out = os.path.join(dest, "notes.txt")
        count = 0
        if db_new:
            try:
                rows = db_new.execute(
                    "SELECT Z_PK, ZTITLE1 FROM ZICCLOUDSYNCINGOBJECT "
                    "WHERE ZTITLE1 IS NOT NULL ORDER BY ZTITLE1"
                ).fetchall()
                bodies = self._notes_bodies(db_new)
                with open(out, "w", encoding="utf-8") as f:
                    for r in rows:
                        title = r["ZTITLE1"] or "(без названия)"
                        f.write(f"=== {title} ===\n")
                        body = bodies.get(r["Z_PK"], "")
                        if body:
                            f.write(body.strip() + "\n")
                        f.write("\n")
                        count += 1
            except Exception:
                pass
            finally:
                self._close(db_new)
        elif db_old:
            try:
                rows = db_old.execute(
                    "SELECT ZTITLE, ZCONTENT FROM ZNOTE n "
                    "LEFT JOIN ZNOTEBODY b ON b.ZNOTE = n.Z_PK"
                ).fetchall()
                with open(out, "w", encoding="utf-8") as f:
                    for r in rows:
                        f.write(f"=== {r['ZTITLE'] or '(без названия)'} ===\n")
                        f.write(_strip_html(r["ZCONTENT"] or "") + "\n\n")
                        count += 1
            except Exception:
                pass
            finally:
                self._close(db_old)
        return count

    # ============================================================
    #  Поэлементный просмотр и выборочное извлечение (для браузера)
    # ============================================================
    def list_items(self, category: str) -> list[dict]:
        return {
            "photos": self.list_photos, "contacts": self.list_contacts,
            "notes": self.list_notes, "calendar": self.list_calendar,
            "messages": self.list_messages, "voicememos": self.list_voicememos,
            "files": self.list_files,
        }.get(category, lambda: [])()

    def extract_selected(self, category: str, ids: list[str], dest: str) -> int:
        fn = {
            "photos": self._extract_photos_sel, "contacts": self._extract_contacts_sel,
            "notes": self._extract_notes_sel, "calendar": self._extract_calendar_sel,
            "messages": self._extract_messages_sel, "voicememos": self._extract_voicememos_sel,
            "files": self._extract_files_sel,
        }.get(category)
        if not fn:
            return 0
        os.makedirs(dest, exist_ok=True)
        return fn(list(ids or []), dest)

    # ---------- фото ----------
    def list_photos(self) -> list[dict]:
        conn = self._connect()
        out = []
        try:
            for r in self._query(conn, self._PHOTOS):
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                name = os.path.basename(r["relativePath"]) or r["fileID"]
                try:
                    st = os.stat(disk)
                    size = st.st_size
                    dt = datetime.datetime.fromtimestamp(st.st_mtime)
                except OSError:
                    size, dt = 0, None
                video = os.path.splitext(name)[1].lower() in _VIDEO_EXT
                out.append({
                    "id": r["fileID"], "name": name,
                    "group": _month_full(dt) if dt else "Без даты",
                    "_ts": dt.timestamp() if dt else 0,
                    "year": dt.year if dt else None,
                    "month": dt.month if dt else None,
                    "day": dt.day if dt else None,
                    "place": None,  # геоданные — из Photos.sqlite, отдельная задача
                    "video": video, "dur": None,
                    "size": round(size / 1048576, 2),
                    "scene": "ph" + str(sum(map(ord, r["fileID"][:8])) % 6),
                })
        finally:
            self._close(conn)
        out.sort(key=lambda x: x["_ts"], reverse=True)
        for it in out:
            it.pop("_ts", None)
        return out

    def _extract_photos_sel(self, ids, dest) -> int:
        if not ids:
            return 0
        conn = self._connect()
        copied = 0
        try:
            qs = ",".join("?" * len(ids))
            rows = self._query(conn, self._PHOTOS + f" AND fileID IN ({qs})", tuple(ids))
            for r in rows:
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                name = os.path.basename(r["relativePath"]) or r["fileID"]
                out = os.path.join(dest, name)
                base, ext = os.path.splitext(name)
                n = 1
                while os.path.exists(out):
                    out = os.path.join(dest, f"{base}_{n}{ext}")
                    n += 1
                try:
                    shutil.copy2(disk, out)
                    copied += 1
                except OSError:
                    pass
        finally:
            self._close(conn)
        return copied

    # ---------- контакты ----------
    def _contacts_db(self):
        conn = self._connect()
        try:
            return self._open_db_file(conn, self._CONTACTS)
        finally:
            self._close(conn)

    def list_contacts(self) -> list[dict]:
        db = self._contacts_db()
        if not db:
            return []
        try:
            persons = db.execute(
                "SELECT ROWID, First, Last, Organization FROM ABPerson"
            ).fetchall()
            vals = self._contact_values(db)
            out = []
            for p in persons:
                v = vals.get(p["ROWID"], [])
                emails = [x for x in v if "@" in x]
                phones = [x for x in v if "@" not in x]
                name = " ".join(x for x in (p["First"], p["Last"]) if x) \
                    or p["Organization"] or "(без имени)"
                out.append({
                    "id": "c" + str(p["ROWID"]), "name": name,
                    "phone": phones[0] if phones else "",
                    "email": emails[0] if emails else "",
                    "org": p["Organization"] or "",
                })
            out.sort(key=lambda x: x["name"].lower())
            return out
        finally:
            self._close(db)

    @staticmethod
    def _contact_values(db) -> dict[int, list[str]]:
        values: dict[int, list[str]] = {}
        try:
            for row in db.execute(
                "SELECT record_id, value FROM ABMultiValue WHERE value IS NOT NULL"
            ):
                values.setdefault(row["record_id"], []).append(str(row["value"]))
        except Exception:
            pass
        return values

    def _extract_contacts_sel(self, ids, dest) -> int:
        db = self._contacts_db()
        if not db:
            return 0
        rowids = {int(i[1:]) for i in ids if i[1:].isdigit()}
        try:
            persons = db.execute(
                "SELECT ROWID, First, Last, Organization FROM ABPerson"
            ).fetchall()
            vals = self._contact_values(db)
            sel = [p for p in persons if not rowids or p["ROWID"] in rowids]
            # CSV
            with open(os.path.join(dest, "contacts.csv"), "w", newline="",
                      encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow(["Имя", "Фамилия", "Организация", "Телефоны", "Email"])
                for p in sel:
                    v = vals.get(p["ROWID"], [])
                    w.writerow([p["First"] or "", p["Last"] or "",
                                p["Organization"] or "",
                                "; ".join(x for x in v if "@" not in x),
                                "; ".join(x for x in v if "@" in x)])
            # vCard
            with open(os.path.join(dest, "contacts.vcf"), "w", encoding="utf-8") as f:
                for p in sel:
                    v = vals.get(p["ROWID"], [])
                    first, last = p["First"] or "", p["Last"] or ""
                    f.write("BEGIN:VCARD\nVERSION:3.0\n")
                    f.write(f"N:{last};{first};;;\n")
                    f.write(f"FN:{(first + ' ' + last).strip() or p['Organization'] or ''}\n")
                    if p["Organization"]:
                        f.write(f"ORG:{p['Organization']}\n")
                    for ph in (x for x in v if "@" not in x):
                        f.write(f"TEL:{ph}\n")
                    for em in (x for x in v if "@" in x):
                        f.write(f"EMAIL:{em}\n")
                    f.write("END:VCARD\n")
            return len(sel)
        finally:
            self._close(db)

    # ---------- заметки ----------
    def _notes_db(self):
        conn = self._connect()
        try:
            db = self._open_db_file(conn, self._NOTES_NEW)
            return (db, "new") if db else (self._open_db_file(conn, self._NOTES_OLD), "old")
        finally:
            self._close(conn)

    def list_notes(self) -> list[dict]:
        db, kind = self._notes_db()
        if not db:
            return []
        try:
            out = []
            if kind == "new":
                rows = db.execute(
                    "SELECT Z_PK, ZTITLE1, ZMODIFICATIONDATE1 FROM ZICCLOUDSYNCINGOBJECT "
                    "WHERE ZTITLE1 IS NOT NULL ORDER BY ZMODIFICATIONDATE1 DESC"
                ).fetchall()
                bodies = self._notes_bodies(db)
                for r in rows:
                    text = (bodies.get(r["Z_PK"], "") or "").strip()
                    dt = _cfabs_to_dt(r["ZMODIFICATIONDATE1"])
                    out.append({
                        "id": "n" + str(r["Z_PK"]),
                        "title": r["ZTITLE1"] or "(без названия)",
                        "text": text, "snippet": " ".join(text.split())[:90],
                        "date": f"{dt.day} {_RU_MON[dt.month - 1]}" if dt else "",
                        "month": dt.month if dt else None, "day": dt.day if dt else None,
                    })
            else:
                rows = db.execute(
                    "SELECT n.Z_PK AS pk, ZTITLE, ZCONTENT FROM ZNOTE n "
                    "LEFT JOIN ZNOTEBODY b ON b.ZNOTE = n.Z_PK"
                ).fetchall()
                for r in rows:
                    text = _strip_html(r["ZCONTENT"] or "").strip()
                    out.append({
                        "id": "n" + str(r["pk"]),
                        "title": r["ZTITLE"] or "(без названия)",
                        "text": text, "snippet": " ".join(text.split())[:90], "date": "",
                    })
            return out
        except Exception:
            return []
        finally:
            self._close(db)

    def _extract_notes_sel(self, ids, dest) -> int:
        items = {it["id"]: it for it in self.list_notes()}
        sel = [items[i] for i in ids if i in items] or list(items.values())
        count = 0
        for it in sel:
            fn = _safe_name(it["title"], it["id"]) + ".txt"
            path = os.path.join(dest, fn)
            n = 1
            while os.path.exists(path):
                path = os.path.join(dest, _safe_name(it["title"], it["id"]) + f"_{n}.txt")
                n += 1
            try:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(it["title"] + "\n\n" + (it["text"] or ""))
                count += 1
            except OSError:
                pass
        return count

    # ---------- календарь ----------
    def _calendar_db(self):
        conn = self._connect()
        try:
            return self._open_db_file(conn, self._CALENDAR)
        finally:
            self._close(conn)

    def list_calendar(self) -> list[dict]:
        db = self._calendar_db()
        if not db:
            return []
        try:
            rows = db.execute(
                "SELECT ROWID, summary, start_date, all_day FROM CalendarItem "
                "ORDER BY start_date"
            ).fetchall()
        except Exception:
            try:
                rows = db.execute(
                    "SELECT ROWID, summary, start_date FROM CalendarItem ORDER BY start_date"
                ).fetchall()
            except Exception:
                rows = []
        out = []
        try:
            for i, r in enumerate(rows):
                dt = _cfabs_to_dt(r["start_date"])
                if not dt:
                    continue
                allday = False
                try:
                    allday = bool(r["all_day"])
                except (IndexError, KeyError):
                    pass
                out.append({
                    "id": "e" + str(r["ROWID"]),
                    "title": r["summary"] or "(без названия)",
                    "day": str(dt.day), "mon": _RU_MON[dt.month - 1], "month": dt.month,
                    "time": "" if allday else dt.strftime("%H:%M"), "allday": allday,
                    "loc": "", "color": _EV_COLORS[i % len(_EV_COLORS)],
                })
            return out
        finally:
            self._close(db)

    def _extract_calendar_sel(self, ids, dest) -> int:
        db = self._calendar_db()
        if not db:
            return 0
        rowids = {int(i[1:]) for i in ids if i[1:].isdigit()}
        try:
            rows = db.execute(
                "SELECT ROWID, summary, start_date, end_date FROM CalendarItem "
                "ORDER BY start_date"
            ).fetchall()
            sel = [r for r in rows if not rowids or r["ROWID"] in rowids]
            with open(os.path.join(dest, "calendar.csv"), "w", newline="",
                      encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow(["Событие", "Начало", "Конец"])
                for r in sel:
                    s = _cfabs_to_dt(r["start_date"])
                    e = _cfabs_to_dt(r["end_date"])
                    w.writerow([r["summary"] or "",
                                s.strftime("%d.%m.%Y %H:%M") if s else "",
                                e.strftime("%d.%m.%Y %H:%M") if e else ""])
            # iCalendar (.ics) — открывается в Google/Apple Calendar, Outlook
            with open(os.path.join(dest, "calendar.ics"), "w", encoding="utf-8") as f:
                f.write(_build_ics(
                    (r["ROWID"], r["summary"] or "",
                     _cfabs_to_dt(r["start_date"]), _cfabs_to_dt(r["end_date"]))
                    for r in sel))
            return len(sel)
        except Exception:
            return 0
        finally:
            self._close(db)

    # ---------- сообщения (SMS/iMessage) ----------
    def _sms_db(self):
        conn = self._connect()
        try:
            return self._open_db_file(conn, self._SMS)
        finally:
            self._close(conn)

    def list_messages(self) -> list[dict]:
        db = self._sms_db()
        if not db:
            return []
        try:
            rows = db.execute(
                "SELECT c.ROWID AS cid, c.chat_identifier AS ident, c.display_name AS dname, "
                "COUNT(m.ROWID) AS cnt, MAX(m.date) AS maxd "
                "FROM chat c "
                "LEFT JOIN chat_message_join cmj ON cmj.chat_id = c.ROWID "
                "LEFT JOIN message m ON m.ROWID = cmj.message_id "
                "GROUP BY c.ROWID ORDER BY maxd DESC"
            ).fetchall()
            out = []
            for r in rows:
                last = db.execute(
                    "SELECT text FROM message m JOIN chat_message_join cmj "
                    "ON cmj.message_id = m.ROWID WHERE cmj.chat_id = ? "
                    "ORDER BY m.date DESC LIMIT 1", (r["cid"],)
                ).fetchone()
                dt = _cfabs_to_dt(r["maxd"])
                name = r["dname"] or r["ident"] or "(без имени)"
                snippet = (last["text"] if last and last["text"] else "").strip()
                out.append({
                    "id": "m" + str(r["cid"]), "name": name,
                    "snippet": " ".join(snippet.split())[:90],
                    "count": r["cnt"] or 0,
                    "date": f"{dt.day} {_RU_MON[dt.month - 1]}" if dt else "",
                    "month": dt.month if dt else None, "day": dt.day if dt else None,
                    "text": "",
                })
            return out
        except Exception:
            return []
        finally:
            self._close(db)

    def _extract_messages_sel(self, ids, dest) -> int:
        db = self._sms_db()
        if not db:
            return 0
        cids = {int(i[1:]) for i in ids if i[1:].isdigit()}
        count = 0
        csv_rows = []   # накапливаем для общего messages.csv
        try:
            chats = db.execute(
                "SELECT ROWID, chat_identifier, display_name FROM chat"
            ).fetchall()
            for ch in chats:
                if cids and ch["ROWID"] not in cids:
                    continue
                msgs = db.execute(
                    "SELECT m.text, m.date, m.is_from_me, h.id AS handle "
                    "FROM message m JOIN chat_message_join cmj ON cmj.message_id = m.ROWID "
                    "LEFT JOIN handle h ON h.ROWID = m.handle_id "
                    "WHERE cmj.chat_id = ? ORDER BY m.date", (ch["ROWID"],)
                ).fetchall()
                title = ch["display_name"] or ch["chat_identifier"] or str(ch["ROWID"])
                rows = []
                for m in msgs:
                    dt = _cfabs_to_dt(m["date"])
                    who = "Я" if m["is_from_me"] else (m["handle"] or title)
                    ts = dt.strftime("%d.%m.%Y %H:%M") if dt else ""
                    text = (m["text"] or "").strip()
                    rows.append((ts, who, text, bool(m["is_from_me"])))
                    csv_rows.append((title, ts, who, text))
                base = _safe_name(title, "chat")
                # .txt — простой текст
                with open(_uniq_path(dest, base, ".txt"), "w", encoding="utf-8") as f:
                    f.write(f"Переписка: {title}\n\n")
                    for ts, who, text, _im in rows:
                        f.write(f"[{ts}] {who}: {text}\n")
                # .html — читаемая переписка (любой браузер)
                with open(_uniq_path(dest, base, ".html"), "w", encoding="utf-8") as f:
                    f.write(_build_messages_html(title, rows))
                count += 1
            # общий messages.csv — для таблиц и импорта в другие программы
            if csv_rows:
                with open(os.path.join(dest, "messages.csv"), "w", newline="",
                          encoding="utf-8-sig") as f:
                    w = csv.writer(f)
                    w.writerow(["Чат", "Дата", "Отправитель", "Текст"])
                    w.writerows(csv_rows)
            return count
        except Exception:
            return count
        finally:
            self._close(db)

    # ---------- голосовые заметки ----------
    def list_voicememos(self) -> list[dict]:
        conn = self._connect()
        out = []
        try:
            for r in self._query(conn, self._VOICEMEMOS):
                disk = self._file_on_disk(r["fileID"])
                if not disk or os.path.splitext(r["relativePath"])[1].lower() \
                        not in (".m4a", ".caf", ".aac", ".mp3"):
                    continue
                try:
                    st = os.stat(disk)
                    size, dt = st.st_size, datetime.datetime.fromtimestamp(st.st_mtime)
                except OSError:
                    size, dt = 0, None
                out.append({
                    "id": r["fileID"],
                    "name": os.path.splitext(os.path.basename(r["relativePath"]))[0] or r["fileID"],
                    "dur": None, "size": round(size / 1048576, 2),
                    "date": f"{dt.day} {_RU_MON[dt.month - 1]}" if dt else "",
                    "month": dt.month if dt else None, "day": dt.day if dt else None,
                })
        finally:
            self._close(conn)
        return out

    def _extract_voicememos_sel(self, ids, dest) -> int:
        return self._copy_by_fileids(self._VOICEMEMOS, ids, dest)

    # ---------- все файлы ----------
    def list_files(self) -> list[dict]:
        conn = self._connect()
        out = []
        try:
            for r in self._query(conn, self._ALL_FILES):
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                try:
                    size = os.path.getsize(disk)
                except OSError:
                    size = 0
                rel = r["relativePath"] or r["fileID"]
                app, kind = _pretty_domain(r["domain"])
                out.append({
                    "id": r["fileID"], "name": os.path.basename(rel) or rel,
                    "path": rel, "size": round(size / 1048576, 2),
                    "app": app, "kind": kind,
                })
        finally:
            self._close(conn)
        out.sort(key=lambda x: (x["app"], -x["size"]))
        return out

    def _extract_files_sel(self, ids, dest) -> int:
        """Извлечь любые выбранные файлы, сохраняя структуру папок приложения."""
        if not ids:
            return 0
        conn = self._connect()
        copied = 0
        try:
            qs = ",".join("?" * len(ids))
            rows = self._query(conn, f"fileID IN ({qs})", tuple(ids))
            for r in rows:
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                app, _ = _pretty_domain(r["domain"])
                rel = (r["relativePath"] or r["fileID"]).lstrip("/")
                out = os.path.join(dest, _safe_name(app, "app"), rel)
                os.makedirs(os.path.dirname(out), exist_ok=True)
                base, ext = os.path.splitext(out)
                n = 1
                while os.path.exists(out):
                    out = f"{base}_{n}{ext}"
                    n += 1
                try:
                    shutil.copy2(disk, out)
                    copied += 1
                except OSError:
                    pass
        finally:
            self._close(conn)
        return copied

    def _copy_by_fileids(self, where, ids, dest) -> int:
        if not ids:
            return 0
        conn = self._connect()
        copied = 0
        try:
            qs = ",".join("?" * len(ids))
            rows = self._query(conn, where + f" AND fileID IN ({qs})", tuple(ids))
            for r in rows:
                disk = self._file_on_disk(r["fileID"])
                if not disk:
                    continue
                name = os.path.basename(r["relativePath"]) or r["fileID"]
                out = os.path.join(dest, name)
                base, ext = os.path.splitext(name)
                n = 1
                while os.path.exists(out):
                    out = os.path.join(dest, f"{base}_{n}{ext}")
                    n += 1
                try:
                    shutil.copy2(disk, out)
                    copied += 1
                except OSError:
                    pass
        finally:
            self._close(conn)
        return copied

    @staticmethod
    def _notes_bodies(db) -> dict[int, str]:
        """Лучшая попытка достать текст заметок (ZICNOTEDATA.ZDATA — gzip)."""
        result: dict[int, str] = {}
        try:
            rows = db.execute(
                "SELECT ZNOTE, ZDATA FROM ZICNOTEDATA WHERE ZDATA IS NOT NULL"
            ).fetchall()
        except Exception:
            return result
        for r in rows:
            try:
                raw = gzip.decompress(r["ZDATA"])
                result[r["ZNOTE"]] = _readable_text(raw)
            except Exception:
                continue
        return result


_DOMAIN_NAMES = {
    "CameraRollDomain": ("Фото и видео", "медиа"),
    "MediaDomain": ("Медиа", "медиа"),
    "HomeDomain": ("Система и приложения", "система"),
    "WirelessDomain": ("Связь", "система"),
    "SystemPreferencesDomain": ("Настройки", "система"),
    "KeychainDomain": ("Связка ключей", "система"),
    "ManagedPreferencesDomain": ("Настройки", "система"),
    "RootDomain": ("Система", "система"),
    "DatabaseDomain": ("Базы данных", "система"),
}


def _pretty_domain(domain: str) -> tuple[str, str]:
    """Человекочитаемое имя приложения/раздела по домену файла."""
    domain = domain or ""
    if domain in _DOMAIN_NAMES:
        return _DOMAIN_NAMES[domain]
    for prefix in ("AppDomainGroup-", "AppDomainPlugin-", "AppDomain-", "SysContainerDomain-",
                   "SysSharedContainerDomain-"):
        if domain.startswith(prefix):
            bundle = domain[len(prefix):]
            name = bundle.rsplit(".", 1)[-1] or bundle
            return (name, "приложение")
    return (domain or "Прочее", "файлы")


def _strip_html(text: str) -> str:
    import re
    return re.sub(r"<[^>]+>", "", text or "")


def _readable_text(raw: bytes) -> str:
    """Выдернуть печатный текст из бинарного protobuf заметки (грубо)."""
    import re
    try:
        s = raw.decode("utf-8", errors="ignore")
    except Exception:
        return ""
    # оставляем буквы/цифры/пунктуацию/пробелы, режем управляющие
    s = re.sub(r"[^\S\r\n]{0,}[\x00-\x08\x0b\x0c\x0e-\x1f]+", " ", s)
    s = "".join(ch for ch in s if ch.isprintable() or ch in "\n\r\t ")
    return s.strip()
