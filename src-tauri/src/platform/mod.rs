//! Every call into Windows lives behind this module. `win/` holds the real
//! implementation; `stub.rs` mirrors the same signatures for other systems so
//! the rest of the app can be built, run and tested anywhere. Stubs report
//! "not available" rather than inventing values.
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[cfg(windows)] mod win;
#[cfg(windows)] pub use win::*;
#[cfg(not(windows))] mod stub;
#[cfg(not(windows))] pub use stub::*;

/// Physical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect { pub x: i32, pub y: i32, pub w: i32, pub h: i32 }

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum OsEvent { Clipboard, Display, Suspend, Resume, ExplorerRestarted }

#[derive(Clone, Debug, Serialize, Deserialize, TS)] #[ts(export)]
pub struct AppEntry { pub id: String, pub name: String }

/// What Windows knows about an installed app or shortcut. `program` is the .exe it starts, when it has one.
#[derive(Clone, Debug, Default)]
pub struct AppDetails { pub name: String, pub program: Option<String> }

#[derive(Clone, Debug, Default, PartialEq, Serialize, TS)] #[ts(export)]
pub struct MediaInfo {
    /** false = no app is offering a media session */ pub available: bool,
    pub app: String, pub title: String, pub artist: String, pub album: String,
    /** data: URL */ pub artwork: Option<String>,
    pub playing: bool, #[ts(type = "number")] pub position_ms: i64, #[ts(type = "number")] pub duration_ms: i64,
    /** When position_ms was true (Unix ms) */ #[ts(type = "number")] pub at: i64,
    pub can_next: bool, pub can_previous: bool, pub can_seek: bool, pub can_toggle: bool,
}

#[derive(Clone, Copy, Debug, Deserialize, TS)] #[serde(rename_all = "snake_case", tag = "type", content = "ms")] #[ts(export)]
pub enum MediaAction { Toggle, Next, Previous, Seek(#[ts(type = "number")] i64) }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Volume { pub level: f64, pub muted: bool, pub device: String }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Brightness { /** internal | external */ pub kind: String, pub name: String, pub index: u32, pub level: f64 }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Radio { /** wifi | bluetooth */ pub kind: String, pub name: String, /** on | off | disabled */ pub state: String }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Battery { pub percent: u8, pub charging: bool, pub plugged_in: bool, /** seconds, when Windows can estimate it */ pub remaining: Option<u32> }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Gpu { pub name: String, /** bytes */ #[ts(type = "number")] pub memory: u64 }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Connection { pub online: bool, pub name: String, /** wifi | ethernet | mobile | other */ pub kind: String, /** 0–5 bars, Wi-Fi only */ pub bars: Option<u8> }

#[derive(Clone, Copy, Debug, Deserialize, TS)] #[serde(rename_all = "snake_case")] #[ts(export)]
pub enum PowerAction { Lock, Sleep, Restart, ShutDown, SignOut }

/// A window that would appear on the taskbar.
#[derive(Clone, Debug)]
pub struct AppWindow { pub handle: isize, pub title: String, pub exe: String, pub app_id: String, pub active: bool, pub rect: Rect, pub minimized: bool }

#[derive(Clone, Copy, Debug, PartialEq, Deserialize, TS)] #[serde(rename_all = "snake_case")] #[ts(export)]
pub enum ShellKey { Start, QuickSettings, Notifications, Tray }

#[derive(Clone, Debug)]
pub struct Toast { pub id: u32, pub app: String, pub app_id: String, pub title: String, pub body: String }
