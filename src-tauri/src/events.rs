//! Backend → frontend event names. Keep in step with `src/types/events.ts`.
use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const SETTINGS: &str = "settings";
pub const WIDGETS: &str = "widgets";
pub const THEME: &str = "theme";
pub const DOCK: &str = "dock";
/// true while a window overlaps the resting dock
pub const DOCK_COVERED: &str = "dock-covered";
pub const UPDATE: &str = "update";
pub const WALLPAPER: &str = "wallpaper";
/// ids of the monitors whose wallpaper is behind a maximised window
pub const WALLPAPER_HIDDEN: &str = "wallpaper-hidden";
pub const MONITORS: &str = "monitors";
pub const MEDIA: &str = "media";
pub const NOTICE: &str = "notice";
pub const CLIPBOARD: &str = "clipboard";
pub const INDEX: &str = "index";
pub const MODULES: &str = "modules";
pub const GAMING: &str = "gaming";
pub const PLAYBACK: &str = "playback";
/// Payload is the collection that changed.
pub const DOCS_CHANGED: &str = "docs";
pub const PALETTE_SHOWN: &str = "palette-shown";
pub const NAVIGATE: &str = "navigate";

pub fn emit<T: Serialize + Clone>(app: &AppHandle, event: &str, payload: T) {
    if let Err(e) = app.emit(event, payload) { log::warn!("emit {event}: {e}"); }
}
