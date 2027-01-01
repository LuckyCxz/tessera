//! Hides and restores the Windows taskbar. Auto-hide is switched on first so
//! maximised windows can use the freed space; the original state is put back.
use crate::error::Result;
use std::os::windows::process::CommandExt;
use windows::{core::{w, PCWSTR}, Win32::{Foundation::*, System::Threading::*, UI::{Shell::*, WindowsAndMessaging::*}}};

static GUARD: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);

fn bars() -> Vec<HWND> {
    let mut v = vec![];
    for class in [w!("Shell_TrayWnd"), w!("Shell_SecondaryTrayWnd")] {
        let mut last = None;
        while let Ok(h) = unsafe { FindWindowExW(None, last, class, PCWSTR::null()) } { v.push(h); last = Some(h); }
    }
    v
}
fn data() -> APPBARDATA { APPBARDATA { cbSize: size_of::<APPBARDATA>() as u32, hWnd: bars().first().copied().unwrap_or_default(), ..Default::default() } }

pub fn state() -> u32 { unsafe { SHAppBarMessage(ABM_GETSTATE, &mut data()) as u32 } }
fn set_state(s: u32) {
    let mut d = data();
    d.lParam = LPARAM(s as isize);
    unsafe { SHAppBarMessage(ABM_SETSTATE, &mut d); }
}

/// Returns true when something had to change; Explorer shows the bar again at times.
pub fn hide() -> bool {
    let mut changed = false;
    if state() & ABS_AUTOHIDE == 0 { set_state(ABS_AUTOHIDE); changed = true; }
    for h in bars() { unsafe { if IsWindowVisible(h).as_bool() { let _ = ShowWindow(h, SW_HIDE); changed = true; } } }
    changed
}
pub fn show() { for h in bars() { unsafe { let _ = ShowWindow(h, SW_SHOWNA); } } }
pub fn restore(s: u32) {
    set_state(s);
    show();
    // The helper has nothing left to protect; left alone it would undo later changes.
    if let Some(mut c) = GUARD.lock().unwrap_or_else(|p| p.into_inner()).take() { let _ = c.kill(); let _ = c.wait(); }
}

/// Starts a second copy of this program that does nothing but wait. If
/// Tessera ends for any reason, even a crash, it brings the taskbar back.
pub fn guard(state: u32) -> Result<()> {
    let mut g = GUARD.lock().unwrap_or_else(|p| p.into_inner());
    if g.as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None))) { return Ok(()); }
    let c = std::process::Command::new(std::env::current_exe()?)
        .args(["--taskbar-guard", &std::process::id().to_string(), &state.to_string()]).creation_flags(CREATE_NO_WINDOW.0).spawn()?;
    *g = Some(c);
    Ok(())
}
pub fn run_guard(pid: u32, state: u32) {
    unsafe {
        if let Ok(p) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) { WaitForSingleObject(p, INFINITE); let _ = CloseHandle(p); }
    }
    // An update or restart may already have a new copy in charge of the taskbar.
    std::thread::sleep(std::time::Duration::from_millis(300));
    restore(state);
}
