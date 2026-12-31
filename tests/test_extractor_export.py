"""Тесты экспорта в стандартные форматы (iCalendar .ics).

Другой тест-модуль заглушает `extractor` в sys.modules, поэтому здесь грузим
настоящий модуль из файла под отдельным именем — extractor зависит только от
стандартной библиотеки, так что импортируется без устройства и GUI.
"""
import os
import sys
import datetime
import importlib.util
import unittest

_ROOT = os.path.join(os.path.dirname(__file__), "..")
_spec = importlib.util.spec_from_file_location(
    "extractor_real", os.path.join(_ROOT, "extractor.py"))
extractor = importlib.util.module_from_spec(_spec)
sys.modules["extractor_real"] = extractor   # нужно до exec_module для @dataclass
_spec.loader.exec_module(extractor)


class IcsEscapeTest(unittest.TestCase):
    def test_special_chars(self):
        self.assertEqual(extractor._ics_escape("a,b;c"), "a\\,b\\;c")
        self.assertEqual(extractor._ics_escape("line1\nline2"), "line1\\nline2")
        self.assertEqual(extractor._ics_escape("back\\slash"), "back\\\\slash")
        self.assertEqual(extractor._ics_escape("drop\rcr"), "dropcr")

    def test_none(self):
        self.assertEqual(extractor._ics_escape(None), "")


class IcsDtTest(unittest.TestCase):
    def test_format(self):
        dt = datetime.datetime(2026, 12, 31, 9, 5, 0)
        self.assertEqual(extractor._ics_dt(dt), "20261231T090500")

    def test_none(self):
        self.assertEqual(extractor._ics_dt(None), "")


class BuildIcsTest(unittest.TestCase):
    def _cal(self):
        s = datetime.datetime(2026, 12, 31, 10, 0, 0)
        e = datetime.datetime(2026, 12, 31, 11, 0, 0)
        return extractor._build_ics([
            (1, "Встреча; важная", s, e),
            (2, "Без конца", s, None),
            (3, "Пропуск без даты", None, None),
        ])

    def test_structure(self):
        ics = self._cal()
        self.assertTrue(ics.startswith("BEGIN:VCALENDAR\r\n"))
        self.assertTrue(ics.rstrip().endswith("END:VCALENDAR"))
        self.assertIn("VERSION:2.0", ics)
        self.assertEqual(ics.count("BEGIN:VEVENT"), 2)   # событие без даты пропущено
        self.assertEqual(ics.count("END:VEVENT"), 2)

    def test_fields(self):
        ics = self._cal()
        self.assertIn("DTSTART:20261231T100000", ics)
        self.assertIn("DTEND:20261231T110000", ics)
        self.assertIn("SUMMARY:Встреча\\; важная", ics)   # ; экранирована
        self.assertIn("UID:1@vault", ics)

    def test_crlf_line_endings(self):
        ics = self._cal()
        self.assertIn("\r\n", ics)
        # каждая непустая строка завершается CRLF
        for line in ics.split("\r\n"):
            self.assertNotIn("\n", line)


class MessagesHtmlTest(unittest.TestCase):
    def _html(self):
        return extractor._build_messages_html("Чат с <Аней>", [
            ("31.12.2026 10:00", "Аня", "Привет & как дела?", False),
            ("31.12.2026 10:01", "Я", "Норм\nвторая строка", True),
        ])

    def test_structure_and_escape(self):
        h = self._html()
        self.assertTrue(h.startswith("<!DOCTYPE html>"))
        self.assertIn("<title>Чат с &lt;Аней&gt;</title>", h)   # экранирование title
        self.assertIn("Привет &amp; как дела?", h)             # экранирование &
        self.assertIn("<br>", h)                               # перенос строки → <br>
        self.assertNotIn("<Аней>", h)                          # сырых тегов нет

    def test_me_class(self):
        h = self._html()
        self.assertEqual(h.count("class='m me'"), 1)   # одно моё сообщение
        self.assertEqual(h.count("class='m'"), 1)      # одно входящее


class UniqPathTest(unittest.TestCase):
    def test_unique(self):
        import tempfile
        d = tempfile.mkdtemp()
        p1 = extractor._uniq_path(d, "chat", ".txt")
        open(p1, "w").close()
        p2 = extractor._uniq_path(d, "chat", ".txt")
        self.assertNotEqual(p1, p2)
        self.assertTrue(p2.endswith("chat_1.txt"))


if __name__ == "__main__":
    unittest.main()
