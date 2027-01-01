use super::{blocking, State};
use crate::{error::{Error, Result}, events, files::{self, Clip, FileHit, IndexStatus}, platform::{self, AppEntry}, security, AppState};
use std::path::Path;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn apps_list() -> Result<Vec<AppEntry>> { blocking(platform::shell::list_apps).await }
/// Only ids Windows itself lists can be launched.
#[tauri::command]
pub async fn app_launch(id: String) -> Result<()> {
    blocking(move || {
        if !platform::shell::list_apps()?.iter().any(|a| a.id == id) { return Err(Error::msg("That app is no longer installed")); }
        platform::shell::launch_app(&id)
    }).await
}
#[tauri::command]
pub async fn app_icon(app: AppHandle, target: String, is_app: bool) -> Result<Option<String>> {
    blocking(move || { if !is_app { security::existing(Path::new(&target))?; } Ok(super::desktop::cache_icon(&app.state::<AppState>(), &target, is_app)) }).await
}
#[tauri::command]
pub async fn file_open(path: String) -> Result<()> { blocking(move || platform::shell::open(&security::existing(Path::new(&path))?.to_string_lossy())).await }
#[tauri::command]
pub async fn file_reveal(path: String) -> Result<()> { blocking(move || platform::shell::reveal(&security::existing(Path::new(&path))?)).await }
#[tauri::command]
pub async fn files_search(app: AppHandle, query: String) -> Result<Vec<FileHit>> {
    blocking(move || { let st = app.state::<AppState>(); if !st.config.get().modules.files { return Ok(vec![]); } files::search(&st.store, &query, 60) }).await
}
#[tauri::command]
pub async fn files_recent(app: AppHandle) -> Result<Vec<FileHit>> {
    blocking(move || {
        if !app.state::<AppState>().config.get().privacy.recent_files { return Err(Error::msg("Recent files are off. Turn them on in Settings → Privacy.")); }
        Ok(platform::shell::recent()?.into_iter().map(|p| {
            let m = std::fs::metadata(&p).ok();
            FileHit {
                name: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), size: m.as_ref().map(|m| m.len()).unwrap_or(0), dir: false,
                modified: m.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0), path: p.to_string_lossy().into(),
            }
        }).collect())
    }).await
}
#[tauri::command]
pub fn index_status(st: State) -> IndexStatus { st.index.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub fn index_rebuild(st: State) { st.reindex.notify_one() }

#[tauri::command]
pub fn clips_list(st: State, query: String) -> Result<Vec<Clip>> { files::clips(&st.store, query.trim()) }
#[tauri::command]
pub fn clip_copy(st: State, id: i64) -> Result<()> {
    let t: String = st.store.conn().query_row("SELECT text FROM clipboard WHERE id=?1", [id], |r| r.get(0))?;
    platform::clipboard::write_text(&t)
}
#[tauri::command]
pub fn clip_pin(app: AppHandle, st: State, id: i64, pinned: bool) -> Result<()> { st.store.conn().execute("UPDATE clipboard SET pinned=?2 WHERE id=?1", rusqlite::params![id, pinned])?; events::emit(&app, events::CLIPBOARD, ()); Ok(()) }
#[tauri::command]
pub fn clip_delete(app: AppHandle, st: State, id: i64) -> Result<()> { st.store.conn().execute("DELETE FROM clipboard WHERE id=?1", [id])?; events::emit(&app, events::CLIPBOARD, ()); Ok(()) }
#[tauri::command]
pub fn clips_clear(app: AppHandle, st: State, pinned_too: bool) -> Result<()> {
    st.store.conn().execute("DELETE FROM clipboard WHERE ?1 OR pinned=0", [pinned_too])?;
    events::emit(&app, events::CLIPBOARD, ());
    Ok(())
}
#[tauri::command]
pub fn palette_toggle(app: AppHandle) { crate::toggle_palette(&app) }
