use super::{blocking, State};
use crate::{error::{Error, Result}, events, productivity::*, services::online::{self, Place, WeatherNow}, storage::Entity, AppState};
use tauri::{AppHandle, Manager};

fn changed<T: Entity>(app: &AppHandle, st: &AppState) {
    events::emit(app, events::DOCS_CHANGED, T::COLLECTION);
    if matches!(T::COLLECTION, "reminders" | "countdowns") { st.reminders_changed.notify_one(); }
}

macro_rules! crud { ($($t:ident : $list:ident $save:ident $delete:ident);* $(;)?) => {$(
    #[tauri::command]
    pub fn $list(st: State) -> Result<Vec<$t>> { st.store.list() }
    #[tauri::command]
    pub fn $save(app: AppHandle, st: State, mut item: $t) -> Result<$t> {
        if item.id.is_empty() { item.id = crate::new_id(); }
        st.store.put(&item)?;
        changed::<$t>(&app, &st);
        Ok(item)
    }
    #[tauri::command]
    pub fn $delete(app: AppHandle, st: State, id: String) -> Result<()> { st.store.delete::<$t>(&id)?; changed::<$t>(&app, &st); Ok(()) }
)*} }

crud! {
    Task: tasks_list task_save task_delete;
    Reminder: reminders_list reminder_save reminder_delete;
    Habit: habits_list habit_save habit_delete;
    Note: notes_list note_save note_delete;
    Countdown: countdowns_list countdown_save countdown_delete;
}

/// Shared 10-minute cache, so several weather widgets make one request.
#[tauri::command]
pub async fn weather_get(app: AppHandle) -> Result<WeatherNow> {
    blocking(move || {
        let st = app.state::<AppState>();
        let c = st.config.get();
        if !c.privacy.online_weather { return Err(Error::msg("Weather is off. Turn it on in Settings, Widgets and weather.")); }
        let key = format!("{:?}", c.weather);
        let mut g = st.weather.lock().unwrap_or_else(|p| p.into_inner());
        if let Some((k, w)) = &*g { if *k == key && chrono::Utc::now().timestamp_millis() - w.at < 600_000 { return Ok(w.clone()); } }
        let secret = if c.weather.provider == "openweathermap" { super::config::secret(&st, "openweathermap")? } else { None };
        let w = online::weather(&c.weather, secret)?;
        *g = Some((key, w.clone()));
        Ok(w)
    }).await
}
#[tauri::command]
pub async fn weather_places(app: AppHandle, query: String) -> Result<Vec<Place>> {
    blocking(move || {
        if !app.state::<AppState>().config.get().privacy.online_weather { return Err(Error::msg("Turn on weather first")); }
        if query.trim().chars().count() < 2 { return Ok(vec![]); }
        online::places(query.trim())
    }).await
}
