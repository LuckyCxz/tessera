use super::{blocking, State};
use crate::{creative::{self, Asset, Collection, Project}, desktop, error::{Error, Result}, events, gaming::{self, Playback}, security, themes::{self, Parts, Theme}, wallpaper::{self, Assignment, Assignments, LibraryItem, Playlist, Resolved, Schedule}, AppState};
use std::path::Path;
use tauri::{AppHandle, Manager};

#[tauri::command]
pub fn themes_list(st: State) -> Result<Vec<Theme>> { themes::all(&st.store) }
#[tauri::command]
pub fn theme_active(st: State) -> Theme { themes::active(&st) }
#[tauri::command]
pub async fn theme_apply(app: AppHandle, id: String, parts: Parts) -> Result<Theme> {
    blocking(move || {
        let st = app.state::<AppState>();
        let t = themes::apply(&st, &id, parts)?;
        if parts.wallpaper { st.wallpaper_changed.notify_one(); events::emit(&app, events::WALLPAPER, st.wallpapers.get()); }
        if parts.widgets { events::emit(&app, events::WIDGETS, st.widgets.all()); }
        if parts.dock { events::emit(&app, events::DOCK, st.dock.all()); }
        events::emit(&app, events::SETTINGS, st.config.get());
        events::emit(&app, events::THEME, themes::active(&st));
        desktop::sync(&app);
        Ok(t)
    }).await
}
#[tauri::command]
pub fn theme_save(app: AppHandle, st: State, theme: Theme) -> Result<Theme> {
    let t = themes::save(&st.store, theme)?;
    if st.config.get().active_theme == t.id { events::emit(&app, events::THEME, t.clone()); }
    Ok(t)
}
#[tauri::command]
pub fn theme_delete(app: AppHandle, st: State, id: String) -> Result<()> {
    if themes::builtin().iter().any(|t| t.id == id) { return Err(Error::msg("Built-in themes can't be removed")); }
    st.store.delete::<Theme>(&id)?;
    events::emit(&app, events::THEME, themes::active(&st));
    Ok(())
}
#[tauri::command]
pub async fn theme_export(app: AppHandle, id: String, path: String) -> Result<()> {
    blocking(move || {
        let p = Path::new(&path);
        if !p.is_absolute() || p.extension().is_none_or(|e| e != "tessera") { return Err(Error::msg("Themes use the .tessera extension")); }
        themes::export(&app.state::<AppState>(), &id, p)
    }).await
}
#[tauri::command]
pub async fn theme_import(app: AppHandle, path: String) -> Result<Theme> { blocking(move || themes::import(&app.state::<AppState>(), Path::new(&path))).await }

// ── Wallpapers ──

fn wallpaper_changed(app: &AppHandle) {
    let st = app.state::<AppState>();
    st.wallpaper_changed.notify_one();
    events::emit(app, events::WALLPAPER, st.wallpapers.get());
    desktop::sync(app);
}
/// Paths in the result point into the library folder the asset protocol allows.
#[tauri::command]
pub fn wallpapers_list(st: State) -> Result<Vec<LibraryItem>> { st.store.list() }
#[tauri::command]
pub async fn wallpaper_import(app: AppHandle, path: String) -> Result<LibraryItem> { blocking(move || wallpaper::import(&app.state::<AppState>(), Path::new(&path))).await }
#[tauri::command]
pub async fn wallpaper_delete(app: AppHandle, id: String) -> Result<()> { blocking(move || { wallpaper::remove(&app.state::<AppState>(), &id)?; wallpaper_changed(&app); Ok(()) }).await }
#[tauri::command]
pub fn wallpaper_assignments(st: State) -> Assignments { st.wallpapers.get() }
#[tauri::command]
pub fn wallpaper_assign(app: AppHandle, st: State, monitor: String, assignment: Option<Assignment>) -> Result<()> { st.wallpapers.assign(&st.store, &monitor, assignment)?; wallpaper_changed(&app); Ok(()) }
#[tauri::command]
pub fn wallpaper_resolve(st: State, monitor: String) -> Resolved { wallpaper::resolve(&st, &monitor) }
#[tauri::command]
pub fn wallpaper_hidden(st: State) -> Vec<String> { st.wallpaper_hidden.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub fn playback_get(st: State) -> Playback { st.playback.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub fn playback_toggle(app: AppHandle, st: State, paused: bool) -> Playback {
    *st.user_paused.lock().unwrap_or_else(|p| p.into_inner()) = paused;
    gaming::refresh(&app);
    playback_get(st)
}
#[tauri::command]
pub fn playlists_list(st: State) -> Result<Vec<Playlist>> { st.store.list() }
#[tauri::command]
pub fn playlist_save(app: AppHandle, st: State, playlist: Playlist) -> Result<()> {
    if playlist.items.len() > 500 || !(1..=10080).contains(&playlist.minutes) { return Err(Error::msg("Rotation must be between 1 minute and 7 days")); }
    for i in &playlist.items { i.validate()?; }
    st.store.put(&playlist)?; wallpaper_changed(&app); Ok(())
}
#[tauri::command]
pub fn playlist_delete(app: AppHandle, st: State, id: String) -> Result<()> { st.store.delete::<Playlist>(&id)?; wallpaper_changed(&app); Ok(()) }
#[tauri::command]
pub fn schedules_list(st: State) -> Result<Vec<Schedule>> { st.store.list() }
#[tauri::command]
pub fn schedule_save(app: AppHandle, st: State, schedule: Schedule) -> Result<()> {
    if chrono::NaiveTime::parse_from_str(&schedule.time, "%H:%M").is_err() || schedule.days.iter().any(|d| !(1..=7).contains(d)) { return Err(Error::msg("Enter a time like 18:30")); }
    schedule.source.validate()?;
    st.store.put(&schedule)?; wallpaper_changed(&app); Ok(())
}
#[tauri::command]
pub fn schedule_delete(app: AppHandle, st: State, id: String) -> Result<()> { st.store.delete::<Schedule>(&id)?; wallpaper_changed(&app); Ok(()) }

// ── Creative workspace ──

#[tauri::command]
pub fn projects_list(st: State) -> Result<Vec<Project>> { st.store.list() }
#[tauri::command]
pub fn project_save(st: State, project: Project) -> Result<()> {
    if !(16.0..=10000.0).contains(&project.width) || !(16.0..=10000.0).contains(&project.height) { return Err(Error::msg("Canvas size must be between 16 and 10000 pixels")); }
    st.store.put(&project)
}
#[tauri::command]
pub fn project_delete(st: State, id: String) -> Result<()> { st.store.delete::<Project>(&id) }
#[tauri::command]
pub fn collections_list(st: State) -> Result<Vec<Collection>> { st.store.list() }
#[tauri::command]
pub fn collection_save(st: State, collection: Collection) -> Result<()> { for i in &collection.images { security::plain_name(i)?; } st.store.put(&collection) }
#[tauri::command]
pub fn collection_delete(st: State, id: String) -> Result<()> { st.store.delete::<Collection>(&id) }
#[tauri::command]
pub async fn asset_import(app: AppHandle, path: String) -> Result<Asset> { blocking(move || creative::import(&app.state::<AppState>(), &security::existing(Path::new(&path))?)).await }
#[tauri::command]
pub async fn asset_import_bytes(app: AppHandle, data: String) -> Result<Asset> { blocking(move || creative::import_bytes(&app.state::<AppState>(), &data)).await }
#[tauri::command]
pub fn asset_dir(st: State, kind: String) -> Result<String> {
    Ok(match kind.as_str() { "library" => st.dirs.library(), "creative" => st.dirs.creative(), "icons" => st.dirs.icons(), _ => return Err(Error::msg("Unknown folder")) }.to_string_lossy().into())
}
#[tauri::command]
pub async fn creative_export(path: String, data: String) -> Result<()> { blocking(move || creative::export(Path::new(&path), &data)).await }
