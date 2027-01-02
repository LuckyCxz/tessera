# Roadmap and honest status

## Verification so far

| Check | Result |
| --- | --- |
| Rust unit tests on Linux | Pass |
| Rust unit tests as a Windows binary, under Wine | Pass (one system-reading test skipped: Wine lacks a performance API) |
| Frontend tests | Pass |
| Real app, real IPC, on Linux | Launches; pages, themes, widgets, persistence across restart checked by eye |
| Windows `.exe` and installer | Build; the exe starts under Wine, which has no WebView2 |
| **On a real Windows PC** | **Opened by the first user; checklist below still open** |

The app was first installed and opened on a real PC with 0.1.0, and the dock worked there. Nothing below has been checked item by item.

First findings from 0.3.0 on Windows 11, fixed in 0.3.1 and confirmed there, along with the in-app update: the dock counted its own window as covering it and always slid away; pinned apps got a second icon when opened; packaged apps showed a generic icon.


- [ ] Widget window: shape, staying on the desktop, Win+D, 125–200% scaling
- [ ] Live wallpaper behind icons (classic and 24H2 desktop)
- [ ] Still wallpaper set and restore, per monitor
- [ ] Dock: app list, icons, launch, focus, running dots, drag and drop
- [ ] Taskbar replacement: hiding on all displays, freed space, restore on quit and after a crash
- [ ] Dock layers: sliding away, staying behind windows
- [ ] Media sessions, artwork, seeking
- [ ] Reading Windows notifications from an unpackaged app
- [ ] Notch: opening on hover, shape while it grows, clicking a Discord message opens that chat (also Canary), idle graphics use
- [ ] Volume, brightness (built-in and external), Wi-Fi and Bluetooth switches, power actions
- [ ] Gaming mode with a real game; sleep and resume; Explorer restart; unplugging a monitor
- [ ] Idle CPU and memory measurements
- [ ] Installer and uninstaller

## Known limits

- **Tray icons** belong to the Windows taskbar and cannot be shown in the dock.
- **Taskbar replacement** has no window thumbnails, badges or jump lists, and the dock shows on one display only.
- **Blur:** widgets and the dock do not blur windows behind them (see ARCHITECTURE).
- **Incoming calls** are recognised from notification wording. Windows has no call signal for desktop apps.
- **Opening the right chat** works for Discord only, and reads a Windows database that is not documented. If Windows or Discord changes it, a click just opens the app.
- **Clipboard history** keeps text only, unencrypted.
- **File index** refreshes every six hours or on request, not instantly.
- **Lyrics** depend on lrclib.net having the song.
- **Canvas:** no cropping, multi-select or layers panel yet. Projects use images by reference; deleting a project leaves its images in the library.
- **GIF wallpapers** cannot be frozen mid-frame; pausing shows a blurred still.
- **Theme icons and background images:** themes carry wallpaper, widgets, dock, colours, type, surfaces and motion. Custom icon packs are not in the format yet.
- **Turning off Wallpaper, Music or Clipboard** hides and stops their work, but a sleeping listener thread stays until exit.
- **No code signing**, so Windows SmartScreen will warn on first run. (Updates have their own signature, which SmartScreen does not know about.)

## Next

1. Work through the Windows checklist above and fix what it finds.
2. Measure idle cost with everything on; set budgets.
3. Code signing.
4. Canvas cropping and multi-select; icon packs in themes; live file index.
5. Online theme marketplace.
