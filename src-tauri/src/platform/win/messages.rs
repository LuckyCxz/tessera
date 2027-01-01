//! A hidden window that receives system broadcasts, so nothing needs polling.
use crate::{error::Result, platform::OsEvent};
use std::cell::RefCell;
use windows::{core::w, Win32::{Foundation::*, System::{DataExchange::AddClipboardFormatListener, LibraryLoader::GetModuleHandleW}, UI::WindowsAndMessaging::*}};

thread_local! {
    static CB: RefCell<Option<Box<dyn Fn(OsEvent)>>> = const { RefCell::new(None) };
    static TASKBAR: RefCell<u32> = const { RefCell::new(0) };
}

/// Blocks the calling thread with its own message loop.
pub fn run(cb: impl Fn(OsEvent) + Send + 'static) -> Result<()> {
    CB.with(|c| *c.borrow_mut() = Some(Box::new(cb)));
    unsafe {
        TASKBAR.with(|t| *t.borrow_mut() = RegisterWindowMessageW(w!("TaskbarCreated")));
        let inst = GetModuleHandleW(None)?;
        let wc = WNDCLASSW { lpfnWndProc: Some(proc), hInstance: inst.into(), lpszClassName: w!("TesseraMessages"), ..Default::default() };
        RegisterClassW(&wc);
        // A real (hidden) top-level window: message-only windows miss broadcasts.
        let h = CreateWindowExW(WS_EX_TOOLWINDOW, w!("TesseraMessages"), w!(""), WS_POPUP, 0, 0, 0, 0, None, None, Some(inst.into()), None)?;
        AddClipboardFormatListener(h)?;
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).0 > 0 { let _ = TranslateMessage(&m); DispatchMessageW(&m); }
    }
    Ok(())
}

unsafe extern "system" fn proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let ev = match msg {
        WM_CLIPBOARDUPDATE => Some(OsEvent::Clipboard),
        WM_DISPLAYCHANGE => Some(OsEvent::Display),
        // The usable area changed, for example because the taskbar moved or hid.
        WM_SETTINGCHANGE if wp.0 as u32 == SPI_SETWORKAREA.0 => Some(OsEvent::Display),
        WM_POWERBROADCAST if wp.0 as u32 == PBT_APMSUSPEND => Some(OsEvent::Suspend),
        WM_POWERBROADCAST if wp.0 as u32 == PBT_APMRESUMEAUTOMATIC => Some(OsEvent::Resume),
        m if m != 0 && m == TASKBAR.with(|t| *t.borrow()) => Some(OsEvent::ExplorerRestarted),
        _ => None,
    };
    if let Some(e) = ev { CB.with(|c| if let Some(f) = &*c.borrow() { f(e) }); }
    DefWindowProcW(h, msg, wp, lp)
}
