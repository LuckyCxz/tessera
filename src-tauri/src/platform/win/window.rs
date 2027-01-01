use crate::{error::{Error, Result}, platform::Rect};
use std::ffi::c_void;
use windows::{core::{w, BOOL}, Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, UI::{Shell::*, WindowsAndMessaging::*}}};

fn h(hwnd: isize) -> HWND { HWND(hwnd as *mut c_void) }

/// Keeps a window directly above the desktop: below every app, and visible
/// after Win+D because the desktop itself owns it.
pub fn pin_to_desktop(hwnd: isize) -> Result<()> {
    unsafe {
        tool_window(hwnd, false)?;
        if let Ok(progman) = FindWindowW(w!("Progman"), None) { SetWindowLongPtrW(h(hwnd), GWLP_HWNDPARENT, progman.0 as isize); }
        let _ = SetWindowSubclass(h(hwnd), Some(keep_bottom), 1, 0);
        SetWindowPos(h(hwnd), Some(HWND_BOTTOM), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)?;
    }
    Ok(())
}

unsafe extern "system" fn keep_bottom(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM, _id: usize, _data: usize) -> LRESULT {
    if msg == WM_WINDOWPOSCHANGING {
        if let Some(p) = (lp.0 as *mut WINDOWPOS).as_mut() {
            p.hwndInsertAfter = HWND_BOTTOM;
            p.flags &= !SWP_NOZORDER;
        }
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}

/// Hides a window from the taskbar and Alt+Tab.
pub fn tool_window(hwnd: isize, no_activate: bool) -> Result<()> {
    unsafe {
        let mut ex = GetWindowLongPtrW(h(hwnd), GWL_EXSTYLE) as u32;
        ex |= WS_EX_TOOLWINDOW.0;
        ex &= !WS_EX_APPWINDOW.0;
        if no_activate { ex |= WS_EX_NOACTIVATE.0; }
        SetWindowLongPtrW(h(hwnd), GWL_EXSTYLE, ex as isize);
        // Overlay windows draw their own corners.
        let corner = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(h(hwnd), DWMWA_WINDOW_CORNER_PREFERENCE, &corner as *const _ as *const c_void, 4);
    }
    Ok(())
}

/// Limits a window to the given rectangles. Everything outside neither draws
/// nor receives clicks, so the desktop underneath stays usable. `None` = whole window.
pub fn set_region(hwnd: isize, rects: Option<&[Rect]>) -> Result<()> {
    unsafe {
        let rgn = match rects {
            None => None,
            Some(rects) => {
                let all = CreateRectRgn(0, 0, 0, 0);
                for r in rects {
                    let one = CreateRectRgn(r.x, r.y, r.x + r.w, r.y + r.h);
                    CombineRgn(Some(all), Some(all), Some(one), RGN_OR);
                    let _ = DeleteObject(one.into());
                }
                Some(all)
            }
        };
        // On success Windows owns the region and frees it.
        if SetWindowRgn(h(hwnd), rgn, true) == 0 {
            if let Some(r) = rgn { let _ = DeleteObject(r.into()); }
            return Err(Error::msg("Windows refused the window shape"));
        }
    }
    Ok(())
}

/// Places a window between the wallpaper and the desktop icons.
pub fn behind_icons(hwnd: isize, screen: Rect) -> Result<()> {
    unsafe {
        let progman = FindWindowW(w!("Progman"), None)?;
        // Undocumented: asks Explorer to create the WorkerW layer used for wallpaper transitions.
        SendMessageTimeoutW(progman, 0x052C, WPARAM(0xD), LPARAM(1), SMTO_NORMAL, 1000, None);

        // Windows 11 24H2+: icons and WorkerW are both children of Progman.
        let icons = FindWindowExW(Some(progman), None, w!("SHELLDLL_DefView"), None).ok();
        let (parent, above) = if let Some(icons) = icons {
            (progman, Some(icons))
        } else {
            let mut worker = HWND::default();
            let _ = EnumWindows(Some(find_worker), LPARAM(&mut worker as *mut _ as isize));
            if worker.is_invalid() { return Err(Error::msg("Could not find the desktop layer for live wallpapers")); }
            (worker, None)
        };
        let style = GetWindowLongPtrW(h(hwnd), GWL_STYLE) as u32;
        SetWindowLongPtrW(h(hwnd), GWL_STYLE, ((style & !WS_POPUP.0) | WS_CHILD.0) as isize);
        SetParent(h(hwnd), Some(parent))?;
        let mut pt = [POINT { x: screen.x, y: screen.y }];
        MapWindowPoints(None, Some(parent), &mut pt);
        SetWindowPos(h(hwnd), above, pt[0].x, pt[0].y, screen.w, screen.h, SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED)?;
        if above.is_some() {
            // Keep the static wallpaper layer underneath ours.
            if let Ok(worker) = FindWindowExW(Some(progman), None, w!("WorkerW"), None) {
                let _ = SetWindowPos(worker, Some(HWND_BOTTOM), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        }
    }
    Ok(())
}

unsafe extern "system" fn find_worker(top: HWND, out: LPARAM) -> BOOL {
    if FindWindowExW(Some(top), None, w!("SHELLDLL_DefView"), None).is_ok() {
        if let Ok(next) = FindWindowExW(None, Some(top), w!("WorkerW"), None) {
            *(out.0 as *mut HWND) = next;
            return false.into();
        }
    }
    true.into()
}

/// Where maximised windows are, leaving out minimised ones and other virtual desktops.
pub fn maximized() -> Vec<Rect> {
    unsafe extern "system" fn each(w: HWND, out: LPARAM) -> BOOL {
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut c_void, 4);
        let mut r = RECT::default();
        if IsWindowVisible(w).as_bool() && IsZoomed(w).as_bool() && !IsIconic(w).as_bool() && cloaked == 0 && GetWindowRect(w, &mut r).is_ok() {
            (*(out.0 as *mut Vec<Rect>)).push(Rect { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });
        }
        true.into()
    }
    let mut v: Vec<Rect> = vec![];
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut v as *mut _ as isize)); }
    v
}

/// The program covering a whole monitor in the foreground, if any.
pub fn fullscreen_app() -> Option<String> {
    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_invalid() || fg == GetShellWindow() || fg == GetDesktopWindow() || !IsWindowVisible(fg).as_bool() { return None; }
        let mut class = [0u16; 64];
        let n = GetClassNameW(fg, &mut class) as usize;
        if ["Progman", "WorkerW", "XamlExplorerHostIslandWindow", "ForegroundStaging", "MultitaskingViewFrame"].contains(&String::from_utf16_lossy(&class[..n]).as_str()) { return None; }
        let mut r = RECT::default();
        GetWindowRect(fg, &mut r).ok()?;
        let mut mi = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST), &mut mi).as_bool() { return None; }
        let m = mi.rcMonitor;
        // Maximised windows have a caption; real fullscreen ones do not.
        let caption = GetWindowLongPtrW(fg, GWL_STYLE) as u32 & WS_CAPTION.0 == WS_CAPTION.0;
        if caption || r.left > m.left || r.top > m.top || r.right < m.right || r.bottom < m.bottom { return None; }
        let (path, pid) = super::shell::window_exe(fg)?;
        if pid == std::process::id() { return None; }
        Some(path)
    }
}
