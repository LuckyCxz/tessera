//! Gaming mode and the shared "should wallpapers move?" decision.
//!
//! Nothing here closes programs or touches Windows settings. It only hides and
//! pauses Tessera's own windows, so leaving a game restores everything exactly.
use crate::{configuration::Settings, error::Result, events, platform, AppState};
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use ts_rs::TS;

#[derive(Clone, Debug, Default, PartialEq, Serialize, TS)] #[ts(export)]
pub struct GamingState { /** a fullscreen program is in front */ pub active: bool, pub app: Option<String>, /** switched on by hand */ pub forced: bool }

#[derive(Clone, Debug, Default, PartialEq, Serialize, TS)] #[ts(export)]
pub struct Playback { pub paused: bool, /** game | fullscreen | battery | user */ pub reason: Option<String> }

pub fn active(st: &AppState) -> bool {
    let g = st.gaming.lock().unwrap_or_else(|p| p.into_inner());
    st.config.get().gaming.enabled && st.config.get().modules.gaming && (g.active || g.forced)
}

pub fn decide(c: &Settings, g: &GamingState, on_battery: bool, user_paused: bool) -> Playback {
    let p = |r: &str| Playback { paused: true, reason: Some(r.into()) };
    if user_paused { return p("user"); }
    if c.modules.gaming && c.gaming.enabled && c.gaming.pause_wallpaper && (g.active || g.forced) { return p("game"); }
    if c.performance.pause_on_fullscreen && g.active { return p("fullscreen"); }
    if c.performance.pause_on_battery && on_battery { return p("battery"); }
    Playback::default()
}

pub fn ignored(list: &[String], path: &str) -> bool {
    let exe = path.rsplit(['\\', '/']).next().unwrap_or(path).to_lowercase();
    list.iter().any(|i| i.trim().to_lowercase() == exe)
}

/// Recomputes everything that depends on gaming state and tells the UI.
pub fn refresh(app: &AppHandle) {
    let st = app.state::<AppState>();
    let battery = platform::system::battery().is_some_and(|b| !b.plugged_in);
    let g = st.gaming.lock().unwrap_or_else(|p| p.into_inner()).clone();
    let next = decide(&st.config.get(), &g, battery, *st.user_paused.lock().unwrap_or_else(|p| p.into_inner()));
    let changed = { let mut p = st.playback.lock().unwrap_or_else(|p| p.into_inner()); let c = *p != next; *p = next.clone(); c };
    if changed { events::emit(app, events::PLAYBACK, next); }
}

pub async fn run(app: AppHandle) -> Result<()> {
    let mut candidate: Option<String> = None;
    loop {
        let st = app.state::<AppState>();
        let c = st.config.get();
        let now = platform::window::fullscreen_app().filter(|p| !ignored(&c.gaming.ignore, p));
        let current = st.gaming.lock().unwrap_or_else(|p| p.into_inner()).app.clone();
        // Two matching checks in a row, so a passing splash screen changes nothing.
        if now != current && now == candidate {
            let g = { let mut g = st.gaming.lock().unwrap_or_else(|p| p.into_inner()); g.active = now.is_some(); g.app = now.clone(); g.clone() };
            events::emit(&app, events::GAMING, g);
            crate::desktop::sync(&app);
        }
        candidate = now;
        refresh(&app);
        crate::wallpaper::check_hidden(&app);
        // Three cheap window queries; no process scanning.
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn playback_policy() {
        let mut c = Settings::default();
        let idle = GamingState::default();
        let game = GamingState { active: true, app: Some("x".into()), forced: false };
        assert!(!decide(&c, &idle, false, false).paused);
        assert_eq!(decide(&c, &game, false, false).reason.as_deref(), Some("game"));
        c.gaming.pause_wallpaper = false;
        assert_eq!(decide(&c, &game, false, false).reason.as_deref(), Some("fullscreen"));
        c.performance.pause_on_fullscreen = false;
        assert!(!decide(&c, &game, false, false).paused);
        assert_eq!(decide(&c, &idle, true, false).reason.as_deref(), Some("battery"));
        assert!(ignored(&["VLC.exe".into()], r"C:\Apps\vlc.exe"));
    }
}
