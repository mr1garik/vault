"""Юнит-тесты чистых хелперов app.py — конфиг, свободное место, формат размера.

Тяжёлые модули (webview, imobile и т.д.) заглушаются, чтобы импортировать app
без GUI и без устройства.
"""
import os
import sys
import tempfile
import types
import shutil
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

# Заглушки модулей, которых нет в CI / без которых app не импортируется.
for _name in ("webview", "imobile", "extractor", "tray", "appdata",
              "passwords", "android"):
    sys.modules.setdefault(_name, types.ModuleType(_name))

import app  # noqa: E402


class FmtTest(unittest.TestCase):
    def test_sizes(self):
        self.assertEqual(app._fmt(0), "0 Б")
        self.assertEqual(app._fmt(512), "512 Б")
        self.assertEqual(app._fmt(1536), "1.5 КБ")
        self.assertEqual(app._fmt(5 * 1024 ** 2), "5.0 МБ")
        self.assertTrue(app._fmt(3 * 1024 ** 3).endswith("ГБ"))


class FreeSpaceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_existing_dir(self):
        self.assertGreater(app._free_space(self.tmp), 0)

    def test_nonexistent_descends_to_ancestor(self):
        deep = os.path.join(self.tmp, "no", "such", "deep", "dir")
        self.assertGreater(app._free_space(deep), 0)


class ConfigTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self._old = os.environ.get("XDG_CONFIG_HOME")
        os.environ["XDG_CONFIG_HOME"] = self.tmp

    def tearDown(self):
        if self._old is None:
            os.environ.pop("XDG_CONFIG_HOME", None)
        else:
            os.environ["XDG_CONFIG_HOME"] = self._old
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_missing_config_returns_empty(self):
        self.assertEqual(app._load_config(), {})

    def test_roundtrip(self):
        if sys.platform.startswith("win") or sys.platform == "darwin":
            self.skipTest("XDG config path only on this branch")
        app._save_config({"dest": "/some/backups", "n": 2})
        loaded = app._load_config()
        self.assertEqual(loaded.get("dest"), "/some/backups")
        self.assertEqual(loaded.get("n"), 2)

    def test_corrupt_json_returns_empty(self):
        if sys.platform.startswith("win") or sys.platform == "darwin":
            self.skipTest("XDG config path only on this branch")
        os.makedirs(app._config_dir(), exist_ok=True)
        with open(app._config_path(), "w", encoding="utf-8") as fh:
            fh.write("{ not valid json ")
        self.assertEqual(app._load_config(), {})


if __name__ == "__main__":
    unittest.main()
