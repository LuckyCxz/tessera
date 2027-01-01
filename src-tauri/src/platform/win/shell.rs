use super::{wide, Com};
use crate::{error::{Error, Result}, platform::AppEntry};
use std::{ffi::c_void, path::{Path, PathBuf}};
use windows::{core::{w, Interface, BOOL, PCWSTR, PWSTR}, Win32::{Foundation::*, Graphics::Gdi::*, System::{Com::*, Threading::*}, UI::{Shell::*, WindowsAndMessaging::*}}};

fn execute(file: &str) -> Result<()> {
    let _com = Com::new();
    let f = wide(file);
    let r = unsafe { ShellExecuteW(None, w!("open"), PCWSTR(f.as_ptr()), None, None, SW_SHOWNORMAL) };
    // ShellExecute reports success with any value above 32.
    if r.0 as isize > 32 { Ok(()) } else { Err(Error::msg(format!("Windows could not open {file} (code {})", r.0 as isize))) }
}

pub fn open(target: &str) -> Result<()> { execute(target) }
pub fn launch_app(id: &str) -> Result<()> { execute(&format!(r"shell:AppsFolder\{id}")) }

pub fn reveal(path: &Path) -> Result<()> {
    let _com = Com::new();
    let p = wide(&path.to_string_lossy());
    unsafe {
        let item = ILCreateFromPathW(PCWSTR(p.as_ptr()));
        if item.is_null() { return Err(Error::msg("That file no longer exists")); }
        let r = SHOpenFolderAndSelectItems(item, None, 0);
        ILFree(Some(item));
        Ok(r?)
    }
}

/// Start-menu and Store apps, from the shell's own Applications folder.
pub fn list_apps() -> Result<Vec<AppEntry>> {
    let _com = Com::new();
    let mut out = vec![];
    unsafe {
        let folder: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        let text = |i: &IShellItem, k| -> Option<String> {
            let p = i.GetDisplayName(k).ok()?;
            let s = p.to_string().ok();
            CoTaskMemFree(Some(p.0 as _));
            s
        };
        loop {
            let mut one = [None];
            let mut n = 0;
            if items.Next(&mut one, Some(&mut n)).is_err() || n == 0 { break; }
            let Some(i) = one[0].take() else { break };
            if let (Some(name), Some(id)) = (text(&i, SIGDN_NORMALDISPLAY), text(&i, SIGDN_PARENTRELATIVEPARSING)) { out.push(AppEntry { id, name }); }
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    Ok(out)
}

pub fn icon(target: &str, is_app: bool, size: u32) -> Result<image::RgbaImage> {
    let _com = Com::new();
    let name = wide(&if is_app { format!(r"shell:AppsFolder\{target}") } else { target.to_string() });
    unsafe {
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None)?;
        let bmp = f.GetImage(SIZE { cx: size as i32, cy: size as i32 }, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK)?;
        let r = to_image(bmp);
        let _ = DeleteObject(bmp.into());
        r
    }
}

unsafe fn to_image(bmp: HBITMAP) -> Result<image::RgbaImage> {
    let mut b = BITMAP::default();
    GetObjectW(bmp.into(), size_of::<BITMAP>() as i32, Some(&mut b as *mut _ as *mut c_void));
    let (w, h) = (b.bmWidth, b.bmHeight.abs());
    if w <= 0 || h <= 0 || w > 1024 || h > 1024 { return Err(Error::msg("No icon available")); }
    let mut px = vec![0u8; (w * h * 4) as usize];
    let mut bi = BITMAPINFO::default();
    bi.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() };
    let dc = GetDC(None);
    let n = GetDIBits(dc, bmp, 0, h as u32, Some(px.as_mut_ptr() as _), &mut bi, DIB_RGB_COLORS);
    ReleaseDC(None, dc);
    if n == 0 { return Err(Error::msg("No icon available")); }
    let opaque = px.chunks_exact(4).all(|p| p[3] == 0);
    for p in px.chunks_exact_mut(4) {
        p.swap(0, 2);
        if opaque { p[3] = 255 } else if p[3] > 0 && p[3] < 255 {
            let a = p[3] as u32; // un-premultiply
            for c in &mut p[..3] { *c = (*c as u32 * 255 / a).min(255) as u8; }
        }
    }
    image::RgbaImage::from_raw(w as u32, h as u32, px).ok_or_else(|| Error::msg("No icon available"))
}

/// Targets of the user's Windows "Recent" shortcuts, newest first.
pub fn recent() -> Result<Vec<PathBuf>> {
    let _com = Com::new();
    let dir = PathBuf::from(std::env::var("APPDATA").map_err(|_| Error::msg("No recent files folder"))?).join(r"Microsoft\Windows\Recent");
    let mut links: Vec<_> = std::fs::read_dir(dir)?.flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "lnk"))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    links.sort_by(|a, b| b.0.cmp(&a.0));
    let mut out: Vec<PathBuf> = vec![];
    for (_, l) in links.into_iter().take(150) {
        // Skip network targets: checking them could stall or contact a server.
        if let Ok(t) = resolve(&l) {
            if !t.to_string_lossy().starts_with(r"\\") && t.is_file() && !out.contains(&t) { out.push(t); }
        }
        if out.len() >= 50 { break; }
    }
    Ok(out)
}

fn resolve(lnk: &Path) -> Result<PathBuf> {
    unsafe {
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let f: IPersistFile = l.cast()?;
        let p = wide(&lnk.to_string_lossy());
        f.Load(PCWSTR(p.as_ptr()), STGM_READ)?;
        let mut buf = [0u16; 1024];
        l.GetPath(&mut buf, std::ptr::null_mut(), 0)?;
        let s = super::unwide(&buf);
        if s.is_empty() { Err(Error::msg("not a file")) } else { Ok(s.into()) }
    }
}

pub(super) fn window_exe(h: HWND) -> Option<(String, u32)> {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(h, Some(&mut pid));
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut n);
        let _ = CloseHandle(p);
        r.ok()?;
        Some((String::from_utf16_lossy(&buf[..n as usize]), pid))
    }
}

/// App id a window declares for the taskbar, when it has one.
fn window_app_id(h: HWND) -> Option<String> {
    use windows::Win32::{Storage::EnhancedStorage::PKEY_AppUserModel_ID, UI::Shell::PropertiesSystem::*};
    unsafe {
        let s: IPropertyStore = SHGetPropertyStoreForWindow(h).ok()?;
        let v = s.GetValue(&PKEY_AppUserModel_ID).ok()?;
        let t = v.to_string();
        (!t.is_empty()).then_some(t)
    }
}

fn top_windows() -> Vec<HWND> {
    unsafe extern "system" fn each(h: HWND, out: LPARAM) -> BOOL {
        use windows::Win32::Graphics::Dwm::*;
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut c_void, 4);
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        let owned = GetWindow(h, GW_OWNER).is_ok_and(|o| !o.is_invalid());
        if IsWindowVisible(h).as_bool() && cloaked == 0 && ex & WS_EX_TOOLWINDOW.0 == 0 && (!owned || ex & WS_EX_APPWINDOW.0 != 0) && GetWindowTextLengthW(h) > 0 {
            (*(out.0 as *mut Vec<HWND>)).push(h);
        }
        true.into()
    }
    let mut v: Vec<HWND> = vec![];
    unsafe { let _ = EnumWindows(Some(each), LPARAM(&mut v as *mut _ as isize)); }
    v
}

/// (program path, app id) for every window that would appear on the taskbar.
pub fn running() -> Vec<(String, String)> {
    let _com = Com::new();
    top_windows().into_iter().filter_map(|h| Some((window_exe(h)?.0.to_lowercase(), window_app_id(h).unwrap_or_default()))).collect()
}

/// Brings an app's existing window forward. `target` is a path or an app id.
pub fn focus(target: &str) -> bool {
    let _com = Com::new();
    let t = target.to_lowercase();
    for h in top_windows() {
        let hit = window_exe(h).is_some_and(|e| e.0.to_lowercase() == t) || window_app_id(h).is_some_and(|i| i.to_lowercase() == t);
        if hit { unsafe {
            if IsIconic(h).as_bool() { let _ = ShowWindow(h, SW_RESTORE); }
            return SetForegroundWindow(h).as_bool();
        } }
    }
    false
}
