# Vault

[![Release](https://img.shields.io/github/v/release/mr1garik/vault?sort=semver)](https://github.com/mr1garik/vault/releases/latest)
[![Build & Release](https://github.com/mr1garik/vault/actions/workflows/release.yml/badge.svg)](https://github.com/mr1garik/vault/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)

> 🌐 **English** · [Русский](README.ru.md)

A cross-platform GUI app for **backing up your iPhone** (the way iTunes/Finder
does): full backup, encryption, dated copies, restore, and browsing a backup's
contents with selective extraction of photos, contacts, notes and calendar.
Plus an **Android → iPhone bridge** for moving photos, videos, files and
contacts.

Runs on **macOS**, **Windows** and **Linux**. The phone connects over USB
through the [libimobiledevice](https://libimobiledevice.org) library. No
jailbreak required.

## Download

Ready-made builds are on the **[Releases](https://github.com/mr1garik/vault/releases/latest)**
page (a macOS `.zip` with `Vault.app`, a Windows `.zip` and a Linux `.zip`).
Project site: **[GitHub Pages](https://mr1garik.github.io/vault/)**.

> You still need the **libimobiledevice** utilities to run it (on macOS —
> `brew install libimobiledevice`; on Windows — the binaries next to the app
> or on PATH), and **ADB** for the Android bridge. Details below.

The interface is available in three languages — **Russian, English,
Ukrainian** — with a switcher in the top-right corner; your choice is
remembered. You can also set the language via the `?lang=ru|en|uk` URL
parameter.

> On the first connection your iPhone shows a **"Trust This Computer?"**
> prompt — tap "Trust" and enter your passcode. This is Apple's protection
> and cannot be bypassed.

---

## What you need to install

### 1. Python 3.10+

- **macOS:** usually already present; otherwise `brew install python` or get
  it from python.org.
- **Windows:** download from https://www.python.org/downloads/ and tick
  **"Add Python to PATH"** during installation.

### 1a. pywebview (the window shell)

The interface is built with HTML/CSS and shown in a native window via
[pywebview](https://pywebview.flowrl.com): WKWebView on macOS, Edge WebView2
on Windows, WebKitGTK on Linux (all already available on the system). Install
with a single command:

```bash
pip install pywebview
```

No other packages are required — the styling is bundled in the `web/` folder.

### 1b. Tray / menu-bar icon (optional)

During backup and restore Vault shows progress in the system tray
(Windows/Linux) or the menu bar (macOS), even when the window is minimized —
with a percentage and a **Show / Cancel / Quit** menu.

- **macOS** — works out of the box: it uses the native `NSStatusItem` via
  PyObjC, which ships together with pywebview.
- **Windows / Linux** — one extra package is needed (the ring icon is drawn
  with Pillow):

  ```bash
  pip install pystray pillow
  ```

If the package is missing, no problem: the app simply starts without the
icon, and everything else works as usual.

### 2. libimobiledevice (device communication utilities)

The app needs 4 utilities: `idevice_id`, `ideviceinfo`, `idevicepair`,
`idevicebackup2`.

#### macOS
```bash
brew install libimobiledevice
```
After that everything is on PATH and the app finds the utilities itself.

#### Linux
Install from your distribution's package manager, for example on
Debian/Ubuntu:
```bash
sudo apt install libimobiledevice-utils
```

#### Windows
There are no official ready-made builds, so there are two ways:

**Option A — put the binaries next to the app (recommended).**
Download a libimobiledevice build for Windows (for example from the
[imobiledevice-net releases](https://github.com/libimobiledevice-win32/imobiledevice-net/releases)
project — grab the archive with the `.exe` files) and extract all `.exe` and
`.dll` into:
```
iphone-backup\bin\windows\
```
The app looks for the utilities there first.

**Option B — add them to PATH** (if you installed libimobiledevice globally).

> To communicate with an iPhone on Windows you also need the **Apple Mobile
> Device** drivers. The easiest way is to install **iTunes from Apple's site**
> (not the Microsoft Store) — it installs the required driver. You don't have
> to launch iTunes itself.

---

## Running

```bash
cd iphone-backup
python app.py
```
(on Windows sometimes `py app.py`)

1. Connect the iPhone over USB and unlock it — it appears in the window on its
   own.
2. Change the backup folder if needed ("Change").
3. Click **"Create backup"**.
4. The first time, confirm "Trust" on the phone.

Progress, **download speed** (MB/s and total transferred) and a log are shown
in the window. The backup is saved to `<folder>/<device UDID>/` — in the same
format as iTunes, so it can be restored with standard tools.

---

## Project structure

```
iphone-backup/
├── app.py          # entry point: native window (pywebview) + Python bridge
├── web/            # interface
│   ├── index.html  #   markup
│   ├── styles.css  #   styling (light iOS-style minimalism)
│   └── app.js      #   UI logic and calls into Python
├── imobile.py      # wrapper over the libimobiledevice utilities (backup/restore)
├── extractor.py    # reading a backup and extracting photos/contacts/notes/calendar
├── tray.py         # tray / menu-bar icon with progress (optional)
├── appdata.py      # app data live over USB (pymobiledevice3, optional)
├── passwords.py    # passwords from an encrypted backup (iOSbackup, optional)
├── android.py      # Android → iPhone bridge over ADB (optional)
├── requirements.txt # dependencies (required + optional)
├── README.md       # this file (English)
├── README.ru.md    # Russian version
└── bin/
    ├── windows/    # put the Windows .exe files here
    └── macos/      # (optional) macOS binaries
```

---

## Features and notes

- **Full USB backup** in iTunes format.
- **Dated copies.** The "Backup folder" field is the root folder; each backup
  goes into its own dated subfolder (`iPhone_YYYY-MM-DD_HH-MM-SS`). The
  **"Saved backups"** list shows every version with its date and size; from any
  of them you can restore or open the browser.
- **Speed, size and time.** During a backup you see the speed, how much has
  been transferred and an estimate of the total size, plus **how much is left
  as a percentage and roughly by time** (ETA) — so you can plan; during a
  restore — the exact size of the copy.
- **Resilience to connection drops.** If the iPhone disconnects mid-backup
  (a bumped cable, the phone locking, etc.), Vault does not abort with an
  error but shows "waiting for reconnection" and, as soon as the device comes
  back, **continues the backup from where it stopped** — `idevicebackup2`'s
  copying is incremental, so only what's missing is fetched, not everything
  again. By default up to 30 attempts, waiting up to 10 minutes for the device
  to return.
- **Progress icon in the tray / menu bar.** While copying is in progress, the
  progress is visible in the system tray (Windows) or the menu bar (macOS)
  even with the window minimized; closing the window during a backup does not
  quit the app but hides it to the tray (you can quit from the icon's menu).
- **Browsing a backup and selective extraction.** The **"View backup"** link
  (or "View" on any copy in the list) opens the **backup browser**:
  - on the left — categories with object counts;
  - on the right — the objects themselves: a **gallery** of photos/videos,
    lists of messages, contacts, notes, voice memos and events;
  - you can **tick only what you need** (or "Select all"), open any item in a
    **preview**, and click **"Extract selected"**.

  Categories and formats:
  - **Photos and videos** — as files. Above the gallery there's a
    **year → month → day** filter chip and a **place** filter (if geodata is
    present).
  - **Messages (SMS/iMessage)** — conversations by chat → **.txt**, **.html**
    (a readable transcript for any browser) and a combined **messages.csv**.
  - **Contacts** — **.vcf and .csv**.
  - **Notes** — **.txt** (one file per note).
  - **Voice memos** — audio **.m4a** as-is.
  - **Calendar events** — **.csv** and **.ics** (iCalendar, importable into
    Calendar / Google Calendar).
  - **All files** — direct access to **any** file in the backup, grouped by
    app (WhatsApp, Telegram, documents, system…). Extracted as-is, preserving
    the app's folder structure. This is the way to get the most out of a
    backup — down to app databases and individual documents.
  - **Passwords** — website/app and Wi-Fi passwords from the keychain
    (Keychain), with show/hide, copy and export to **.csv** (for password
    managers). IMPORTANT: available **only from an encrypted backup** and when
    its password is entered — the keychain cannot be read from an unencrypted
    backup (Apple's protection). Requires the `iOSbackup` package. Keychain
    parsing is flagged as needing verification on a real encrypted backup.
  - **App data** — access to the "sandbox" of a chosen app **live over USB,
    without a full backup** (Apple's house_arrest mechanism). Pick an app →
    "Extract data" (the whole container or just the Documents folder). For some
    apps only Documents is available (marked "file sharing"). Requires the
    `pymobiledevice3` package and a connected iPhone.
  - Works for **unencrypted** backups (see below). Photo thumbnails are still
    placeholders: HEIC previews are not rendered in the window, but the name,
    size and date are real; the extracted photo itself is the original file
    from the backup.
  - Works for **unencrypted** backups. In an encrypted backup the
    `Manifest.db` index itself is encrypted, so browsing is unavailable
    without decryption (a separate task — can be added via password).
  - Note extraction is "best effort": titles always, text — as far as the
    Apple Notes format can be parsed.
- **Import photos/videos to iPhone.** The **"Import photos/videos to iPhone"**
  card on the main screen lets you pick a folder on your computer, and Vault
  uploads the photos and videos into the iPhone's media library (the `DCIM`
  section over AFC). Contacts/calendar cannot be added to iOS over USB without
  a jailbreak — that's an Apple limitation, files only.
- **Transfer photos/videos from another iPhone (iPhone → iPhone).** The
  **"Transfer photos/videos from another iPhone"** card lets you pick a backup
  of an old iPhone; Vault extracts its photos and videos and uploads them to
  the connected new iPhone. Safe, non-destructive — it erases nothing. An
  encrypted backup must be decrypted first.
- **Backup encryption.** The UI has an **"Encrypt backup"** toggle with a
  password field. Encryption is turned on at the device itself: once enabled,
  all backups of that iPhone are encrypted with the chosen password until it's
  turned off. The app brings the state to your choice before a backup.
  - Only an encrypted backup contains **passwords, Health data and Safari
    history** — without encryption Apple does not put them in the backup.
  - **Remember the password.** Without it the backup cannot be restored, and
    Apple cannot reset it.
  - To **turn off** encryption, untick the box and enter the current password
    (this is an `idevicebackup2` requirement).
- **Restore.** The **"Restore"** link (at the top — from the latest copy, or
  on a specific copy in the list) returns the device from the chosen backup.
  Before starting, the app warns that the data on the phone will be
  overwritten, and the iPhone reboots afterwards. For an encrypted copy the
  app will ask for its password.
- **Android → iPhone bridge.** The **"Transfer from Android"** card on the
  main screen opens the panel for moving data from Android over USB. The flow:
  *Android → computer → iPhone*.
  - **What gets transferred:**
    - **Photos and videos** — pulled from Android (DCIM, Pictures, Movies) and
      uploaded straight into the iPhone's media library (the `DCIM` section via
      AFC, the way ifuse/iMazing do it). They show up in "Photos"; sometimes
      you need to reconnect the iPhone for iOS to index them.
    - **Files, documents, music** — copied into a chosen folder on the
      computer (you move them onto the iPhone yourself via Finder / "Files" /
      AirDrop; iOS doesn't allow writing into other sandboxes over a cable).
    - **Contacts** — read via `adb shell content query` and collected into a
      `contacts.vcf`. iOS doesn't allow writing contacts over USB, so you open
      the file on the iPhone manually (AirDrop/email/"Files") — one tap.
  - **What can't be done** (an Apple limitation, not the app's): **SMS,
    iMessage and app conversations** (WhatsApp, etc.) can only be moved by the
    official **"Move to iOS"**, and only onto a **new/reset** iPhone during
    first-time setup.
  - **Live progress.** During the transfer you see the speed, how much has
    been copied and how much is left (in GB and percent), an estimated time
    remaining and the current file name — separately for the "from Android"
    and "to iPhone" phases.
  - **No duplicates and a space check.** Before uploading, the free space on
    the iPhone is checked (if there isn't enough, the transfer won't start and
    tells you how much is needed). Photos/videos this tool has already uploaded
    (same name and size) are skipped — handy on a re-run.
  - **Summary and folder.** The summary screen shows what went where, how much
    was skipped, the path to the folder on the computer and an **"Open folder"**
    button.
  - **Requirements:** **"USB debugging"** enabled on Android and **ADB**
    (Android Platform Tools) installed. If `adb` isn't found or debugging isn't
    allowed, the panel shows a clear animated hint. No `adb` — the section
    simply stays out of the way (everything is optional).

---

## Releases and building

### Automatic build on GitHub (recommended)

The repository has a workflow at **`.github/workflows/release.yml`**: it builds
Vault on real **macOS**, **Windows** and **Linux** and publishes the archives
to a **GitHub Release**. To cut a version:

```bash
git tag v1.0.0
git push origin v1.0.0
```

GitHub builds all targets itself and attaches `Vault-macOS.zip`,
`Vault-Windows.zip` and `Vault-Linux.zip` to the release. You can also run the
build manually (the **Actions → Build & Release → Run workflow** tab) — to test
without publishing.

**The project page** (landing) lives in `docs/` and is published to
**GitHub Pages** via `.github/workflows/pages.yml`. Enable Pages once:
**Settings → Pages → Source: GitHub Actions**.

### Build locally

On the same OS you're building for:

```bash
pip install pyinstaller pywebview pystray pillow pymobiledevice3 iOSbackup
pyinstaller --noconfirm --windowed --name Vault \
  --add-data "web:web" \
  --collect-all webview --collect-all pymobiledevice3 --collect-all iOSbackup \
  app.py
```
(on Windows the `--add-data` separator is a semicolon: `"web;web"`)

> The libimobiledevice utilities (`idevicebackup2` etc.) are not included in
> the build — they're an external dependency the user installs (on Windows you
> can drop the binaries into `bin/windows/`).

### Logo and icons

Brand assets live in `assets/brand/`:
- `vault-logo-sheet.jpg` — the source logo sheet (all variants);
- `vault-icon.png` — the square app icon (for `--icon`; for a release it's
  better to rebuild it as `.icns`/`.ico` in the required sizes).

In the interface itself the logo is a vector SVG: the mark in the header
(`web/index.html`) and the tab icon `web/favicon.svg`, so it stays crisp on
any screen and in both themes.
