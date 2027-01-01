# Tessera

Windows desktop customization app: Rust + Tauri 2 backend, React + TypeScript frontend, SQLite. Read `ARCHITECTURE.md` before changing structure and `ROADMAP.md` for what is unverified and what is next.

## Commands

- `npm install`, then `npm run tauri dev` (Windows, Rust MSVC toolchain) to run it
- `npm run check`, `npm test`, `cargo test --manifest-path src-tauri/Cargo.toml` before every commit
- `npm run types` after changing any Rust struct that derives `TS`

## Rules

- Rust owns state. The UI shows what the backend confirms and never assumes success.
- A new command needs: the function in `src-tauri/src/commands/`, its name in `commands/mod.rs`, and its type in `src/types/commands.ts`. Events: `events.rs` and `src/types/events.ts`.
- Windows calls live only in `platform/win/`. Mirror each one in `platform/stub.rs`, which must report "not available", never fake a value.
- Only `desktop/mod.rs` creates windows. Change state, then call `desktop::sync`.
- Only `services/online.rs` opens connections. Anything that reads personal activity or uses the internet starts off and is listed in Settings, Privacy and in `PRIVACY.md`. The update check is the one exception.
- Anything imported (themes, media, paths) goes through `security/`. Themes are data and are never executed.
- No buttons that do nothing and no invented data. Say so in the UI when something is unavailable.
- Interface text: plain, sentence case, active verbs; say what happened and how to fix it.
- If `TERMS.md` changes in a way people must agree to again, raise `TERMS_VERSION` in `src/app/Terms.tsx`.

## Releasing

1. Set the same version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Add `## X.Y.Z (YYYY-MM-DD)` with `- ` lines to `CHANGELOG.md`. Users read these in the update prompt, so write them for users.
3. Commit to `main` and wait for the Check workflow to pass.
4. The owner opens Actions, Release, Run workflow. It tests, builds, signs and publishes.

Publishing offers the update to every installed copy, so ask the owner first. Never print, commit or ask for the private signing key. It exists only in the owner's backup and the `TESSERA_SIGNING_KEY` repository secret. Never change `TESSERA_UPDATE_PUBKEY`: installed copies would stop accepting updates.

## Status

- The owner runs it on a real Windows PC (MSI, x64). Ask them to check Windows-only behaviour and use `%LOCALAPPDATA%\app.tessera.desktop\tessera.log`.
- Written mostly on Linux, so `platform/win/` has had little real-world use. Least proven: wallpaper behind icons, taskbar replacement, dock layers, media, brightness, radios.
- Next, in order: work through the Windows checklist in `ROADMAP.md`, measure idle CPU and memory, then the "Next" list there.
