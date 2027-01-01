use super::{wide, Com};
use crate::{error::{Error, Result}, platform::{AppDetails, AppEntry, AppWindow, Rect, ShellKey}};
use std::{ffi::c_void, path::{Path, PathBuf}};
use windows::{core::{w, Interface, BOOL, PCWSTR, PWSTR}, Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, System::{Com::*, Threading::*}, UI::{Shell::*, WindowsAndMessaging::*}}};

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

/// Name and program of one entry in the Applications folder, or None when there is no such entry.
pub fn app_details(id: &str) -> Option<AppDetails> {
    use windows::Win32::Storage::EnhancedStorage::PKEY_Link_TargetParsingPath;
    let _com = Com::new();
    let path = wide(&format!(r"shell:AppsFolder\{id}"));
    unsafe {
        let take = |p: PWSTR| { let s = p.to_string().ok(); CoTaskMemFree(Some(p.0 as _)); s };
        let i: IShellItem2 = SHCreateItemFromParsingName(PCWSTR(path.as_ptr()), None).ok()?;
        let name = take(i.GetDisplayName(SIGDN_NORMALDISPLAY).ok()?)?;
        // File Explorer's entry points at a shell folder instead of its program.
        let program = if id.eq_ignore_ascii_case("Microsoft.Windows.Explorer") { std::env::var("windir").ok().map(|d| format!(r"{d}\explorer.exe")) }
            else { i.GetString(&PKEY_Link_TargetParsingPath).ok().and_then(take) };
        Some(AppDetails { name, program })
    }
}

/// The same for a .lnk file that was dropped on the dock.
pub fn shortcut_details(path: &Path) -> Option<AppDetails> {
    let _com = Com::new();
    let program = resolve(path).ok()?.to_string_lossy().into_owned();
    Some(AppDetails { name: path.file_stem()?.to_string_lossy().into_owned(), program: Some(program) })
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

/// App id of a packaged (Store or MSIX) program. Windows gives its windows this
/// id on the taskbar even though the windows themselves do not declare one.
fn package_app_id(pid: u32) -> Option<String> {
    use windows::Win32::Storage::Packaging::Appx::GetApplicationUserModelId;
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 512];
        let mut n = buf.len() as u32;
        let r = GetApplicationUserModelId(p, &mut n, Some(PWSTR(buf.as_mut_ptr())));
        let _ = CloseHandle(p);
        (r.0 == 0).then(|| super::unwide(&buf)).filter(|s| !s.is_empty())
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

/// Every window that would appear on the taskbar, front to back.
pub fn windows() -> Vec<AppWindow> {
    let _com = Com::new();
    let fg = unsafe { GetForegroundWindow() };
    let desktop = unsafe { GetShellWindow() };
    top_windows().into_iter().filter(|h| *h != desktop).filter_map(|h| {
        let (exe, pid) = window_exe(h)?;
        if exe.to_lowercase().ends_with(r"\textinputhost.exe") { return None; }
        let mut r = RECT::default();
        let mut t = [0u16; 256];
        unsafe {
            // The DWM frame excludes the invisible resize border.
            if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as *mut c_void, size_of::<RECT>() as u32).is_err() { let _ = GetWindowRect(h, &mut r); }
            let n = GetWindowTextW(h, &mut t) as usize;
            Some(AppWindow {
                handle: h.0 as isize, title: String::from_utf16_lossy(&t[..n]), exe, app_id: window_app_id(h).or_else(|| package_app_id(pid)).unwrap_or_default(), active: h == fg,
                rect: Rect { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top }, minimized: IsIconic(h).as_bool(),
            })
        }
    }).collect()
}

/// Taskbar behaviour for one app's windows: bring forward, step to the next
/// when it is already in front, or minimise when it has only one.
pub fn activate(handles: &[isize]) -> bool {
    let list: Vec<HWND> = handles.iter().map(|h| HWND(*h as *mut c_void)).filter(|h| unsafe { IsWindow(Some(*h)).as_bool() }).collect();
    let Some(first) = list.first().copied() else { return false };
    unsafe {
        let fg = GetForegroundWindow();
        let target = if list.contains(&fg) {
            if list.len() == 1 { let _ = ShowWindow(fg, SW_MINIMIZE); return true; }
            // The list is front to back, so the last one was used longest ago.
            list[list.len() - 1]
        } else { first };
        if IsIconic(target).as_bool() { let _ = ShowWindow(target, SW_RESTORE); }
        let _ = SetForegroundWindow(target);
    }
    true
}

/// Asks a window to close, so the app can still offer to save.
pub fn close(handle: isize) -> Result<()> { Ok(unsafe { PostMessageW(Some(HWND(handle as *mut c_void)), WM_CLOSE, WPARAM(0), LPARAM(0)) }?) }

/// Opens parts of the Windows shell through their documented shortcuts.
pub fn press(k: ShellKey) -> Result<()> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let key = |vk: VIRTUAL_KEY, up: bool| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, ..Default::default() } } };
    let with = match k { ShellKey::Start => None, ShellKey::QuickSettings => Some(VK_A), ShellKey::Notifications => Some(VK_N), ShellKey::Tray => Some(VK_B) };
    let mut v = vec![key(VK_LWIN, false)];
    if let Some(w) = with { v.push(key(w, false)); v.push(key(w, true)); }
    v.push(key(VK_LWIN, true));
    if unsafe { SendInput(&v, size_of::<INPUT>() as i32) } as usize == v.len() { Ok(()) } else { Err(Error::msg("Windows blocked the shortcut")) }
}
