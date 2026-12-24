"""Юнит-тесты updates.py — разбор версий, выбор файла под ОС, логика check().

Чистый stdlib: гоняется в CI без устройства и без pywebview.
"""
import io
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import updates  # noqa: E402


class VerParseTest(unittest.TestCase):
    def test_basic(self):
        self.assertEqual(updates._ver("v1.2.3"), (1, 2, 3))
        self.assertEqual(updates._ver("1.2"), (1, 2, 0))
        self.assertEqual(updates._ver("3"), (3, 0, 0))

    def test_edge(self):
        self.assertEqual(updates._ver(""), (0, 0, 0))
        self.assertEqual(updates._ver(None), (0, 0, 0))
        self.assertEqual(updates._ver("1.2.3.4"), (1, 2, 3))  # только первые три
        self.assertEqual(updates._ver("Vault 2.0.0-beta"), (2, 0, 0))

    def test_ordering(self):
        self.assertGreater(updates._ver("1.10.0"), updates._ver("1.9.9"))
        self.assertGreater(updates._ver("2.0.0"), updates._ver("1.99.99"))
        self.assertEqual(updates._ver("1.0"), updates._ver("v1.0.0"))


class PlatformAssetTest(unittest.TestCase):
    ASSETS = [
        {"name": "Vault-1.0-macos.dmg", "browser_download_url": "u-mac", "size": 10},
        {"name": "Vault-1.0-windows.exe", "browser_download_url": "u-win", "size": 20},
    ]

    def test_macos(self):
        with mock.patch.object(updates.sys, "platform", "darwin"):
            self.assertEqual(updates._platform_asset(self.ASSETS),
                             ("u-mac", "Vault-1.0-macos.dmg", 10))

    def test_windows(self):
        with mock.patch.object(updates.sys, "platform", "win32"):
            self.assertEqual(updates._platform_asset(self.ASSETS),
                             ("u-win", "Vault-1.0-windows.exe", 20))

    def test_other_platform(self):
        with mock.patch.object(updates.sys, "platform", "linux"):
            self.assertEqual(updates._platform_asset(self.ASSETS), (None, None, 0))

    def test_empty(self):
        with mock.patch.object(updates.sys, "platform", "darwin"):
            self.assertEqual(updates._platform_asset([]), (None, None, 0))
            self.assertEqual(updates._platform_asset(None), (None, None, 0))


class CheckGuardTest(unittest.TestCase):
    """Предохранитель: нереальный repo отключает проверку без сети."""

    def test_placeholder_repo_arg(self):
        self.assertEqual(updates.check("1.0.0", repo="OWNER/REPO"), {"update": False})

    def test_default_placeholder(self):
        with mock.patch.object(updates, "REPO", "OWNER/REPO"):
            self.assertEqual(updates.check("1.0.0"), {"update": False})

    def test_empty_default(self):
        with mock.patch.object(updates, "REPO", ""):
            self.assertEqual(updates.check("1.0.0"), {"update": False})


class CheckNetworkTest(unittest.TestCase):
    def _call(self, tag, current):
        import json
        payload = json.dumps({"tag_name": tag, "html_url": "h",
                              "body": "notes", "assets": []}).encode()
        with mock.patch.object(updates.urllib.request, "urlopen",
                               return_value=io.BytesIO(payload)):
            return updates.check(current, repo="owner/repo")

    def test_newer_version_updates(self):
        r = self._call("v2.0.0", "1.0.0")
        self.assertTrue(r["update"])
        self.assertEqual(r["version"], "2.0.0")

    def test_same_version_no_update(self):
        self.assertFalse(self._call("v1.0.0", "1.0.0")["update"])

    def test_older_version_no_update(self):
        self.assertFalse(self._call("v0.9.0", "1.0.0")["update"])

    def test_network_error_is_silent(self):
        with mock.patch.object(updates.urllib.request, "urlopen",
                               side_effect=OSError("no net")):
            self.assertEqual(updates.check("1.0.0", repo="owner/repo"),
                             {"update": False})


if __name__ == "__main__":
    unittest.main()
