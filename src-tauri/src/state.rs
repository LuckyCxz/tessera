use crate::{configuration::Config, desktop::MonitorInfo, dock::Dock, error::Result, files::IndexStatus, gaming::{GamingState, Playback}, platform::MediaInfo, services::{online::{LyricLine, WeatherNow}, Supervisor}, storage::Storage, system::Sampler, wallpaper::Wallpapers, widgets::Widgets};
use std::{collections::HashMap, path::{Path, PathBuf}, sync::{atomic::AtomicBool, Mutex}};
use tokio::sync::Notify;

pub struct Dirs(pub PathBuf);
impl Dirs {
    pub fn library(&self) -> PathBuf { self.0.join("library") }
    pub fn creative(&self) -> PathBuf { self.0.join("library").join("creative") }
    pub fn icons(&self) -> PathBuf { self.0.join("icons") }
}

pub struct AppState {
    pub dirs: Dirs,
    pub store: Storage,
    pub config: Config,
    pub widgets: Widgets,
    pub dock: Dock,
    pub wallpapers: Wallpapers,
    pub sampler: Sampler,
    pub supervisor: Supervisor,
    pub monitors: Mutex<Vec<MonitorInfo>>,
    pub media: Mutex<MediaInfo>,
    pub gaming: Mutex<GamingState>,
    pub playback: Mutex<Playback>,
    pub user_paused: Mutex<bool>,
    pub update: Mutex<crate::updates::UpdateState>,
    pub update_check: Notify,
    pub index: Mutex<IndexStatus>,
    pub index_stop: AtomicBool,
    pub weather: Mutex<Option<(String, WeatherNow)>>,
    pub lyrics: Mutex<Option<(String, Vec<LyricLine>)>>,
    pub placed: Mutex<HashMap<String, (i32, i32, i32, i32)>>,
    /// Resting dock in physical screen pixels, reported by its page
    pub dock_bar: Mutex<Option<crate::platform::Rect>>,
    pub dock_covered: AtomicBool,
    pub dock_low: AtomicBool,
    pub taskbar_peek: Mutex<Option<std::time::Instant>>,
    pub window_errors: Mutex<HashMap<String, String>>,
    /// Monitors whose wallpaper is behind a maximised window
    pub wallpaper_hidden: Mutex<Vec<String>>,
    /// Why the search shortcut does not work, when it does not
    pub hotkey_error: Mutex<Option<String>>,
    /// Latest notices for the notch, newest first. Kept in memory only.
    pub notices: Mutex<crate::notifications::Recent>,
    pub desktop_dirty: Notify,
    pub wallpaper_changed: Notify,
    pub reminders_changed: Notify,
    pub reindex: Notify,
}

impl AppState {
    pub fn open(dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(dir)?;
        Ok(Self::build(dir, Storage::open(&dir.join("tessera.db"))?))
    }
    #[cfg(test)]
    pub fn for_tests(dir: &Path) -> Self { Self::build(dir, Storage::memory()) }

    fn build(dir: &Path, store: Storage) -> Self {
        Self {
            dirs: Dirs(dir.into()), config: Config::load(&store), widgets: Widgets::load(&store), dock: Dock::load(&store), wallpapers: Wallpapers::load(&store),
            store, sampler: Default::default(), supervisor: Default::default(), monitors: Default::default(), media: Default::default(), gaming: Default::default(),
            playback: Default::default(), user_paused: Default::default(), update: Default::default(), update_check: Notify::new(), index: Default::default(), index_stop: Default::default(), weather: Default::default(),
            lyrics: Default::default(), placed: Default::default(), window_errors: Default::default(), dock_bar: Default::default(), dock_covered: Default::default(), dock_low: Default::default(), taskbar_peek: Default::default(), hotkey_error: Default::default(), wallpaper_hidden: Default::default(), notices: Default::default(), desktop_dirty: Notify::new(), wallpaper_changed: Notify::new(),
            reminders_changed: Notify::new(), reindex: Notify::new(),
        }
    }
    pub fn monitors(&self) -> Vec<MonitorInfo> { self.monitors.lock().unwrap_or_else(|p| p.into_inner()).clone() }
}
