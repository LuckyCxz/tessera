//! Windows implementation. Undocumented behaviour is used in exactly one
//! place (`window::behind_icons`), because Windows offers no documented way to
//! draw between the wallpaper and the desktop icons.
pub mod clipboard;
pub mod media;
pub mod messages;
pub mod secrets;
pub mod shell;
pub mod startup;
pub mod system;
pub mod taskbar;
pub mod toasts;
pub mod wallpaper;
pub mod window;

use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};

/// Balanced COM initialisation for the current thread.
pub(crate) struct Com(bool);
impl Com {
    pub fn new() -> Self { Com(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }.is_ok()) }
}
impl Drop for Com { fn drop(&mut self) { if self.0 { unsafe { CoUninitialize() } } } }

pub(crate) fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
pub(crate) fn unwide(s: &[u16]) -> String { String::from_utf16_lossy(&s[..s.iter().position(|c| *c == 0).unwrap_or(s.len())]) }
