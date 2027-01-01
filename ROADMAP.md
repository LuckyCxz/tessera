# Roadmap and honest status

## Verification so far

| Check | Result |
| --- | --- |
| Rust unit tests on Linux | Pass |
| Rust unit tests as a Windows binary, under Wine | Pass (one system-reading test skipped: Wine lacks a performance API) |
| Frontend tests | Pass |
| Real app, real IPC, on Linux | Launches; pages, themes, widgets, persistence across restart checked by eye |
| Windows `.exe` and installer | Build; the exe starts under Wine, which has no WebView2 |
| **On a real Windows PC** | **Not yet done** |

Everything in the next list compiles against the real Windows APIs but has never run on Windows:

- [ ] Widget window: shape, staying on the desktop, Win+D, 125–200% scaling
- [ ] Live wallpaper behind icons (classic and 24H2 desktop)
- [ ] Still wallpaper set and restore, per monitor
- [ ] Dock: app list, icons, launch, focus, running dots, drag and drop
- [ ] Media sessions, artwork, seeking
- [ ] Reading Windows notifications from an unpackaged app
- [ ] Volume, brightness (built-in and external), Wi-Fi and Bluetooth switches, power actions
- [ ] Gaming mode with a real game; sleep and resume; Explorer restart; unplugging a monitor
- [ ] Idle CPU and memory measurements
- [ ] Installer and uninstaller

## Known limits

- **Blur:** widgets and the dock do not blur windows behind them (see ARCHITECTURE).
- **Incoming calls** are recognised from notification wording. Windows has no call signal for desktop apps.
- **Clipboard history** keeps text only, unencrypted.
- **File index** refreshes every six hours or on request, not instantly.
- **Lyrics** depend on lrclib.net having the song.
- **Canvas:** no cropping, multi-select or layers panel yet. Projects use images by reference; deleting a project leaves its images in the library.
- **GIF wallpapers** cannot be frozen mid-frame; pausing shows a blurred still.
- **Theme icons and background images:** themes carry wallpaper, widgets, dock, colours, type, surfaces and motion. Custom icon packs are not in the format yet.
- **Turning off Wallpaper, Music or Clipboard** hides and stops their work, but a sleeping listener thread stays until exit.
- **No auto-update** and no code signing, so Windows SmartScreen will warn on first run.

## Next

1. Work through the Windows checklist above and fix what it finds.
2. Measure idle cost with everything on; set budgets.
3. Code signing and an update server.
4. Canvas cropping and multi-select; icon packs in themes; live file index.
5. Online theme marketplace.
