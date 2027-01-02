//! User settings: typed, defaulted, clamped and persisted as one document.
use crate::{error::Result, storage::Storage};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::RwLock;
use ts_rs::TS;

macro_rules! settings {
    ($($(#[$m:meta])* $name:ident { $($f:ident : $t:ty = $d:expr),* $(,)? })*) => {$(
        $(#[$m])*
        #[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
        #[serde(default)] #[ts(export)]
        pub struct $name { $(pub $f: $t),* }
        impl Default for $name { fn default() -> Self { Self { $($f: $d),* } } }
    )*};
}

settings! {
    Settings {
        onboarded: bool = false,
        terms_accepted: u32 = 0,
        updates: Updates = Default::default(),
        active_theme: String = "midnight".into(),
        general: General = Default::default(),
        appearance: Appearance = Default::default(),
        modules: Modules = Default::default(),
        widgets: WidgetSettings = Default::default(),
        wallpaper: WallpaperSettings = Default::default(),
        dock: DockSettings = Default::default(),
        taskbar: Taskbar = Default::default(),
        media: MediaSettings = Default::default(),
        overlay: OverlaySettings = Default::default(),
        audio: AudioSettings = Default::default(),
        performance: Performance = Default::default(),
        startup: Startup = Default::default(),
        privacy: Privacy = Default::default(),
        files: FileSettings = Default::default(),
        gaming: Gaming = Default::default(),
        weather: Weather = Default::default(),
    }
    General { launcher_hotkey: String = "Ctrl+Shift+Space".into(), close_to_tray: bool = true, clock_24h: bool = true, week_starts_monday: bool = true }
    Updates { auto_check: bool = true, skipped: String = String::new() }
    Appearance { mode: String = "dark".into(), reduce_motion: bool = false, scale: f64 = 1.0 }
    Modules {
        widgets: bool = true, wallpaper: bool = true, dock: bool = false, media: bool = false,
        overlay: bool = false, clipboard: bool = false, files: bool = false, gaming: bool = true,
    }
    WidgetSettings { locked: bool = false, snap: bool = true, grid: f64 = 8.0, snap_distance: f64 = 10.0 }
    WallpaperSettings { shuffle: bool = false, fit: String = "cover".into(), muted: bool = true }
    DockSettings {
        position: String = "bottom".into(), monitor: String = String::new(), icon_size: f64 = 44.0, gap: f64 = 10.0,
        magnification: f64 = 1.5, auto_hide: bool = false, opacity: f64 = 0.72, blur: bool = true, radius: f64 = 20.0,
        background: String = String::new(), show_running: bool = true, show_windows: bool = true, layer: String = "top".into(), margin: f64 = 10.0,
    }
    Taskbar { hide: bool = false, start: bool = true, clock: bool = true, status: bool = true }
    MediaSettings {
        mode: String = "compact".into(), x: f64 = -1.0, y: f64 = -1.0, opacity: f64 = 0.86, show_lyrics: bool = true,
        tint_from_artwork: bool = true, hide_when_idle: bool = true,
    }
    OverlaySettings {
        shape: String = "notch".into(), size: f64 = 1.0, radius: f64 = 22.0, background: String = String::new(),
        tab_music: bool = true, tab_notices: bool = true, tab_reminders: bool = true, tab_clipboard: bool = true, tab_controls: bool = true,
        quiet: bool = false,
        position: String = "center".into(), margin: f64 = 8.0, duration: f64 = 5.0, opacity: f64 = 0.94,
        show_clock: bool = true, show_media: bool = true, show_network: bool = true, show_battery: bool = true,
        show_system: bool = false, message: String = String::new(),
        windows_notifications: bool = false, hide_content: bool = false,
        calls: bool = true, messages: bool = true, email: bool = true, other: bool = true, reminders: bool = true,
    }
    AudioSettings { step: f64 = 2.0, scroll_on_media: bool = true }
    Performance {
        wallpaper_fps: u32 = 30, pause_on_fullscreen: bool = true, pause_on_battery: bool = true,
        sample_seconds: f64 = 2.0,
    }
    Startup { launch_at_login: bool = false, start_minimized: bool = true }
    Privacy { clipboard_limit: u32 = 200, recent_files: bool = false, online_weather: bool = false, online_lyrics: bool = false }
    FileSettings { locations: Vec<String> = vec![], exclude: Vec<String> = vec!["node_modules".into(), ".git".into(), "$RECYCLE.BIN".into()] }
    Gaming { enabled: bool = true, hide_widgets: bool = true, hide_dock: bool = true, hide_overlay: bool = true, pause_wallpaper: bool = true, ignore: Vec<String> = vec![], show_monitor: bool = false }
    Weather { provider: String = "open-meteo".into(), place: String = String::new(), lat: f64 = 0.0, lon: f64 = 0.0, units: String = "metric".into() }
}

impl Settings {
    /// Values arrive from the UI, backups and imported themes, so every one
    /// that reaches a window or a timer is forced into a workable range.
    pub fn sanitize(&mut self) {
        fn c(v: &mut f64, lo: f64, hi: f64) { *v = if v.is_finite() { v.clamp(lo, hi) } else { lo } }
        fn one_of(v: &mut String, opts: &[&str]) { if !opts.contains(&v.as_str()) { *v = opts[0].into() } }
        one_of(&mut self.appearance.mode, &["dark", "light", "system"]);
        c(&mut self.appearance.scale, 0.8, 1.4);
        c(&mut self.widgets.grid, 1.0, 64.0);
        c(&mut self.widgets.snap_distance, 0.0, 40.0);
        one_of(&mut self.wallpaper.fit, &["cover", "contain", "stretch"]);
        one_of(&mut self.dock.position, &["bottom", "top", "left", "right"]);
        // Up to 0.3.0 the default was "dodge", which hid the dock even with hiding
        // switched off. It is no longer a value, so those docks now stay on screen.
        one_of(&mut self.dock.layer, &["top", "slide", "desktop"]);
        c(&mut self.dock.icon_size, 24.0, 96.0);
        c(&mut self.dock.gap, 0.0, 32.0);
        c(&mut self.dock.magnification, 1.0, 2.2);
        c(&mut self.dock.opacity, 0.0, 1.0);
        c(&mut self.dock.radius, 0.0, 48.0);
        c(&mut self.dock.margin, 0.0, 64.0);
        one_of(&mut self.media.mode, &["compact", "expanded"]);
        c(&mut self.media.opacity, 0.2, 1.0);
        one_of(&mut self.overlay.position, &["center", "left", "right"]);
        one_of(&mut self.overlay.shape, &["notch", "pill"]);
        c(&mut self.overlay.size, 0.8, 1.4);
        c(&mut self.overlay.radius, 0.0, 32.0);
        let hex = |s: &str| s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit());
        if !hex(&self.overlay.background) { self.overlay.background.clear(); }
        c(&mut self.overlay.margin, 0.0, 80.0);
        c(&mut self.overlay.duration, 1.0, 60.0);
        c(&mut self.overlay.opacity, 0.2, 1.0);
        c(&mut self.audio.step, 1.0, 20.0);
        self.performance.wallpaper_fps = self.performance.wallpaper_fps.clamp(5, 144);
        c(&mut self.performance.sample_seconds, 1.0, 60.0);
        self.privacy.clipboard_limit = self.privacy.clipboard_limit.clamp(10, 2000);
        one_of(&mut self.weather.provider, &["open-meteo", "openweathermap"]);
        one_of(&mut self.weather.units, &["metric", "imperial"]);
        c(&mut self.weather.lat, -90.0, 90.0);
        c(&mut self.weather.lon, -180.0, 180.0);
    }
}

/// RFC 7396-style merge: objects merge, everything else replaces.
pub fn merge(base: &mut Value, patch: Value) {
    match (base, patch) {
        (Value::Object(b), Value::Object(p)) => for (k, v) in p { merge(b.entry(k).or_insert(Value::Null), v) },
        (b, p) => *b = p,
    }
}

pub struct Config(RwLock<Settings>);

impl Config {
    /// Unreadable settings fall back to defaults rather than blocking startup.
    pub fn load(store: &Storage) -> Self {
        let mut s = store.get::<Settings>("settings").unwrap_or_else(|e| { log::error!("settings unreadable: {e}"); None }).unwrap_or_default();
        s.sanitize();
        Self(RwLock::new(s))
    }
    pub fn get(&self) -> Settings { self.0.read().unwrap_or_else(|p| p.into_inner()).clone() }

    /// Returns (before, after).
    pub fn patch(&self, store: &Storage, patch: Value) -> Result<(Settings, Settings)> {
        let mut g = self.0.write().unwrap_or_else(|p| p.into_inner());
        let old = g.clone();
        let mut v = serde_json::to_value(&old)?;
        merge(&mut v, patch);
        let mut new: Settings = serde_json::from_value(v)?;
        new.sanitize();
        store.set("settings", &new)?;
        *g = new.clone();
        Ok((old, new))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn patch_merges_persists_and_clamps() {
        let s = Storage::memory();
        let c = Config::load(&s);
        let (_, n) = c.patch(&s, json!({"dock": {"icon_size": 9999.0, "position": "sideways"}, "modules": {"dock": true}})).unwrap();
        assert_eq!(n.dock.icon_size, 96.0);
        assert_eq!(n.dock.position, "bottom");
        assert!(n.modules.dock && n.modules.widgets);
        assert_eq!(Config::load(&s).get(), n, "survives a restart");
    }

    #[test]
    fn bad_patch_changes_nothing() {
        let s = Storage::memory();
        let c = Config::load(&s);
        let before = c.get();
        assert!(c.patch(&s, json!({"dock": "nope"})).is_err());
        assert_eq!(c.get(), before);
    }

    #[test]
    fn private_features_are_off_by_default() {
        let s = Settings::default();
        assert!(!s.modules.clipboard && !s.modules.files && !s.privacy.online_weather && !s.privacy.online_lyrics
            && !s.privacy.recent_files && !s.overlay.windows_notifications);
    }

    #[test]
    fn docks_from_older_versions_stop_hiding() {
        let s = Storage::memory();
        s.set("settings", &json!({"dock": {"layer": "dodge", "auto_hide": false}})).unwrap();
        assert_eq!(Config::load(&s).get().dock.layer, "top");
    }

    #[test]
    fn the_notch_only_takes_workable_looks() {
        let mut s: Settings = serde_json::from_value(json!({"overlay": {"shape": "star", "size": 9.0, "radius": -4.0, "background": "url(x)"}})).unwrap();
        s.sanitize();
        assert_eq!((s.overlay.shape.as_str(), s.overlay.size, s.overlay.radius, s.overlay.background.as_str()), ("notch", 1.4, 0.0, ""));
        s.overlay.background = "#0a0B0c".into();
        s.sanitize();
        assert_eq!(s.overlay.background, "#0a0B0c");
    }

    #[test]
    fn old_settings_gain_new_defaults() {
        let s: Settings = serde_json::from_value(json!({"general": {"clock_24h": false}})).unwrap();
        assert!(!s.general.clock_24h && s.general.close_to_tray);
    }
}
