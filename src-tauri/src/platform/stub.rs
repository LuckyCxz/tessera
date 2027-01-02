//! Non-Windows stand-in: reports features as unavailable, never as working.
#![allow(unused_variables)]
use super::*;
use crate::error::{Error, Result};
use std::path::{Path, PathBuf};
const NO: Error = Error::Unsupported("This Windows feature");

pub mod shell { use super::*;
    pub fn launch_app(id: &str) -> Result<()> { Err(NO) }
    pub fn open(target: &str) -> Result<()> { Err(NO) }
    pub fn reveal(path: &Path) -> Result<()> { Err(NO) }
    pub fn list_apps() -> Result<Vec<AppEntry>> { Err(NO) }
    pub fn app_details(id: &str) -> Option<AppDetails> { None }
    pub fn shortcut_details(path: &Path) -> Option<AppDetails> { None }
    pub fn icon(target: &str, is_app: bool, size: u32) -> Result<image::RgbaImage> { Err(NO) }
    pub fn recent() -> Result<Vec<PathBuf>> { Err(NO) }
    pub fn windows() -> Vec<AppWindow> { vec![] }
    pub fn activate(handles: &[isize]) -> bool { false }
    pub fn close(handle: isize) -> Result<()> { Err(NO) }
    pub fn press(k: ShellKey) -> Result<()> { Err(NO) }
}
pub mod wallpaper { use super::*;
    pub fn set_static(monitor: &str, path: &Path, fit: &str) -> Result<()> { Err(NO) }
    pub fn current() -> Result<Vec<(String, String)>> { Err(NO) }
}
pub mod window { use super::*;
    pub fn pin_to_desktop(hwnd: isize) -> Result<()> { Ok(()) }
    pub fn tool_window(hwnd: isize, no_activate: bool) -> Result<()> { Ok(()) }
    pub fn set_region(hwnd: isize, rects: Option<&[Rect]>) -> Result<()> { Ok(()) }
    pub fn behind_icons(hwnd: isize, screen: Rect) -> Result<()> { Err(NO) }
    pub fn fullscreen_app() -> Option<String> { None }
    pub fn maximized() -> Vec<Rect> { vec![] }
}
pub mod system { use super::*;
    pub fn volume() -> Result<Volume> { Err(NO) }
    pub fn set_volume(level: f64) -> Result<Volume> { Err(NO) }
    pub fn set_muted(muted: bool) -> Result<Volume> { Err(NO) }
    pub fn brightness() -> Result<Vec<Brightness>> { Ok(vec![]) }
    pub fn set_brightness(kind: &str, index: u32, level: f64) -> Result<f64> { Err(NO) }
    pub fn radios() -> Result<Vec<Radio>> { Ok(vec![]) }
    pub fn set_radio(kind: &str, on: bool) -> Result<Vec<Radio>> { Err(NO) }
    pub fn power(a: PowerAction) -> Result<()> { Err(NO) }
    pub fn battery() -> Option<Battery> { None }
    pub fn gpus() -> Vec<Gpu> { vec![] }
    pub fn connection() -> Option<Connection> { None }
}
pub mod secrets { use super::*;
    pub fn protect(data: &[u8]) -> Result<Vec<u8>> { Err(NO) }
    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>> { Err(NO) }
}
pub mod clipboard { use super::*;
    pub fn read_text() -> Result<Option<String>> { Ok(None) }
    pub fn write_text(s: &str) -> Result<()> { Err(NO) }
}
pub mod messages { use super::*;
    pub fn run(cb: impl Fn(OsEvent) + Send + 'static) -> Result<()> { loop { std::thread::park(); } }
}
pub mod media { use super::*;
    pub fn run(cb: impl Fn(MediaInfo) + Send + 'static) -> Result<()> { cb(MediaInfo::default()); loop { std::thread::park(); } }
    pub fn control(a: MediaAction) -> Result<()> { Err(NO) }
}
pub mod toasts { use super::*;
    pub fn request_access() -> Result<bool> { Err(NO) }
    pub fn list() -> Result<Vec<Toast>> { Err(NO) }
    pub fn raw(app_id: &str) -> Result<Vec<String>> { Err(NO) }
    pub fn open_chat(app_id: &str, path: &str) -> Result<()> { Err(NO) }
}
pub mod taskbar { use super::*;
    pub fn state() -> u32 { 0 }
    pub fn hide() -> bool { false }
    pub fn show() {}
    pub fn restore(state: u32) {}
    pub fn guard(state: u32) -> Result<()> { Err(NO) }
    pub fn run_guard(pid: u32, state: u32) {}
}
pub mod startup { use super::*;
    pub fn set(on: bool, minimized: bool) -> Result<()> { Err(NO) }
    pub fn enabled() -> bool { false }
    pub fn run_installer(exe: &Path, into: &Path) -> Result<()> { Err(NO) }
    pub fn register_identity(id: &str, icon: &Path) -> Result<()> { Ok(()) }
}
