use crate::error::{Error, Result};
use windows::{core::w, Win32::{Foundation::{GlobalFree, HANDLE, HGLOBAL}, System::{DataExchange::*, Memory::*, Ole::CF_UNICODETEXT}}};

struct Open;
impl Open {
    /// Another program may hold the clipboard for a moment, so retry briefly.
    fn new() -> Result<Self> {
        for _ in 0..8 {
            if unsafe { OpenClipboard(None) }.is_ok() { return Ok(Open); }
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        Err(Error::msg("The clipboard is in use by another app"))
    }
}
impl Drop for Open { fn drop(&mut self) { unsafe { let _ = CloseClipboard(); } } }

/// Returns None for anything a password manager marked as private.
pub fn read_text() -> Result<Option<String>> {
    unsafe {
        for f in [w!("ExcludeClipboardContentFromMonitorProcessing"), w!("Clipboard Viewer Ignore")] {
            if IsClipboardFormatAvailable(RegisterClipboardFormatW(f)).is_ok() { return Ok(None); }
        }
        let _o = Open::new()?;
        let can = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        if let Ok(h) = GetClipboardData(can) {
            let p = GlobalLock(HGLOBAL(h.0)) as *const u32;
            let no = !p.is_null() && GlobalSize(HGLOBAL(h.0)) >= 4 && *p == 0;
            let _ = GlobalUnlock(HGLOBAL(h.0));
            if no { return Ok(None); }
        }
        let Ok(h) = GetClipboardData(CF_UNICODETEXT.0 as u32) else { return Ok(None) };
        let g = HGLOBAL(h.0);
        let p = GlobalLock(g) as *const u16;
        if p.is_null() { return Ok(None); }
        let s = super::unwide(std::slice::from_raw_parts(p, GlobalSize(g) / 2));
        let _ = GlobalUnlock(g);
        Ok((!s.is_empty()).then_some(s))
    }
}

pub fn write_text(s: &str) -> Result<()> {
    let data = super::wide(s);
    unsafe {
        let _o = Open::new()?;
        EmptyClipboard()?;
        let g = GlobalAlloc(GMEM_MOVEABLE, data.len() * 2)?;
        std::ptr::copy_nonoverlapping(data.as_ptr(), GlobalLock(g) as *mut u16, data.len());
        let _ = GlobalUnlock(g);
        if let Err(e) = SetClipboardData(CF_UNICODETEXT.0 as u32, Some(HANDLE(g.0))) { let _ = GlobalFree(Some(g)); return Err(e.into()); }
    }
    Ok(())
}
