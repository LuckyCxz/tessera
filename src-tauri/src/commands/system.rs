use super::{blocking, State};
use crate::{desktop, error::{Error, Result}, events, gaming::{self, GamingState}, notifications::{self, Notice}, platform::{self, *}, services::online::{self, LyricLine}, system::{self, Disk, Stats}, AppState};
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn system_stats(app: AppHandle) -> Result<Stats> { blocking(move || Ok(app.state::<AppState>().sampler.stats())).await }
#[tauri::command]
pub async fn system_disks() -> Result<Vec<Disk>> { blocking(|| Ok(system::disks())).await }
#[tauri::command]
pub async fn system_gpus(app: AppHandle) -> Result<Vec<Gpu>> { blocking(move || Ok(app.state::<AppState>().sampler.gpus())).await }
#[tauri::command]
pub async fn volume_get() -> Result<Volume> { blocking(platform::system::volume).await }
#[tauri::command]
pub async fn volume_set(level: f64) -> Result<Volume> { blocking(move || platform::system::set_volume(level)).await }
#[tauri::command]
pub async fn mute_set(muted: bool) -> Result<Volume> { blocking(move || platform::system::set_muted(muted)).await }
#[tauri::command]
pub async fn brightness_get() -> Result<Vec<Brightness>> { blocking(platform::system::brightness).await }
#[tauri::command]
pub async fn brightness_set(kind: String, index: u32, level: f64) -> Result<f64> { blocking(move || platform::system::set_brightness(&kind, index, level)).await }
#[tauri::command]
pub async fn radios_get() -> Result<Vec<Radio>> { blocking(platform::system::radios).await }
#[tauri::command]
pub async fn radio_set(kind: String, on: bool) -> Result<Vec<Radio>> { blocking(move || platform::system::set_radio(&kind, on)).await }
#[tauri::command]
pub async fn power_action(action: PowerAction) -> Result<()> { blocking(move || platform::system::power(action)).await }

#[tauri::command]
pub fn media_get(st: State) -> MediaInfo { st.media.lock().unwrap_or_else(|p| p.into_inner()).clone() }
#[tauri::command]
pub async fn media_control(action: MediaAction) -> Result<()> { blocking(move || platform::media::control(action)).await }
#[tauri::command]
pub async fn media_lyrics(app: AppHandle) -> Result<Vec<LyricLine>> {
    blocking(move || {
        let st = app.state::<AppState>();
        if !st.config.get().privacy.online_lyrics { return Err(Error::msg("Online lyrics are off. Turn them on in Settings, Privacy.")); }
        let m = st.media.lock().unwrap_or_else(|p| p.into_inner()).clone();
        if !m.available || m.artist.is_empty() { return Err(Error::msg("No lyrics for this")); }
        let key = format!("{}|{}", m.title, m.artist);
        let mut g = st.lyrics.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((k, l)) = &*g { if *k == key { return Ok(l.clone()); } }
        let l = online::lyrics(&m.title, &m.artist, &m.album, m.duration_ms / 1000)?;
        *g = Some((key, l.clone()));
        Ok(l)
    }).await
}

#[tauri::command]
pub fn gaming_get(st: State) -> GamingState { st.gaming.lock().unwrap_or_else(|p| p.into_inner()).clone() }
pub fn force_gaming(app: &AppHandle, on: Option<bool>) {
    let st = app.state::<AppState>();
    let g = { let mut g = st.gaming.lock().unwrap_or_else(|p| p.into_inner()); g.forced = on.unwrap_or(!g.forced); g.clone() };
    events::emit(app, events::GAMING, g);
    gaming::refresh(app);
    desktop::sync(app);
}
#[tauri::command]
pub fn gaming_force(app: AppHandle, on: bool) { force_gaming(&app, Some(on)) }

/// Asks Windows for permission; only turns the setting on if it was granted.
#[tauri::command]
pub async fn notifications_request(app: AppHandle) -> Result<bool> {
    blocking(move || {
        let ok = platform::toasts::request_access()?;
        super::config::apply(&app, serde_json::json!({"overlay": {"windows_notifications": ok}}))?;
        Ok(ok)
    }).await
}
#[tauri::command]
pub fn notices_get(st: State) -> Vec<Notice> { st.notices.lock().unwrap_or_else(|p| p.into_inner()).iter().map(|(n, _)| n.clone()).collect() }
/// Opens the chat or app a notice came from.
#[tauri::command]
pub async fn notice_open(app: AppHandle, id: String) -> Result<()> { blocking(move || notifications::open(&app.state::<AppState>(), &id)).await }
#[tauri::command]
pub fn notices_clear(st: State) { st.notices.lock().unwrap_or_else(|p| p.into_inner()).clear() }
#[tauri::command]
pub fn notice_test(app: AppHandle) { notifications::local(&app, "Test notification", "This is how your reminders will look.") }
