//! Dock items and saved dock layouts.
use crate::{configuration::DockSettings, error::{Error, Result}, events, platform::{self, AppDetails, AppWindow, Rect}, security, storage::{Entity, Storage}, AppState};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, path::Path, sync::{atomic::Ordering, LazyLock, Mutex}, time::{Duration, Instant}};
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

/// What Windows says about an app id or shortcut. The dock asks every 1.5 s, so answers are kept for a minute.
pub fn details(kind: DockKind, target: &str) -> Option<AppDetails> {
    static KNOWN: LazyLock<Mutex<HashMap<(bool, String), (Instant, Option<AppDetails>)>>> = LazyLock::new(Default::default);
    let app = match kind {
        DockKind::App => true,
        DockKind::Path if target.to_lowercase().ends_with(".lnk") => false,
        _ => return None,
    };
    let key = (app, target.to_lowercase());
    if let Some((at, d)) = KNOWN.lock().unwrap_or_else(|p| p.into_inner()).get(&key) { if at.elapsed() < Duration::from_secs(60) { return d.clone(); } }
    let d = if app { platform::shell::app_details(target) } else { platform::shell::shortcut_details(Path::new(target)) };
    KNOWN.lock().unwrap_or_else(|p| p.into_inner()).insert(key, (Instant::now(), d.clone()));
    d
}

/// Whether a running program belongs to the one a pin starts. Apps that update
/// themselves run from a versioned folder beside their launcher (Discord), and
/// some show their windows from a helper (Steam's steamwebhelper.exe).
fn same_program(program: &str, exe: &str) -> bool {
    let (program, exe) = (program.to_lowercase(), exe.to_lowercase());
    if program == exe { return true; }
    let (Some((dir, file)), Some((_, running))) = (program.rsplit_once('\\'), exe.rsplit_once('\\')) else { return false };
    let Some(stem) = file.strip_suffix(".exe") else { return false };
    exe.starts_with(&format!("{dir}\\")) && (running == file || (running.starts_with(stem) && running.ends_with("helper.exe")))
}

/// `program` is the .exe the item starts, when Windows knows it.
pub fn matches(i: &DockItem, program: Option<&str>, w: &AppWindow) -> bool {
    let (t, exe) = (i.target.to_lowercase(), w.exe.to_lowercase());
    match i.kind {
        DockKind::Path => same_program(program.unwrap_or(&i.target), &w.exe),
        // Classic apps often have an id that is, or ends in, their program's path.
        DockKind::App => { let file = t.rsplit('\\').next().unwrap_or(&t); w.app_id.to_lowercase() == t || (file.ends_with(".exe") && exe.ends_with(&format!("\\{file}"))) || program.is_some_and(|p| same_program(p, &w.exe)) }
        _ => false,
    }
}

/// Groups windows by pinned item first, then by app.
pub fn group(items: &[DockItem], windows: &[AppWindow], info: impl Fn(DockKind, &str) -> Option<AppDetails>) -> Vec<OpenApp> {
    let mut out: Vec<OpenApp> = vec![];
    let programs: Vec<Option<String>> = items.iter().map(|i| info(i.kind, &i.target).and_then(|d| d.program)).collect();
    for w in windows {
        // An exact app id beats a shared program.
        let pin = items.iter().find(|i| i.kind == DockKind::App && i.target.eq_ignore_ascii_case(&w.app_id))
            .or_else(|| items.iter().zip(&programs).find(|(i, p)| matches(i, p.as_deref(), w)).map(|(i, _)| i));
        let entry = if pin.is_none() && !w.app_id.is_empty() { info(DockKind::App, &w.app_id) } else { None };
        // Store apps share one host program, so their id is what tells them apart.
        let hosted = w.exe.to_lowercase().ends_with("\\applicationframehost.exe");
        let (kind, target) = match pin {
            Some(p) => (p.kind, p.target.clone()),
            // The app's own entry has the right name and icon; its program file may have neither.
            None if entry.is_some() || (hosted && !w.app_id.is_empty()) => (DockKind::App, w.app_id.clone()),
            None => (DockKind::Path, w.exe.clone()),
        };
        let win = OpenWindow { handle: w.handle as i64, title: w.title.clone() };
        let id = pin.map(|p| p.id.clone());
        if let Some(a) = out.iter_mut().find(|a| a.item == id && a.target.eq_ignore_ascii_case(&target)) { a.active |= w.active; a.windows.push(win); continue; }
        let file = w.exe.rsplit('\\').next().unwrap_or("").trim_end_matches(".exe");
        let name = match pin { Some(p) => p.name.clone(), None if entry.is_some() => entry.map(|e| e.name).unwrap_or_default(), None if hosted => w.title.clone(), None => { let mut c = file.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_else(|| w.title.clone()) } };
        out.push(OpenApp { item: id, name, icon: None, active: w.active, windows: vec![win], kind, target });
    }
    // Stable order: icons must not jump around when focus changes.
    out.sort_by(|a, b| a.target.to_lowercase().cmp(&b.target.to_lowercase()));
    out
}

pub fn covered(bar: Rect, windows: &[AppWindow]) -> bool {
    windows.iter().any(|w| !w.minimized && w.rect.x < bar.x + bar.w && bar.x < w.rect.x + w.rect.w && w.rect.y < bar.y + bar.h && bar.y < w.rect.y + w.rect.h)
}

/// Tells the dock when a window needs its space. Runs only for docks that slide away.
pub async fn watch(app: AppHandle) -> Result<()> {
    loop {
        let st = app.state::<AppState>();
        let bar = *st.dock_bar.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(bar) = bar {
            let a = app.clone();
            let now = tokio::task::spawn_blocking(move || covered(bar, &crate::desktop::app_windows(&a))).await.map_err(|_| Error::msg("dock watcher crashed"))?;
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
        let g = group(&[pin], &w, |_, _| None);
        assert_eq!(g.len(), 4, "two store apps stay separate");
        let code = g.iter().find(|a| a.target.ends_with("code.exe")).unwrap();
        assert_eq!((code.name.as_str(), code.windows.len(), code.active, code.item.is_none()), ("Code", 2, true, true));
        assert_eq!(g.iter().find(|a| a.item.is_some()).unwrap().name, "Files");
        let mut flipped = w.to_vec(); flipped.reverse();
        assert_eq!(group(&[], &w, |_, _| None).iter().map(|a| a.target.to_lowercase()).collect::<Vec<_>>(), group(&[], &flipped, |_, _| None).iter().map(|a| a.target.to_lowercase()).collect::<Vec<_>>(), "focus changes do not reorder icons");
    }
    /// Ids and paths as they appear on a real PC.
    #[test]
    fn opened_pins_do_not_get_a_second_icon() {
        let pin = |id: &str, target: &str| DockItem { id: id.into(), name: id.into(), kind: DockKind::App, target: target.into(), icon: None };
        let pins = [pin("chrome", "Chrome"), pin("files", "Microsoft.Windows.Explorer"), pin("discord", "com.squirrel.Discord.Discord"), pin("canary", "com.squirrel.DiscordCanary.DiscordCanary"), pin("steam", r"{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Steam\steam.exe"), pin("claude", "Claude_abc!Claude")];
        let info = |_: DockKind, t: &str| {
            let (name, program) = match t {
                "Chrome" => ("Google Chrome", Some(r"C:\Program Files\Google\Chrome\Application\chrome.exe")),
                "Microsoft.Windows.Explorer" => ("File Explorer", Some(r"C:\Windows\explorer.exe")),
                "com.squirrel.Discord.Discord" => ("Discord", Some(r"C:\u\Local\Discord\Discord.exe")),
                "com.squirrel.DiscordCanary.DiscordCanary" => ("Discord Canary", Some(r"C:\u\Local\DiscordCanary\DiscordCanary.exe")),
                r"{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Steam\steam.exe" => ("Steam", Some(r"C:\Program Files (x86)\Steam\steam.exe")),
                "Claude_abc!Claude" => ("Claude", None),
                "MSICenter_xyz!App" => ("MSI Center", None),
                _ => return None,
            };
            Some(AppDetails { name: name.into(), program: program.map(Into::into) })
        };
        let w = [
            win(1, r"C:\Program Files\Google\Chrome\Application\chrome.exe", "Chrome.UserData.Profile1", false), win(2, r"C:\Windows\explorer.exe", "", false),
            win(3, r"C:\u\Local\Discord\phoenix-2.0\Discord.exe", "", false), win(4, r"C:\u\Local\DiscordCanary\phoenix-2.0\DiscordCanary.exe", "", false),
            win(5, r"C:\Program Files (x86)\Steam\bin\cef\cef.win64\steamwebhelper.exe", "Valve.Steam.Client", false), win(6, r"C:\Program Files\WindowsApps\Claude_1\app\claude.exe", "Claude_abc!Claude", true),
            win(7, r"C:\Program Files\WindowsApps\MSICenter_2\DCv2\DCv2.exe", "MSICenter_xyz!App", false), win(8, r"C:\Program Files (x86)\Steam\steamapps\common\Game\game.exe", "", false),
        ];
        let g = group(&pins, &w, info);
        for (id, handle) in [("chrome", 1), ("files", 2), ("discord", 3), ("canary", 4), ("steam", 5), ("claude", 6)] {
            let a = g.iter().find(|a| a.item.as_deref() == Some(id)).unwrap_or_else(|| panic!("{id} is not matched"));
            assert_eq!(a.windows.iter().map(|w| w.handle).collect::<Vec<_>>(), [handle], "{id}");
        }
        let loose: Vec<_> = g.iter().filter(|a| a.item.is_none()).map(|a| (a.name.as_str(), a.kind)).collect();
        assert_eq!(loose, [("Game", DockKind::Path), ("MSI Center", DockKind::App)], "a Steam game is not Steam, and packaged apps use their own entry");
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
