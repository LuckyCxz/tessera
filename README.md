# Tessera

Desktop customization for Windows: widgets, live wallpapers, a dock, a music window, a notch for music and notifications, search, planning tools and a small canvas, tied together by themes.

Built with Rust, Tauri 2, React, TypeScript and SQLite. Everything runs and stays on your PC.

## Download

Get `Tessera-Setup.exe` from the [latest release](https://github.com/LuckyCxz/tessera/releases/latest). Windows may warn about an unknown publisher, because the app is not code-signed.

By using Tessera you agree to the [terms of use](TERMS.md). See also the [privacy page](PRIVACY.md).

## Requirements

Windows 10 (1809+) or Windows 11, 64-bit, with Microsoft Edge WebView2 (preinstalled on Windows 11).

## Run from source (Windows)

Install [Rust](https://rustup.rs) with the MSVC build tools, and Node 22+.

```
npm install
npm run tauri dev      # live-reloading development build
npm run tauri build    # release build and installer
```

`scripts/build-windows.sh` cross-compiles the same app from Linux with mingw-w64.

## Checks

```
npm run check                                     # TypeScript
npm test                                          # frontend tests
cargo test --manifest-path src-tauri/Cargo.toml   # Rust tests
npm run types                                     # regenerate TypeScript types from Rust
```

## Where things live

| What | Where |
| --- | --- |
| Settings, tasks, notes, themes | `%LOCALAPPDATA%\app.tessera.desktop\tessera.db` |
| Wallpapers and canvas images | `…\library` |
| Log (local only) | `…\tessera.log` |

## Privacy

No account and no telemetry. Tessera asks GitHub for updates unless you turn that off. Weather, lyrics, clipboard history, file search, recent files and reading Windows notifications are all off until you turn them on. Apart from updates, only weather (Open-Meteo or OpenWeatherMap) and lyrics (lrclib.net) use the internet.

See [ROADMAP.md](ROADMAP.md) for what is verified, what is not, and known limits.

## Licence

All rights reserved, apart from third-party parts under their own licences. The source is here to read and build; the terms of use say what you may do with the app.
