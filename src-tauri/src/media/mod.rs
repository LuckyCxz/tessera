//! Keeps the latest media session snapshot and forwards changes to the UI.
use crate::{error::Result, events, platform, services, AppState};
use tauri::{AppHandle, Manager};

pub async fn run(app: AppHandle) -> Result<()> {
    services::thread("media", move || {
        platform::media::run(move |info| {
            let st = app.state::<AppState>();
            let was = { let mut g = st.media.lock().unwrap_or_else(|p| p.into_inner()); let w = g.available; *g = info.clone(); w };
            if was != info.available { crate::desktop::sync(&app); }
            events::emit(&app, events::MEDIA, info);
        })
    }).await
}
