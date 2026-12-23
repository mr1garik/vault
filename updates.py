"""
Проверка обновлений через GitHub Releases.

Приложение сравнивает свою версию (app.__version__) с тегом последнего
релиза в репозитории. Если на GitHub версия новее — интерфейс показывает
баннер со ссылкой на страницу загрузки. Никакой автозамены бинарника: это
было бы небезопасно (подпись кода, права доступа) — только уведомление.

Сетевой запрос идёт на api.github.com с обобщённым User-Agent (без каких-либо
данных пользователя). Любая ошибка (нет сети, нет релизов) трактуется как
«обновлений нет» и молча игнорируется.
"""

from __future__ import annotations

import json
import re
import urllib.request

# Подставляется при подготовке релиза (один и тот же плейсхолдер везде).
REPO = "mr1garik/vault"
_API = "https://api.github.com/repos/{repo}/releases/latest"


def _ver(s: str) -> tuple:
    """'v1.2.3' / '1.2' -> (1,2,3). Нечисловые хвосты игнорируются."""
    nums = re.findall(r"\d+", s or "")
    nums = [int(x) for x in nums[:3]]
    while len(nums) < 3:
        nums.append(0)
    return tuple(nums)


def check(current: str, repo: str | None = None, timeout: float = 6.0) -> dict:
    """Вернуть {update: bool, version, url, notes} или {update: False}."""
    repo = repo or REPO
    if not repo or "OWNER/REPO" in repo:
        return {"update": False}
    req = urllib.request.Request(
        _API.format(repo=repo),
        headers={"User-Agent": "Vault-Updater",
                 "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.load(r)
    except Exception:  # noqa: BLE001  (нет сети / нет релизов / 404 — не беда)
        return {"update": False}

    tag = data.get("tag_name") or ""
    if _ver(tag) > _ver(current):
        return {
            "update": True,
            "version": tag.lstrip("vV"),
            "url": data.get("html_url") or f"https://github.com/{repo}/releases/latest",
            "notes": (data.get("body") or "")[:400],
        }
    return {"update": False, "version": tag.lstrip("vV")}
