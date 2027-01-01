use super::{wide, unwide, Com};
use crate::error::Result;
use std::path::Path;
use windows::{core::{BOOL, PCWSTR}, Win32::{Foundation::*, Graphics::Gdi::*, System::Com::*, UI::Shell::*}};

fn api() -> Result<IDesktopWallpaper> { Ok(unsafe { CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)? }) }

/// Pairs display names (\\.\DISPLAY1) with the device paths this API expects.
fn devices(w: &IDesktopWallpaper) -> Result<Vec<(String, Vec<u16>)>> {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
        let mut i = MONITORINFOEXW::default();
        i.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(m, &mut i as *mut _ as *mut MONITORINFO).as_bool() {
            (*(out.0 as *mut Vec<(String, RECT)>)).push((unwide(&i.szDevice), i.monitorInfo.rcMonitor));
        }
        true.into()
    }
    let mut screens: Vec<(String, RECT)> = vec![];
    let mut out = vec![];
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut screens as *mut _ as isize));
        for i in 0..w.GetMonitorDevicePathCount()? {
            let p = w.GetMonitorDevicePathAt(i)?;
            let path = p.to_string().unwrap_or_default();
            CoTaskMemFree(Some(p.0 as _));
            let path = wide(&path);
            let Ok(r) = w.GetMonitorRECT(PCWSTR(path.as_ptr())) else { continue };
            if let Some(s) = screens.iter().find(|s| s.1 == r) { out.push((s.0.clone(), path)); }
        }
    }
    Ok(out)
}

pub fn set_static(monitor: &str, path: &Path, fit: &str) -> Result<()> {
    let _com = Com::new();
    let w = api()?;
    let file = wide(&path.to_string_lossy());
    unsafe {
        w.SetPosition(match fit { "contain" => DWPOS_FIT, "stretch" => DWPOS_STRETCH, _ => DWPOS_FILL })?;
        match devices(&w)?.into_iter().find(|d| d.0 == monitor) {
            Some((_, dev)) => w.SetWallpaper(PCWSTR(dev.as_ptr()), PCWSTR(file.as_ptr()))?,
            None => w.SetWallpaper(PCWSTR::null(), PCWSTR(file.as_ptr()))?,
        }
    }
    Ok(())
}

pub fn current() -> Result<Vec<(String, String)>> {
    let _com = Com::new();
    let w = api()?;
    let mut out = vec![];
    for (name, dev) in devices(&w)? {
        unsafe {
            if let Ok(p) = w.GetWallpaper(PCWSTR(dev.as_ptr())) {
                let s = p.to_string().unwrap_or_default();
                CoTaskMemFree(Some(p.0 as _));
                out.push((name, s));
            }
        }
    }
    Ok(out)
}
