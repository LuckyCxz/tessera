# Architecture

## Shape

```
React windows  ──typed commands──▶  commands/  ──▶  feature modules  ──▶  platform/win  ──▶  Windows
     ▲                                                    │
     └───────────────── events ◀──────────────────────────┘
```

- **Rust owns state.** The frontend never assumes a change worked; it shows what the backend returns or broadcasts.
- **Types come from Rust.** Structs derive `ts_rs::TS`; `npm run types` writes `src/types/generated`. `src/types/commands.ts` and `events.ts` map names to those types.
- **One bundle, many windows.** `?view=` picks the page: main, `surface` and `wallpaper` (one per monitor), `dock`, `media`, `overlay`, `palette`.

## Backend modules

| Module | Job |
| --- | --- |
| `desktop` | The only code that creates windows. Callers change state and call `sync`; one task compares the plan with reality. |
| `widgets`, `dock`, `wallpaper`, `themes`, `productivity`, `creative`, `files` | Data, validation and rules. No window code. |
| `gaming` | Fullscreen detection and the single "should wallpapers move?" decision. |
| `services` | Supervisor: runs each module separately, catches panics, restarts with growing delays, reports state to Settings → About. `services/online.rs` is the only network code. |
| `platform` | Every Windows call. `stub.rs` mirrors it for other systems and reports "not available". |
| `security` | Path, media and archive validation. |
| `storage`, `configuration` | SQLite with migrations; typed settings with defaults and clamping. |

## Decisions worth knowing

**One transparent window per monitor, not one per widget.** Each WebView costs tens of megabytes, so all widgets on a monitor share one. `SetWindowRgn` cuts that window to the widgets' rectangles, so clicks elsewhere reach the desktop without polling the cursor. While dragging, the window is temporarily whole.

**All windows share one page process** (`--process-per-site`). Measured on the owner's PC 30 seconds after starting 0.3.1, private memory fell from 269 to 237 MB with the main window closed and from 362 to 306 MB with it open. The cost: a page that hangs or crashes its process affects every window, so heavy work belongs in Rust or on the GPU.

**Slow scenes are blended.** A scene with a `step` in `scenes.ts` is fully drawn only once per step, and the frames between are a mix of the two nearest. In the Bench workflow (no graphics card) this took 22 to 42% of the drawing time. On the owner's PC (Intel UHD, Quiet hills at 15 fps) Tessera's graphics use fell from 5.7 to 3.4%, and memory rose by about 10 MB for the two kept frames. Neon rain and Low sun move too fast and showed differences, so they have no `step`.

**The Bench workflow** (`bench/`, branches named `perf/*`) measures memory and scene drawing. `bench/memory.ps1` replaces Tessera's data, so it refuses to run outside GitHub Actions.

**Still wallpapers use Windows itself** (`IDesktopWallpaper`) and cost nothing when idle. Only scenes, GIFs and video get a render window.

**Live wallpapers use an undocumented Explorer message** (`0x052C`) to draw behind the icons. Windows has no documented way. It is confined to `platform/win/window.rs`, handles both the classic and the Windows 11 24H2 layouts, and fails visibly in Settings → About.

**Replacing the taskbar** turns on Windows' own auto-hide (which frees the space), then hides the bar. The original state is saved first and restored on switch-off, on quit, and by a helper process (`--taskbar-guard`) that waits for Tessera to end, so a crash cannot leave anyone without a taskbar.

**Glass is sampled, not composited.** Windows cannot blur behind parts of a window, so widgets show an aligned, pre-blurred copy of the wallpaper. It is cheap, but other windows are never blurred through a widget, and the copy is a still of moving scenes.

**System readings are pulled.** Nothing is sampled unless a visible widget or page asks; requests within 0.9 s share one sample.

**Where a notification leads:** the Windows listener leaves this out, so for Discord `toasts::raw` reads that app's entries from Windows' own notification database, read-only. Only the chat ids are kept and the link is rebuilt from them; the UI asks to open a notice by id and never supplies a link. Recent notices live in memory only.

**Polling that remains:** fullscreen and covered-wallpaper check every 2 s (three window queries); Windows notifications every 2 s, only when enabled, because Windows raises change events only for packaged apps; open apps every 1.5 s while the dock is on; window overlap every 0.4 s for docks that slide away; the taskbar check every 0.5 s while it is replaced.

**Dock pins are matched to windows in steps:** the exact app id, then the program the app's Start entry launches, including versioned folders (Discord) and helper programs (Steam). Packaged apps take their id from the process, because their windows do not declare one. `desktop::app_windows` is the list to use: it leaves out Tessera's own dock, widgets and overlays.

## Security

- Imported media is identified by content, size-limited and pixel-limited. Dock icons are re-encoded.
- A theme is a zip containing `theme.json` and files in `assets/`. Any other name rejects the whole archive. Themes are data: no field is executed, and app shortcuts are stripped on both export and import.
- Network and device paths are refused, since opening one can leak Windows credentials.
- API keys are encrypted with DPAPI and never returned to a window. Backups exclude keys, clipboard history and the file index.
- Desktop windows have a reduced Tauri capability set, and the CSP blocks remote content.

## Updates and releases

`updates/` reads `latest.json` from the newest GitHub release, shows every changelog entry since the installed version, and waits for a click. The installer address is built from fixed parts, and the file runs only if its signature matches the public key compiled into the app **and** names the exact version offered, which blocks replaying an old installer. The installer then waits for Tessera to close, replaces it in the same folder and restarts it.

`.github/workflows/release.yml` is started by hand from the Actions page (or by a `v*` tag): tests, build, sign, publish. It needs two repository settings made with `tools/signer`:

- secret `TESSERA_SIGNING_KEY`: contents of the PRIVATE key file
- variable `TESSERA_UPDATE_PUBKEY`: contents of the public key file

The private key must be backed up outside GitHub. Without it, installed copies can never accept another update.

To release: update the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, add a changelog entry, push to `main`, then use Run workflow.

## Adding a marketplace later

Themes already have a validated archive format and a single entry point, `themes::import`. A marketplace needs a listing service and a download step that hands the file to it. Nothing in the app pretends this exists today.
