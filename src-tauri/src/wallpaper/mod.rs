//! Wallpaper library, per-monitor assignment, playlists and schedules.
//!
//! Still images are handed to Windows itself, which costs nothing while idle.
//! Only animated sources get a render window behind the desktop icons.
use crate::{desktop::MonitorInfo, error::{Error, Result}, events, platform::{self, Rect}, security::{self, MediaType}, storage::{Entity, Storage}, AppState};
use chrono::{DateTime, Datelike, Local, NaiveTime};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashMap}, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

pub const SCENES: &[&str] = &["drift", "fjord", "neon", "paper", "contour", "aurora", "sunset", "prism"];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")] #[ts(export)]
pub enum Source {
    /// Leave the user's own Windows wallpaper alone.
    None,
    /// A built-in procedural scene drawn on the GPU. Speed 0 draws one frame and stops.
    Scene { scene: String, speed: f64, colors: Vec<String> },
    Library { id: String },
}

impl Source {
    pub fn validate(&self) -> Result<()> {
        if let Source::Scene { scene, speed, colors } = self {
            if !SCENES.contains(&scene.as_str()) { return Err(Error::msg(format!("Unknown scene: {scene}"))); }
            if !(0.0..=4.0).contains(speed) || colors.len() > 6 || !colors.iter().all(|c| is_hex(c)) {
                return Err(Error::msg("Scene settings are out of range"));
            }
        }
        Ok(())
    }
}

pub fn is_hex(c: &str) -> bool { c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|c| c.is_ascii_hexdigit()) }

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")] #[ts(export)]
pub enum LibraryKind { Image, Animated, Video }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LibraryItem {
    pub id: String, pub name: String, pub kind: LibraryKind,
    pub file: String, /** Missing for video; the UI shows the first frame instead. */ pub thumb: Option<String>, pub blur: Option<String>,
    pub width: u32, pub height: u32, #[ts(type = "number")] pub size: u64, #[ts(type = "number")] pub added: i64,
}
impl Entity for LibraryItem { const COLLECTION: &'static str = "wallpapers"; fn id(&self) -> &str { &self.id } }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Playlist { pub id: String, pub name: String, pub items: Vec<Source>, pub minutes: u32 }
impl Entity for Playlist { const COLLECTION: &'static str = "playlists"; fn id(&self) -> &str { &self.id } }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Schedule {
    pub id: String, /** "HH:MM", local time */ pub time: String, /** 1 = Monday … 7 = Sunday */ pub days: Vec<u8>,
    /** Empty = every monitor */ pub monitor: String, pub source: Source, pub enabled: bool,
}
impl Entity for Schedule { const COLLECTION: &'static str = "schedules"; fn id(&self) -> &str { &self.id } }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Assignment { pub source: Source, /** When set, the playlist drives `source`. */ pub playlist: Option<String> }

/// Keyed by monitor id; the empty key applies to monitors without their own entry.
#[derive(Clone, Debug, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Assignments { pub monitors: BTreeMap<String, Assignment> }

impl Assignments {
    pub fn resolve(&self, monitor: &str) -> Source {
        self.monitors.get(monitor).or_else(|| self.monitors.get("")).map(|a| a.source.clone()).unwrap_or(Source::None)
    }
}

/// What a render window should draw.
#[derive(Clone, Debug, PartialEq, Serialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")] #[ts(export)]
pub enum Resolved {
    None,
    Scene { scene: String, speed: f64, colors: Vec<String> },
    Media { kind: LibraryKind, path: String, blur: Option<String> },
}

pub struct Wallpapers { state: Mutex<Assignments>, cursor: Mutex<HashMap<String, (usize, i64)>> }

impl Wallpapers {
    pub fn load(s: &Storage) -> Self {
        Self { state: Mutex::new(s.get("wallpaper").unwrap_or_default().unwrap_or_default()), cursor: Default::default() }
    }
    pub fn get(&self) -> Assignments { self.state.lock().unwrap_or_else(|p| p.into_inner()).clone() }
    pub fn assign(&self, s: &Storage, monitor: &str, a: Option<Assignment>) -> Result<()> {
        if let Some(a) = &a { a.source.validate()?; }
        let mut g = self.state.lock().unwrap_or_else(|p| p.into_inner());
        match a { Some(a) => { g.monitors.insert(monitor.into(), a); } None => { g.monitors.remove(monitor); } }
        s.set("wallpaper", &*g)
    }
}

pub fn resolve(st: &AppState, monitor: &str) -> Resolved {
    match st.wallpapers.get().resolve(monitor) {
        Source::None => Resolved::None,
        Source::Scene { scene, speed, colors } => Resolved::Scene { scene, speed, colors },
        Source::Library { id } => match st.store.find::<LibraryItem>(&id) {
            Ok(Some(i)) => {
                let p = |f: &str| st.dirs.library().join(f).to_string_lossy().into_owned();
                Resolved::Media { kind: i.kind, path: p(&i.file), blur: i.blur.as_deref().map(p) }
            }
            _ => Resolved::None,
        },
    }
}

pub fn import(st: &AppState, src: &Path) -> Result<LibraryItem> {
    let (ty, ext) = security::check_media(src)?;
    let name = src.file_stem().and_then(|s| s.to_str()).unwrap_or("Wallpaper").chars().take(80).collect();
    import_as(st, src, ty, ext, name)
}

pub fn import_as(st: &AppState, src: &Path, ty: MediaType, ext: &str, name: String) -> Result<LibraryItem> {
    let id = crate::new_id();
    let lib = st.dirs.library();
    std::fs::create_dir_all(&lib)?;
    let file = format!("{id}.{ext}");
    std::fs::copy(src, lib.join(&file))?;
    let mut item = LibraryItem {
        id: id.clone(), name, file: file.clone(), thumb: None, blur: None, width: 0, height: 0,
        kind: match ty { MediaType::Image => LibraryKind::Image, MediaType::Animated => LibraryKind::Animated, MediaType::Video => LibraryKind::Video },
        size: std::fs::metadata(src)?.len(), added: Local::now().timestamp_millis(),
    };
    if ty != MediaType::Video {
        let made = (|| -> Result<(u32, u32)> {
            let img = image::ImageReader::open(lib.join(&file))?.with_guessed_format()?.decode()?;
            let t = img.thumbnail(640, 640).to_rgb8();
            t.save_with_format(lib.join(format!("{id}.thumb.jpg")), image::ImageFormat::Jpeg)?;
            // Widgets sample this small blurred copy to look like frosted glass.
            image::imageops::blur(&image::imageops::thumbnail(&t, t.width().min(320), (t.height() * t.width().min(320) / t.width()).max(1)), 7.0)
                .save_with_format(lib.join(format!("{id}.blur.jpg")), image::ImageFormat::Jpeg)?;
            Ok((img.width(), img.height()))
        })();
        match made {
            Ok((w, h)) => {
                item.width = w; item.height = h;
                item.thumb = Some(format!("{id}.thumb.jpg")); item.blur = Some(format!("{id}.blur.jpg"));
            }
            Err(e) => { remove_files(&lib, &item); return Err(e); }
        }
    }
    st.store.put(&item)?;
    Ok(item)
}

fn remove_files(lib: &Path, i: &LibraryItem) {
    for f in [Some(&i.file), i.thumb.as_ref(), i.blur.as_ref()].into_iter().flatten() {
        if security::plain_name(f).is_ok() { let _ = std::fs::remove_file(lib.join(f)); }
    }
}

pub fn remove(st: &AppState, id: &str) -> Result<()> {
    if let Some(i) = st.store.find::<LibraryItem>(id)? { remove_files(&st.dirs.library(), &i); }
    st.store.delete::<LibraryItem>(id)
}

/// Gives still images to Windows. Returns monitors that need a render window.
pub fn apply(app: &AppHandle) -> Result<Vec<String>> {
    let st = app.state::<AppState>();
    let cfg = st.config.get();
    if !cfg.modules.wallpaper { return Ok(vec![]); }
    let (mut live, mut stills) = (vec![], vec![]);
    for m in st.monitors() {
        match resolve(&st, &m.id) {
            Resolved::None => {}
            Resolved::Media { kind: LibraryKind::Image, path, .. } => stills.push((m.id, PathBuf::from(path))),
            _ => live.push(m.id),
        }
    }
    if !stills.is_empty() {
        remember_original(&st)?;
        for (m, p) in stills { platform::wallpaper::set_static(&m, &p, &cfg.wallpaper.fit)?; }
    }
    Ok(live)
}

fn remember_original(st: &AppState) -> Result<()> {
    if st.store.get::<Vec<(String, String)>>("original_wallpaper")?.is_none() {
        st.store.set("original_wallpaper", &platform::wallpaper::current()?)?;
    }
    Ok(())
}

/// Puts back whatever wallpaper Windows had before Tessera first changed it.
pub fn restore_original(st: &AppState) -> Result<bool> {
    let Some(orig) = st.store.get::<Vec<(String, String)>>("original_wallpaper")? else { return Ok(false) };
    for (m, p) in orig { platform::wallpaper::set_static(&m, Path::new(&p), "cover")?; }
    st.store.conn().execute("DELETE FROM kv WHERE key='original_wallpaper'", [])?;
    Ok(true)
}

/// Is this monitor's wallpaper behind a maximised window? The margin allows for
/// the strip Windows leaves free for a hidden taskbar.
pub fn behind(m: &MonitorInfo, windows: &[Rect]) -> bool {
    const SLACK: i32 = 8;
    let a = m.work;
    windows.iter().any(|w| w.x <= a.x + SLACK && w.y <= a.y + SLACK && w.x + w.w >= a.x + a.width as i32 - SLACK && w.y + w.h >= a.y + a.height as i32 - SLACK)
}

/// Tells render windows when nobody can see them, so they stop drawing.
pub fn check_hidden(app: &AppHandle) {
    let st = app.state::<AppState>();
    let windows = if st.config.get().modules.wallpaper { platform::window::maximized() } else { vec![] };
    let now: Vec<String> = st.monitors().iter().filter(|m| behind(m, &windows)).map(|m| m.id.clone()).collect();
    let changed = { let mut h = st.wallpaper_hidden.lock().unwrap_or_else(|p| p.into_inner()); let c = *h != now; *h = now.clone(); c };
    if changed { events::emit(app, events::WALLPAPER_HIDDEN, now); }
}

/// Did this schedule's moment fall inside (from, to]?
pub fn due(s: &Schedule, from: DateTime<Local>, to: DateTime<Local>) -> bool {
    let Ok(t) = NaiveTime::parse_from_str(&s.time, "%H:%M") else { return false };
    let mut day = from.date_naive();
    while day <= to.date_naive() {
        if let Some(at) = day.and_time(t).and_local_timezone(Local).earliest() {
            if at > from && at <= to && (s.days.is_empty() || s.days.contains(&(at.weekday().number_from_monday() as u8))) { return s.enabled; }
        }
        day = day.succ_opt().unwrap_or(day);
    }
    false
}

/// Rotates playlists and applies schedules. Sleeps entirely when neither exists.
pub async fn run(app: AppHandle) -> Result<()> {
    let mut last = Local::now();
    loop {
        let st = app.state::<AppState>();
        let now = Local::now();
        let mut changed = false;
        let assigned = st.wallpapers.get();
        let schedules: Vec<Schedule> = st.store.list::<Schedule>()?.into_iter().filter(|s| s.enabled).collect();
        for s in &schedules {
            // After a long sleep only the last day is considered.
            if due(s, last.max(now - chrono::Duration::hours(24)), now) {
                st.wallpapers.assign(&st.store, &s.monitor, Some(Assignment { source: s.source.clone(), playlist: None }))?;
                changed = true;
            }
        }
        let mut playlists = 0;
        for (mon, a) in &assigned.monitors {
            let Some(pid) = &a.playlist else { continue };
            playlists += 1;
            if changed { continue; }
            let Some(p) = st.store.find::<Playlist>(pid)? else { continue };
            if p.items.is_empty() { continue; }
            let next = {
                let mut cur = st.wallpapers.cursor.lock().unwrap_or_else(|p| p.into_inner());
                let e = cur.entry(mon.clone()).or_insert_with(|| {
                    (p.items.iter().position(|i| *i == a.source).unwrap_or(0), now.timestamp())
                });
                let showing = p.items.contains(&a.source);
                if showing && now.timestamp() - e.1 < p.minutes.max(1) as i64 * 60 { None } else {
                    let i = if !showing { 0 } else if st.config.get().wallpaper.shuffle && p.items.len() > 2 {
                        let r = (uuid::Uuid::new_v4().as_u128() % (p.items.len() as u128 - 1)) as usize;
                        if r >= e.0 { r + 1 } else { r }
                    } else { (e.0 + 1) % p.items.len() };
                    *e = (i, now.timestamp());
                    Some(p.items[i].clone())
                }
            };
            if let Some(source) = next.filter(|s| *s != a.source) {
                st.wallpapers.assign(&st.store, mon, Some(Assignment { source, playlist: Some(pid.clone()) }))?;
                changed = true;
            }
        }
        if changed {
            crate::desktop::sync(&app);
            events::emit(&app, events::WALLPAPER, st.wallpapers.get());
        }
        last = now;
        let idle = schedules.is_empty() && playlists == 0;
        tokio::select! {
            _ = tokio::time::sleep(std::time::Duration::from_secs(20)), if !idle => {}
            _ = st.wallpaper_changed.notified() => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn schedule_windows() {
        let t = |d, h, m| Local.with_ymd_and_hms(2027, 1, d, h, m, 0).unwrap();
        let mut s = Schedule { id: "1".into(), time: "08:00".into(), days: vec![1], monitor: "".into(), source: Source::None, enabled: true };
        assert!(due(&s, t(4, 7, 59), t(4, 8, 0)), "Monday morning");
        assert!(!due(&s, t(4, 8, 0), t(4, 8, 1)), "only once");
        assert!(!due(&s, t(5, 7, 59), t(5, 8, 1)), "not on Tuesday");
        assert!(due(&s, t(3, 23, 0), t(4, 9, 0)), "caught up after sleep");
        s.enabled = false;
        assert!(!due(&s, t(4, 7, 59), t(4, 8, 0)));
        s.time = "99:99".into();
        assert!(!due(&s, t(4, 7, 59), t(4, 8, 0)));
    }

    #[test]
    fn wallpapers_rest_only_behind_maximised_windows() {
        let m = |x: i32| MonitorInfo { id: format!("{x}"), number: 1, x, y: 0, width: 1920.0, height: 1080.0, scale: 1.0, primary: x == 0, work: crate::desktop::WorkArea { x, y: 0, width: 1920.0, height: 1040.0 } };
        let max = Rect { x: -8, y: -8, w: 1936, h: 1056 };
        assert!(behind(&m(0), &[max]));
        assert!(!behind(&m(1920), &[max]), "the other display is still visible");
        assert!(!behind(&m(0), &[Rect { x: 0, y: 0, w: 960, h: 1040 }]), "half the screen");
        assert!(!behind(&m(0), &[]));
    }

    #[test]
    fn monitors_fall_back_to_the_shared_wallpaper() {
        let s = Storage::memory();
        let w = Wallpapers::load(&s);
        let scene = |n: &str| Assignment { source: Source::Scene { scene: n.into(), speed: 1.0, colors: vec![] }, playlist: None };
        w.assign(&s, "", Some(scene("aurora"))).unwrap();
        w.assign(&s, "B", Some(scene("fjord"))).unwrap();
        let a = Wallpapers::load(&s).get();
        assert_eq!(a.resolve("A"), scene("aurora").source);
        assert_eq!(a.resolve("B"), scene("fjord").source);
        assert!(w.assign(&s, "", Some(scene("../../x"))).is_err());
    }
}
