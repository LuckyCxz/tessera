use super::{blocking, State};
use crate::{configuration::Settings, desktop, error::{Error, Result}, events, gaming, platform, services::ModuleStatus, wallpaper, AppState};
use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::HashMap, path::PathBuf};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

#[tauri::command]
pub fn settings_get(st: State) -> Settings { st.config.get() }

/// Applies a patch and its side effects. If Windows refuses a side effect the
/// patch is rolled back, so settings never claim something that is not true.
pub fn apply(app: &AppHandle, patch: Value) -> Result<Settings> {
    let st = app.state::<AppState>();
    // Choosing the same shortcut again means "try it once more".
    let retry = patch == json!({"general": {"launcher_hotkey": st.config.get().general.launcher_hotkey}});
    let (old, new) = st.config.patch(&st.store, patch)?;
    let side = (|| -> Result<()> {
        if old.startup != new.startup && (old.startup.launch_at_login || new.startup.launch_at_login) { platform::startup::set(new.startup.launch_at_login, new.startup.start_minimized)?; }
        if retry || old.general.launcher_hotkey != new.general.launcher_hotkey { crate::register_hotkey(app, &new.general.launcher_hotkey)?; }
        Ok(())
    })();
    if let Err(e) = side {
        st.config.patch(&st.store, serde_json::to_value(&old)?)?;
        let _ = crate::register_hotkey(app, &old.general.launcher_hotkey);
        return Err(e);
    }
    if old.modules != new.modules || old.taskbar != new.taskbar || old.dock.layer != new.dock.layer || old.overlay.windows_notifications != new.overlay.windows_notifications { crate::start_modules(app); }
    if old.modules.wallpaper && !new.modules.wallpaper { if let Err(e) = wallpaper::restore_original(&st) { log::warn!("restore wallpaper: {e}"); } }
    // First acceptance of the terms is also the first moment a check may run.
    if old.terms_accepted == 0 && new.terms_accepted > 0 { st.update_check.notify_one(); }
    // Turning it off also forgets what was already read.
    if old.overlay.windows_notifications && !new.overlay.windows_notifications { st.notices.lock().unwrap_or_else(|p| p.into_inner()).retain(|(n, _)| !n.id.starts_with('w')); }
    if old.files != new.files { st.reindex.notify_one(); }
    if old.weather != new.weather { *st.weather.lock().unwrap_or_else(|p| p.into_inner()) = None; }
    gaming::refresh(app);
    desktop::sync(app);
    events::emit(app, events::SETTINGS, new.clone());
    Ok(new)
}

#[tauri::command]
pub async fn settings_update(app: AppHandle, patch: Value) -> Result<Settings> { blocking(move || apply(&app, patch)).await }

#[tauri::command]
pub async fn settings_reset(app: AppHandle) -> Result<Settings> {
    blocking(move || { let mut d = Settings::default(); d.onboarded = true; d.terms_accepted = app.state::<AppState>().config.get().terms_accepted; d.active_theme = app.state::<AppState>().config.get().active_theme; apply(&app, serde_json::to_value(d)?) }).await
}

fn absolute(p: &str) -> Result<PathBuf> {
    let p = PathBuf::from(p);
    if p.is_absolute() && p.parent().is_some_and(|d| d.is_dir()) { Ok(p) } else { Err(Error::msg("Choose a folder that exists")) }
}

#[tauri::command]
pub async fn backup_create(app: AppHandle, path: String) -> Result<()> {
    blocking(move || {
        let p = absolute(&path)?;
        if p.extension().is_none_or(|e| e != "tessera-backup") { return Err(Error::msg("Backups use the .tessera-backup extension")); }
        app.state::<AppState>().store.backup_to(&p)
    }).await
}

/// Restores, then restarts so every module starts from the restored state.
#[tauri::command]
pub async fn backup_restore(app: AppHandle, path: String) -> Result<()> {
    let a = app.clone();
    blocking(move || a.state::<AppState>().store.restore_from(&crate::security::existing(path.as_ref())?)).await?;
    app.restart()
}

#[derive(Serialize, TS)] #[ts(export)]
pub struct AppInfo { version: String, data_dir: String, #[ts(type = "number")] data_size: u64, windows: bool, modules: Vec<ModuleStatus>, window_errors: HashMap<String, String> }

#[tauri::command]
pub async fn app_info(app: AppHandle) -> Result<AppInfo> {
    blocking(move || {
        let st = app.state::<AppState>();
        let errors = st.window_errors.lock().unwrap_or_else(|p| p.into_inner()).clone();
        Ok(AppInfo {
            version: app.package_info().version.to_string(), data_dir: st.dirs.0.to_string_lossy().into(), windows: cfg!(windows),
            data_size: walkdir::WalkDir::new(&st.dirs.0).into_iter().flatten().filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum(),
            modules: st.supervisor.status(), window_errors: errors,
        })
    }).await
}

/// Restarts whatever has failed and re-creates missing windows.
#[tauri::command]
pub fn module_restart(app: AppHandle) { crate::start_modules(&app); desktop::sync(&app); }

const SECRETS: &[&str] = &["openweathermap"];

#[tauri::command]
pub fn secret_set(st: State, name: String, value: Option<String>) -> Result<()> {
    if !SECRETS.contains(&name.as_str()) { return Err(Error::msg("Unknown secret")); }
    match value.map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        Some(v) => { let b = platform::secrets::protect(v.as_bytes())?; st.store.conn().execute("INSERT OR REPLACE INTO secrets VALUES (?1,?2)", rusqlite::params![name, b])?; }
        None => { st.store.conn().execute("DELETE FROM secrets WHERE name=?1", [name])?; }
    }
    *st.weather.lock().unwrap_or_else(|p| p.into_inner()) = None;
    Ok(())
}
/// The value itself is never sent back to a window.
#[tauri::command]
pub fn secret_exists(st: State, name: String) -> Result<bool> { Ok(secret(&st, &name)?.is_some()) }

pub fn secret(st: &AppState, name: &str) -> Result<Option<String>> {
    use rusqlite::OptionalExtension;
    let b: Option<Vec<u8>> = st.store.conn().query_row("SELECT blob FROM secrets WHERE name=?1", [name], |r| r.get(0)).optional()?;
    b.map(|b| Ok(String::from_utf8_lossy(&platform::secrets::unprotect(&b)?).into_owned())).transpose()
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle) -> Result<()> { blocking(move || platform::shell::open(&app.state::<AppState>().dirs.0.to_string_lossy())).await }

#[tauri::command]
pub async fn restore_windows_wallpaper(app: AppHandle) -> Result<bool> {
    blocking(move || {
        let r = wallpaper::restore_original(&app.state::<AppState>())?;
        apply(&app, json!({"modules": {"wallpaper": false}}))?;
        Ok(r)
    }).await
}

#[tauri::command]
pub fn open_main(app: AppHandle, page: Option<String>) { crate::spawn_open(&app, page) }

/// Undoes every change made outside Tessera's own folder.
#[tauri::command]
pub async fn uninstall_cleanup(app: AppHandle) -> Result<()> {
    blocking(move || {
        apply(&app, json!({"startup": {"launch_at_login": false}, "taskbar": {"hide": false}, "modules": {"wallpaper": false}}))?;
        Ok(())
    }).await
}

#[tauri::command]
pub fn update_get(st: State) -> crate::updates::UpdateState { st.update.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<crate::updates::UpdateState> { blocking(move || crate::updates::check(&app, false)).await }
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<()> { blocking(move || crate::updates::install(&app)).await }
#[tauri::command]
pub fn update_dismiss(app: AppHandle) { crate::updates::dismiss(&app) }
/// Why the search shortcut does not work, or null when it does.
#[tauri::command]
pub fn hotkey_error(st: State) -> Option<String> { st.hotkey_error.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub fn app_quit(app: AppHandle) { app.exit(0) }
