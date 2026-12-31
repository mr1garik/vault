# CLAUDE.md

Гайд по проекту для Claude Code и других агентов. Коротко: что это, как устроено,
что нельзя ломать и как проверять изменения.

## Что это

**Vault** — кросс-платформенное (macOS + Windows + Linux) десктоп-приложение с графическим
интерфейсом для полного резервного копирования и восстановления iPhone по USB
(без джейлбрейка), выборочного извлечения данных из копии, доступа к паролям и
данным приложений, а также моста Android → iPhone.

Архитектура: нативное окно **pywebview** + веб-интерфейс (`web/`) + бэкенд на Python.
Фронтенд общается с Python через мост `js_api`; Python шлёт события в UI через
`window.evaluate_js("window.vaultX(...)")`.

## Запуск и зависимости

```bash
pip install -r requirements.txt
python app.py
```

Версии в `requirements.txt` закреплены диапазоном (важно: `pymobiledevice3>=4.0,<5.0`,
чтобы мажорное обновление не ломало API AFC/HouseArrest). `__version__` — в `app.py`.

## Модули

| Файл | Назначение |
|------|-----------|
| `app.py` | Окно pywebview, класс `Api` (мост в JS), метод `_js()` для push-колбэков в UI. Точка входа — `main()`. |
| `imobile.py` | Обёртка над CLI libimobiledevice (idevice_id, ideviceinfo, idevicepair, idevicebackup2): бэкап/восстановление/паринг/шифрование/`disk_usage`. `BackupRunner`/`RestoreRunner` с авто-переподключением. |
| `extractor.py` | Чтение и извлечение данных из готовой копии. |
| `appdata.py` | Обзор/извлечение/загрузка файлов контейнера приложения через pymobiledevice3 (HouseArrest/AFC). `_maybe()` — await sync-или-async результата; `_need()` — понятная ошибка при несовместимой версии пакета. |
| `passwords.py` | Связка ключей (пароли) через iOSbackup — только из шифрованной копии. |
| `android.py` | Мост Android → iPhone через ADB. |
| `updates.py` | Проверка обновлений через GitHub Releases + выбор файла сборки под ОС. |
| `tray.py` | Иконка и меню в системном трее. |
| `web/` | Фронтенд: `index.html`, `app.js`, `styles.css`, `favicon.svg`. |

## Фронтенд (`web/`)

- **Демо-режим.** Если `window.pywebview` недоступен (открытие `index.html` прямо в
  браузере), `api()` возвращает `null` и запускается `demo()` — так делаются скриншоты.
  Управляющие флаги в URL: `?nosplash=1`, `&theme=dark`, `&enc=1`, `&notools=1`, `&android=...`.
- **i18n.** Словарь `I18N` с тремя локалями `ru` / `en` / `uk`. Строки — через
  `t(key, vars)` и атрибуты `data-i18n` / `data-i18n-ph`. **Любой новый пользовательский
  текст обязан иметь ключ во всех трёх локалях.**
- **Темы.** Светлая/тёмная через CSS-переменные: базовый `:root` (светлая), затем
  `@media (prefers-color-scheme: dark)` и `[data-theme="dark"]`. Уважать `prefers-reduced-motion`.
- **Push из бэкенда в UI** — функции `window.vaultX(...)`, вызываемые через `Api._js`.

## Дизайн-философия (менять осознанно)

> Полная дизайн-система, правила тем/i18n/a11y и методика ревью вынесены в скилл
> **`.claude/skills/vault-design/`** — вызывай его (`/vault-design`) перед любой
> работой по интерфейсу. Ниже — краткая выжимка.


- Ультра-минимализм. Плоские поверхности **без теней**; мягкая тень только у плавающих
  слоёв (`--shadow-pop`).
- В светлой теме фон мягко-серый (`--canvas`), карточки белые — так они читаются как
  поверхности без теней. Не делать фон и карточки одного цвета.
- Табличные цифры (`font-variant-numeric: tabular-nums`) там, где числа встают в колонки.
- Акцентный цвет (`--brand`, синий) — только для «живых»/интерактивных состояний
  (активный прогресс-бар, наведение на ссылки), а не для всего подряд. Монохромный ink —
  основной «акцент» структуры.

## Критичные правила (НЕ ломать)

- **`updates.py`:** `REPO` должен быть реальным `owner/repo` (сейчас `mr1garik/vault`).
  Строку-гард `if not repo or "OWNER/REPO" in repo:` оставлять с литералом `"OWNER/REPO"` —
  это предохранитель, отключающий проверку обновлений, если репозиторий забыли подставить.
- **i18n:** добавляя ключ, обновляй `ru`, `en` и `uk` одновременно.
- Все функции с устройством/USB/крипто **нельзя протестировать в CI/на Linux** — только
  проверка синтаксиса и скриншоты фронта в демо-режиме. Это ожидаемо.

## Проверка изменений

```bash
node --check web/app.js
python3 -m py_compile app.py imobile.py extractor.py appdata.py passwords.py android.py updates.py tray.py
# баланс скобок CSS: число "{" должно равняться числу "}"
python3 -c "c=open('web/styles.css').read(); print(c.count('{'), c.count('}'))"
# юнит-тесты чистой логики (updates.py, хелперы app.py) — без устройства
python3 -m unittest discover -s tests
```

Скриншоты UI — Playwright + предустановленный Chromium, открывая `web/index.html` с
флагами демо-режима (см. выше).

## Релиз

Пуш тега `vX.Y.Z` запускает GitHub Actions (`.github/workflows/release.yml`): сборка под
macOS, Windows и Linux через **PyInstaller** и публикация релиза с файлами. Не забудь
обновить `__version__` в `app.py` и `CHANGELOG.md`. Сборки идут на публичных
GitHub-раннерах (репозиторий публичный); macOS — на `macos-latest` (Apple Silicon,
сборка под arm64 / M1–M4; Intel-раннеры macos-13 дефицитны). Linux-сборку нужно проверять на реальном Linux
(WebKitGTK + PyInstaller).
