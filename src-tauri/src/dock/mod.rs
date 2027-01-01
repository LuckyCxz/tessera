//! Dock items and saved dock layouts.
use crate::{configuration::DockSettings, error::{Error, Result}, events, platform::{self, AppWindow, Rect}, security, storage::{Entity, Storage}, AppState};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::{atomic::Ordering, Mutex}, time::Duration};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")] #[ts(export)]
pub enum DockKind { /** Start-menu or Store app, by AppsFolder id */ App, /** File, folder or .exe */ Path, Url, Separator }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DockItem { pub id: String, pub name: String, pub kind: DockKind, pub target: String, /** file in the icons folder */ pub icon: Option<String> }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DockLayout { pub id: String, pub name: String, pub items: Vec<DockItem>, pub settings: DockSettings }
impl Entity for DockLayout { const COLLECTION: &'static str = "dock_layouts"; fn id(&self) -> &str { &self.id } }

pub struct Dock(Mutex<Vec<DockItem>>);

impl Dock {
    pub fn load(s: &Storage) -> Self { Self(Mutex::new(s.get("dock").unwrap_or_default().unwrap_or_default())) }
    pub fn all(&self) -> Vec<DockItem> { self.0.lock().unwrap_or_else(|p| p.into_inner()).clone() }
    pub fn replace(&self, s: &Storage, items: Vec<DockItem>) -> Result<()> {
        if items.len() > 60 { return Err(Error::msg("The dock holds up to 60 items")); }
        for i in &items { validate(i)?; }
        s.set("dock", &items)?;
        *self.0.lock().unwrap_or_else(|p| p.into_inner()) = items;
        Ok(())
    }
}

pub fn validate(i: &DockItem) -> Result<()> {
    if let Some(ic) = &i.icon { security::plain_name(ic)?; }
    match i.kind {
        DockKind::Url => { security::web_url(&i.target)?; }
        DockKind::App if i.target.is_empty() || i.target.contains(['"', '\0', '\n']) => return Err(Error::msg("That app id is not valid")),
        // A missing target is allowed (a drive may be unplugged); a network path is not.
        DockKind::Path if i.target.starts_with(r"\\") || !Path::new(&i.target).is_absolute() => return Err(Error::msg("Choose a file on this computer")),
        _ => {}
    }
    Ok(())
}

pub fn launch(i: &DockItem) -> Result<()> {
    validate(i)?;
    match i.kind {
        DockKind::App => platform::shell::launch_app(&i.target),
        DockKind::Path => platform::shell::open(&security::existing(Path::new(&i.target))?.to_string_lossy()),
        DockKind::Url => platform::shell::open(&i.target),
        DockKind::Separator => Ok(()),
    }
}

/// One icon's worth of open windows.
#[derive(Clone, Debug, PartialEq, Serialize, TS)] #[ts(export)]
pub struct OpenApp { /** pinned dock item, or null for an app that is only running */ pub item: Option<String>, pub name: String, pub icon: Option<String>, pub active: bool, pub windows: Vec<OpenWindow>, /** what pinning it would create */ pub kind: DockKind, pub target: String }
#[derive(Clone, Debug, PartialEq, Serialize, TS)] #[ts(export)]
pub struct OpenWindow { #[ts(type = "number")] pub handle: i64, pub title: String }

pub fn matches(i: &DockItem, w: &AppWindow) -> bool {
    let (t, exe) = (i.target.to_lowercase(), w.exe.to_lowercase());
    match i.kind {
        DockKind::Path => exe == t,
        // Classic apps often have an id that is, or ends in, their program's path.
        DockKind::App => { let file = t.rsplit('\\').next().unwrap_or(&t); w.app_id.to_lowercase() == t || (file.ends_with(".exe") && exe.ends_with(&format!("\\{file}"))) }
        _ => false,
    }
}

/// Groups windows by pinned item first, then by app.
pub fn group(items: &[DockItem], windows: &[AppWindow]) -> Vec<OpenApp> {
    let mut out: Vec<OpenApp> = vec![];
    for w in windows {
        let pin = items.iter().find(|i| matches(i, w));
        // Store apps share one host program, so their id is what tells them apart.
        let hosted = w.exe.to_lowercase().ends_with("\\applicationframehost.exe");
        let (kind, target) = match pin {
            Some(p) => (p.kind, p.target.clone()),
            None if hosted && !w.app_id.is_empty() => (DockKind::App, w.app_id.clone()),
            None => (DockKind::Path, w.exe.clone()),
        };
        let win = OpenWindow { handle: w.handle as i64, title: w.title.clone() };
        let id = pin.map(|p| p.id.clone());
        if let Some(a) = out.iter_mut().find(|a| a.item == id && a.target.eq_ignore_ascii_case(&target)) { a.active |= w.active; a.windows.push(win); continue; }
        let file = w.exe.rsplit('\\').next().unwrap_or("").trim_end_matches(".exe");
        let name = match pin { Some(p) => p.name.clone(), None if hosted => w.title.clone(), None => { let mut c = file.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_else(|| w.title.clone()) } };
        out.push(OpenApp { item: id, name, icon: None, active: w.active, windows: vec![win], kind, target });
    }
    // Stable order: icons must not jump around when focus changes.
    out.sort_by(|a, b| a.target.to_lowercase().cmp(&b.target.to_lowercase()));
    out
}

pub fn covered(bar: Rect, windows: &[AppWindow]) -> bool {
    windows.iter().any(|w| !w.minimized && w.rect.x < bar.x + bar.w && bar.x < w.rect.x + w.rect.w && w.rect.y < bar.y + bar.h && bar.y < w.rect.y + w.rect.h)
}

/// Tells the dock when a window needs its space. Runs only for "make room" docks.
pub async fn watch(app: AppHandle) -> Result<()> {
    loop {
        let st = app.state::<AppState>();
        let bar = *st.dock_bar.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(bar) = bar {
            let now = tokio::task::spawn_blocking(move || covered(bar, &platform::shell::windows())).await.map_err(|_| Error::msg("dock watcher crashed"))?;
            if st.dock_covered.swap(now, Ordering::Relaxed) != now { events::emit(&app, events::DOCK_COVERED, now); }
        }
        tokio::time::sleep(Duration::from_millis(400)).await;
    }
}

// ── Taskbar replacement ──

const SAVED: &str = "taskbar_state";

/// Keeps the taskbar away while the dock stands in for it. Explorer shows it
/// again after some events, hence the check.
pub async fn replace_taskbar(app: AppHandle) -> Result<()> {
    let st = app.state::<AppState>();
    // A value left over from an unclean exit is the user's real setting; keep it.
    let original = match st.store.get::<u32>(SAVED)? { Some(s) => s, None => { let s = platform::taskbar::state(); st.store.set(SAVED, &s)?; s } };
    platform::taskbar::guard(original)?;
    loop {
        let peeking = st.taskbar_peek.lock().unwrap_or_else(|p| p.into_inner()).is_some_and(|t| t.elapsed() < Duration::from_secs(8));
        // Never leave someone without both: no dock on screen means no hiding.
        if !peeking && app.get_webview_window("dock").is_some() && platform::taskbar::hide() { crate::desktop::sync(&app); }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
}

/// Puts the taskbar back as it was. Safe to call when it was never hidden.
pub fn restore_taskbar(st: &AppState) {
    if let Ok(Some(s)) = st.store.get::<u32>(SAVED) {
        // Let a check that is already running finish, or it could hide the bar again.
        std::thread::sleep(Duration::from_millis(40));
        platform::taskbar::restore(s);
        if let Err(e) = st.store.conn().execute("DELETE FROM kv WHERE key=?1", [SAVED]) { log::warn!("taskbar: {e}"); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn items_are_validated() {
        let i = |kind, target: &str| DockItem { id: "1".into(), name: "n".into(), kind, target: target.into(), icon: None };
        assert!(validate(&i(DockKind::Url, "https://a.b")).is_ok());
        assert!(validate(&i(DockKind::Url, "file:///c:/a.exe")).is_err());
        assert!(validate(&i(DockKind::Path, r"\\evil\a.exe")).is_err());
        assert!(validate(&i(DockKind::App, "x\" & calc")).is_err());
        let mut bad = i(DockKind::Separator, ""); bad.icon = Some("../x".into());
        assert!(validate(&bad).is_err());
    }

    fn win(handle: isize, exe: &str, app_id: &str, active: bool) -> AppWindow {
        AppWindow { handle, title: format!("w{handle}"), exe: exe.into(), app_id: app_id.into(), active, rect: Rect { x: 0, y: 0, w: 100, h: 100 }, minimized: false }
    }
    #[test]
    fn windows_group_under_pins_and_by_app() {
        let pin = DockItem { id: "p".into(), name: "Files".into(), kind: DockKind::Path, target: r"C:\Windows\explorer.exe".into(), icon: None };
        let host = r"C:\Windows\System32\ApplicationFrameHost.exe";
        let w = [win(1, r"c:\windows\EXPLORER.exe", "", false), win(2, r"C:\a\code.exe", "", true), win(3, r"C:\a\Code.exe", "", false), win(4, host, "Calc!App", false), win(5, host, "Photos!App", false)];
        let g = group(&[pin], &w);
        assert_eq!(g.len(), 4, "two store apps stay separate");
        let code = g.iter().find(|a| a.target.ends_with("code.exe")).unwrap();
        assert_eq!((code.name.as_str(), code.windows.len(), code.active, code.item.is_none()), ("Code", 2, true, true));
        assert_eq!(g.iter().find(|a| a.item.is_some()).unwrap().name, "Files");
        let mut flipped = w.to_vec(); flipped.reverse();
        assert_eq!(group(&[], &w).iter().map(|a| a.target.to_lowercase()).collect::<Vec<_>>(), group(&[], &flipped).iter().map(|a| a.target.to_lowercase()).collect::<Vec<_>>(), "focus changes do not reorder icons");
    }
    #[test]
    fn dock_makes_room_only_for_visible_overlap() {
        let bar = Rect { x: 50, y: 90, w: 100, h: 40 };
        let mut w = win(1, "a", "", false);
        assert!(covered(bar, &[w.clone()]));
        w.minimized = true;
        assert!(!covered(bar, &[w.clone()]));
        w.minimized = false; w.rect.h = 90;
        assert!(!covered(bar, &[w]), "touching edges is fine");
    }
}
