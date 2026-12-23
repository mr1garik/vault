"""
Иконка в строке меню (macOS) / системном трее (Windows, Linux) —
индикатор процесса бэкапа/восстановления.

Полностью опционально: если нужных библиотек нет, возвращается «пустышка»,
и приложение работает как обычно, просто без значка.

- macOS   — нативно через PyObjC (NSStatusItem); PyObjC уже ставится вместе
            с pywebview. Значок и обновления выполняются в главном потоке
            через AppHelper.callAfter (требование Cocoa).
- Windows / Linux — через pystray + Pillow (значок рисуется как кольцо
            прогресса), работает в фоновом потоке.

API (все методы безопасно вызывать из любого потока):
    tray = create_tray(on_show, on_cancel, on_quit)
    tray.start()
    tray.set_busy(label)       # процесс начался
    tray.set_progress(pct)     # 0..100
    tray.set_idle()            # процесс завершён
    tray.stop()
"""

from __future__ import annotations

import sys
import threading


# --------------------------------------------------------------------------- #
#  Базовый интерфейс + «пустышка»
# --------------------------------------------------------------------------- #
class _Base:
    available = False

    def start(self):
        pass

    def set_busy(self, label="Бэкап…"):
        pass

    def set_progress(self, pct):
        pass

    def set_idle(self):
        pass

    def stop(self):
        pass


class _Noop(_Base):
    """Ничего не делает — когда трей недоступен."""
    available = False


# --------------------------------------------------------------------------- #
#  macOS — NSStatusItem (PyObjC)
# --------------------------------------------------------------------------- #
try:
    import AppKit  # type: ignore
    import objc  # type: ignore
    from PyObjCTools import AppHelper  # type: ignore

    class _MacTarget(AppKit.NSObject):
        """Приёмник действий меню (селекторы show:/cancel:/quit:)."""

        def initWithTray_(self, tray):
            self = objc.super(_MacTarget, self).init()
            if self is None:
                return None
            self._tray = tray
            return self

        def show_(self, sender):
            if self._tray.on_show:
                self._tray.on_show()

        def cancel_(self, sender):
            if self._tray.on_cancel:
                self._tray.on_cancel()

        def quit_(self, sender):
            if self._tray.on_quit:
                self._tray.on_quit()

    _MAC_OK = True
except Exception:  # noqa: BLE001
    _MAC_OK = False


class _MacTray(_Base):
    def __init__(self, on_show, on_cancel, on_quit):
        self.available = bool(_MAC_OK)
        self.on_show, self.on_cancel, self.on_quit = on_show, on_cancel, on_quit
        self._item = None
        self._cancel_item = None
        self._target = None

    # вызывается ПОСЛЕ старта Cocoa-цикла → строим в главном потоке
    def start(self):
        if self.available:
            AppHelper.callAfter(self._build)

    def _build(self):
        bar = AppKit.NSStatusBar.systemStatusBar()
        self._item = bar.statusItemWithLength_(AppKit.NSVariableStatusItemLength)
        btn = self._item.button()
        btn.setTitle_("🔒")
        btn.setToolTip_("Vault")

        menu = AppKit.NSMenu.alloc().init()
        self._target = _MacTarget.alloc().initWithTray_(self)

        def mk(title, sel):
            it = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(title, sel, "")
            it.setTarget_(self._target)
            return it

        menu.addItem_(mk("Показать Vault", "show:"))
        self._cancel_item = mk("Отменить бэкап", "cancel:")
        self._cancel_item.setEnabled_(False)
        menu.addItem_(self._cancel_item)
        menu.addItem_(AppKit.NSMenuItem.separatorItem())
        menu.addItem_(mk("Выход", "quit:"))
        self._item.setMenu_(menu)

    def set_busy(self, label="Бэкап…"):
        if self.available:
            AppHelper.callAfter(self._apply_progress, 0)

    def set_progress(self, pct):
        if self.available:
            AppHelper.callAfter(self._apply_progress, int(pct))

    def _apply_progress(self, pct):
        if self._item:
            self._item.button().setTitle_("⟳ %d%%" % pct)
            self._item.button().setToolTip_("Vault — бэкап %d%%" % pct)
        if self._cancel_item:
            self._cancel_item.setEnabled_(True)

    def set_idle(self):
        if self.available:
            AppHelper.callAfter(self._apply_idle)

    def _apply_idle(self):
        if self._item:
            self._item.button().setTitle_("🔒")
            self._item.button().setToolTip_("Vault")
        if self._cancel_item:
            self._cancel_item.setEnabled_(False)

    def stop(self):
        if self.available:
            AppHelper.callAfter(self._remove)

    def _remove(self):
        if self._item:
            AppKit.NSStatusBar.systemStatusBar().removeStatusItem_(self._item)
            self._item = None


# --------------------------------------------------------------------------- #
#  Windows / Linux — pystray + Pillow (иконка-кольцо прогресса)
# --------------------------------------------------------------------------- #
class _PystrayTray(_Base):
    def __init__(self, on_show, on_cancel, on_quit):
        self.available = False
        try:
            import pystray  # type: ignore
            from PIL import Image  # noqa: F401
        except Exception:  # noqa: BLE001
            return
        self._pystray = pystray
        self.on_show, self.on_cancel, self.on_quit = on_show, on_cancel, on_quit
        self._busy = False
        self._last_pct = -1

        self._icon = pystray.Icon(
            "vault", self._draw(None), "Vault",
            menu=pystray.Menu(
                pystray.MenuItem("Показать Vault",
                                 lambda i, item: self.on_show and self.on_show(),
                                 default=True),
                pystray.MenuItem("Отменить бэкап",
                                 lambda i, item: self.on_cancel and self.on_cancel(),
                                 enabled=lambda item: self._busy),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem("Выход", self._quit),
            ),
        )
        self.available = True

    def _quit(self, icon, item):
        if self.on_quit:
            self.on_quit()
        try:
            icon.stop()
        except Exception:  # noqa: BLE001
            pass

    def _draw(self, pct):
        """Иконка 64×64: синий кружок; при прогрессе — белое кольцо."""
        from PIL import Image, ImageDraw
        s = 64
        img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        d.ellipse((6, 6, s - 6, s - 6), fill=(10, 132, 255, 255))
        if pct is None:
            d.ellipse((26, 26, 38, 38), fill=(255, 255, 255, 255))
        else:
            pct = max(0, min(100, int(pct)))
            d.arc((11, 11, s - 11, s - 11), -90, -90 + 360 * pct // 100,
                  fill=(255, 255, 255, 255), width=7)
            d.ellipse((28, 28, 36, 36), fill=(255, 255, 255, 255))
        return img

    def start(self):
        threading.Thread(target=self._icon.run, daemon=True).start()

    def set_busy(self, label="Бэкап…"):
        self._busy = True
        self._last_pct = 0
        self._icon.icon = self._draw(0)
        self._icon.title = "Vault — %s" % label
        self._safe_update_menu()

    def set_progress(self, pct):
        self._busy = True
        pct = int(pct)
        if pct != self._last_pct:
            self._last_pct = pct
            self._icon.icon = self._draw(pct)
        self._icon.title = "Vault — бэкап %d%%" % pct

    def set_idle(self):
        self._busy = False
        self._last_pct = -1
        self._icon.icon = self._draw(None)
        self._icon.title = "Vault"
        self._safe_update_menu()

    def _safe_update_menu(self):
        try:
            self._icon.update_menu()
        except Exception:  # noqa: BLE001
            pass

    def stop(self):
        try:
            self._icon.stop()
        except Exception:  # noqa: BLE001
            pass


# --------------------------------------------------------------------------- #
#  Фабрика
# --------------------------------------------------------------------------- #
def create_tray(on_show=None, on_cancel=None, on_quit=None) -> _Base:
    """Вернуть подходящий трей для платформы или «пустышку», если недоступно."""
    try:
        if sys.platform == "darwin":
            t = _MacTray(on_show, on_cancel, on_quit)
        else:
            t = _PystrayTray(on_show, on_cancel, on_quit)
    except Exception:  # noqa: BLE001
        return _Noop()
    return t if getattr(t, "available", False) else _Noop()
