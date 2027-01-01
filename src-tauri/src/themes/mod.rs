//! Themes: complete desktop configurations. They are data only; no field is
//! ever executed, and every imported value is validated before use.
//!
//! `ThemeSource` is the seam for a future online marketplace: a remote source
//! would list `ThemeSummary` values and hand over an archive to `import`.
use crate::{dock::DockItem, error::{Error, Result}, security, storage::{Entity, Storage}, wallpaper::{self, is_hex, Assignment, LibraryItem, Source}, widgets::{Layout, Widget, WidgetKind}, AppState};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{io::{Read, Write}, path::Path};
use ts_rs::TS;

pub const SCHEMA: u32 = 1;
const MAX_ARCHIVE: u64 = 500 * 1024 * 1024;
pub const FONTS: &[&str] = &["Onest", "Bricolage Grotesque", "Jost", "Outfit", "JetBrains Mono", "Chakra Petch", "VT323"];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Colors { pub base: String, pub surface: String, pub text: String, pub muted: String, pub accent: String, pub accent2: String }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Typography { pub display: String, pub body: String, pub weight: u32, pub tracking: f64 }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Surface { /** glass | solid | outline | bare */ pub style: String, pub radius: f64, pub blur: f64, pub opacity: f64, pub border: f64, pub shadow: f64 }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Motion { /** 0 turns motion off, 1 is normal */ pub speed: f64, /** soft | spring | snap */ pub feel: String }

/// Positions are fractions of the monitor so a preset fits any screen.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Preset { pub kind: WidgetKind, pub x: f64, pub y: f64, pub w: f64, pub h: f64, #[serde(default)] #[ts(type = "Record<string, unknown>")] pub config: Value }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct DockStyle { pub position: String, pub icon_size: f64, pub gap: f64, pub magnification: f64, pub opacity: f64, pub radius: f64, pub background: String, #[serde(default)] pub items: Vec<DockItem> }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Theme {
    pub schema: u32, pub id: String, pub name: String, pub author: String, pub description: String,
    #[serde(default)] pub builtin: bool,
    /** Light themes flip shadows and glass highlights */ #[serde(default)] pub light: bool,
    pub colors: Colors, pub typography: Typography, pub surface: Surface, pub motion: Motion,
    pub wallpaper: Source, pub widgets: Vec<Preset>, pub dock: DockStyle,
}
impl Entity for Theme { const COLLECTION: &'static str = "themes"; fn id(&self) -> &str { &self.id } }

/// Which parts of a theme to apply.
#[derive(Clone, Copy, Debug, Deserialize, TS)] #[ts(export)]
pub struct Parts { pub colors: bool, pub wallpaper: bool, pub widgets: bool, pub dock: bool }

impl Theme {
    pub fn validate(&self) -> Result<()> {
        let bad = |m: &str| Err(Error::msg(format!("Theme \"{}\": {m}", self.name.chars().take(40).collect::<String>())));
        if self.schema == 0 || self.schema > SCHEMA { return bad("made for a newer version of Tessera"); }
        if self.name.trim().is_empty() || self.name.len() > 80 || self.author.len() > 80 || self.description.len() > 600 { return bad("the name or description is missing or too long"); }
        let c = &self.colors;
        if ![&c.base, &c.surface, &c.text, &c.muted, &c.accent, &c.accent2].iter().all(|c| is_hex(c)) { return bad("colours must look like #1a2b3c"); }
        if !(self.dock.background.is_empty() || is_hex(&self.dock.background)) { return bad("the dock colour is not valid"); }
        if !FONTS.contains(&self.typography.display.as_str()) || !FONTS.contains(&self.typography.body.as_str()) { return bad("uses a font Tessera does not include"); }
        if !["glass", "solid", "outline", "bare"].contains(&self.surface.style.as_str()) { return bad("unknown surface style"); }
        if !["soft", "spring", "snap"].contains(&self.motion.feel.as_str()) { return bad("unknown motion style"); }
        let ranges = [
            (self.typography.weight as f64, 100.0, 900.0), (self.typography.tracking, -0.1, 0.3),
            (self.surface.radius, 0.0, 48.0), (self.surface.blur, 0.0, 60.0), (self.surface.opacity, 0.0, 1.0),
            (self.surface.border, 0.0, 1.0), (self.surface.shadow, 0.0, 1.0), (self.motion.speed, 0.0, 3.0),
        ];
        if ranges.iter().any(|(v, lo, hi)| !v.is_finite() || v < lo || v > hi) { return bad("a style value is out of range"); }
        if self.widgets.len() > 40 { return bad("has too many widgets"); }
        if self.widgets.iter().any(|w| !(0.0..=1.0).contains(&w.x) || !(0.0..=1.0).contains(&w.y) || w.config.to_string().len() > 20_000) { return bad("a widget is misplaced"); }
        for i in &self.dock.items { crate::dock::validate(i)?; }
        self.wallpaper.validate()
    }
}

pub fn builtin() -> Vec<Theme> {
    let mut v: Vec<Theme> = serde_json::from_str(include_str!("builtin.json")).expect("bundled themes are valid JSON");
    for t in &mut v { t.builtin = true; }
    v
}

pub fn all(s: &Storage) -> Result<Vec<Theme>> {
    let mut v = builtin();
    v.extend(s.list::<Theme>()?);
    Ok(v)
}

pub fn find(s: &Storage, id: &str) -> Result<Theme> {
    all(s)?.into_iter().find(|t| t.id == id).ok_or_else(|| Error::msg("That theme is not installed"))
}

/// Falls back to the first bundled theme if the active one was deleted.
pub fn active(st: &AppState) -> Theme {
    find(&st.store, &st.config.get().active_theme).unwrap_or_else(|_| builtin().remove(0))
}

pub fn save(s: &Storage, mut t: Theme) -> Result<Theme> {
    if t.builtin || t.id.is_empty() || builtin().iter().any(|b| b.id == t.id) { t.id = crate::new_id(); }
    t.builtin = false;
    t.schema = SCHEMA;
    t.validate()?;
    s.put(&t)?;
    Ok(t)
}

pub fn place(presets: &[Preset], mw: f64, mh: f64) -> Vec<Widget> {
    presets.iter().enumerate().map(|(i, p)| {
        let mut w = Widget {
            id: crate::new_id(), kind: p.kind, monitor: String::new(), x: p.x * mw, y: p.y * mh, w: p.w, h: p.h,
            z: i as i32, locked: false, opacity: 1.0, refresh: p.kind.default_refresh(), config: p.config.clone(),
        };
        w.sanitize();
        w.x = w.x.min(mw - w.w - 16.0).max(0.0).round();
        w.y = w.y.min(mh - w.h - 16.0).max(0.0).round();
        w
    }).collect()
}

pub fn apply(st: &AppState, id: &str, parts: Parts) -> Result<Theme> {
    let t = find(&st.store, id)?;
    if parts.colors { st.config.patch(&st.store, serde_json::json!({ "active_theme": t.id }))?; }
    if parts.wallpaper { st.wallpapers.assign(&st.store, "", Some(Assignment { source: t.wallpaper.clone(), playlist: None }))?; }
    if parts.widgets {
        let old = st.widgets.all();
        if !old.is_empty() {
            // One rolling safety copy, so trying a theme never loses a layout.
            st.store.put(&Layout { id: "previous".into(), name: "Before last theme".into(), widgets: old, created: chrono::Utc::now().timestamp_millis() })?;
        }
        let (w, h) = st.monitors().iter().find(|m| m.primary).map(|m| (m.width / m.scale, m.height / m.scale)).unwrap_or((1920.0, 1080.0));
        st.widgets.replace(&st.store, place(&t.widgets, w, h))?;
    }
    if parts.dock {
        let d = &t.dock;
        st.config.patch(&st.store, serde_json::json!({ "dock": {
            "position": d.position, "icon_size": d.icon_size, "gap": d.gap, "magnification": d.magnification,
            "opacity": d.opacity, "radius": d.radius, "background": d.background } }))?;
        if !d.items.is_empty() { st.dock.replace(&st.store, d.items.clone())?; }
    }
    Ok(t)
}

/// A `.tessera` file is a zip with `theme.json` and an optional wallpaper in `assets/`.
pub fn export(st: &AppState, id: &str, path: &Path) -> Result<()> {
    let mut t = find(&st.store, id)?;
    t.builtin = false;
    // Shortcuts point at this PC's files, so they stay private unless they are web links.
    t.dock.items.retain(|i| i.kind == crate::dock::DockKind::Url);
    for i in &mut t.dock.items { i.icon = None; }
    let mut z = zip::ZipWriter::new(std::fs::File::create(path)?);
    let opt = zip::write::SimpleFileOptions::default();
    if let Source::Library { id } = &t.wallpaper {
        let item = st.store.find::<LibraryItem>(id)?.ok_or_else(|| Error::msg("This theme's wallpaper is missing from your library"))?;
        let ext = item.file.rsplit('.').next().unwrap_or("bin");
        let name = format!("wallpaper.{ext}");
        z.start_file(format!("assets/{name}"), opt)?;
        std::io::copy(&mut std::fs::File::open(st.dirs.library().join(&item.file))?, &mut z)?;
        t.wallpaper = Source::Library { id: name };
    }
    z.start_file("theme.json", opt)?;
    z.write_all(&serde_json::to_vec_pretty(&t)?)?;
    z.finish()?;
    Ok(())
}

pub fn import(st: &AppState, path: &Path) -> Result<Theme> {
    let path = security::existing(path)?;
    if std::fs::metadata(&path)?.len() > MAX_ARCHIVE { return Err(Error::msg("That theme file is too large")); }
    let mut z = zip::ZipArchive::new(std::fs::File::open(path)?).map_err(|_| Error::msg("That is not a Tessera theme file"))?;
    if z.len() > 32 { return Err(Error::msg("That theme contains too many files")); }
    // Check every name first: one bad entry rejects the whole archive.
    for i in 0..z.len() {
        let f = z.by_index(i)?;
        if f.name() != "theme.json" { security::archive_asset(f.name())?; }
        if f.size() > MAX_ARCHIVE { return Err(Error::msg("That theme contains a file that is too large")); }
    }
    let mut json = String::new();
    z.by_name("theme.json").map_err(|_| Error::msg("That theme has no theme.json"))?.take(2_000_000).read_to_string(&mut json)?;
    let mut t: Theme = serde_json::from_str(&json)?;
    t.id = String::new();
    t.builtin = false;
    // Imported shortcuts could launch something unexpected, so only links survive.
    t.dock.items.retain(|i| i.kind == crate::dock::DockKind::Url);
    for i in &mut t.dock.items { i.icon = None; }
    t.validate()?;
    if let Source::Library { id } = t.wallpaper.clone() {
        security::plain_name(&id)?;
        let tmp = std::env::temp_dir().join(format!("tessera-{}", crate::new_id()));
        let r = (|| {
            let f = z.by_name(&format!("assets/{id}")).map_err(|_| Error::msg("The theme's wallpaper is missing from the file"))?;
            // `take` also stops archives that lie about their unpacked size.
            std::io::copy(&mut f.take(MAX_ARCHIVE), &mut std::fs::File::create(&tmp)?)?;
            let (ty, ext) = security::check_media(&tmp)?;
            wallpaper::import_as(st, &tmp, ty, ext, format!("{} wallpaper", t.name))
        })();
        let _ = std::fs::remove_file(&tmp);
        t.wallpaper = Source::Library { id: r?.id };
    }
    save(&st.store, t)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn zip_with(dir: &Path, files: &[(&str, &[u8])]) -> std::path::PathBuf {
        let p = dir.join("t.tessera");
        let mut z = zip::ZipWriter::new(std::fs::File::create(&p).unwrap());
        for (n, b) in files { z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap(); z.write_all(b).unwrap(); }
        z.finish().unwrap();
        p
    }

    #[test]
    fn eight_distinct_builtin_themes() {
        let v = builtin();
        assert!(v.len() >= 8);
        for t in &v { t.validate().unwrap(); assert!(t.widgets.len() >= 3, "{}", t.id); }
        let distinct = |f: fn(&Theme) -> String| { let mut x: Vec<_> = v.iter().map(f).collect(); x.sort(); x.dedup(); x.len() };
        assert_eq!(distinct(|t| t.colors.accent.clone()), v.len());
        assert_eq!(distinct(|t| format!("{:?}", t.wallpaper)), v.len());
        assert_eq!(distinct(|t| format!("{:?}", t.surface)), v.len());
        assert_eq!(distinct(|t| format!("{:?}", t.dock)), v.len());
        assert_eq!(distinct(|t| format!("{:?}", t.widgets)), v.len());
    }

    #[test]
    fn presets_fit_small_and_large_screens() {
        for t in builtin() { for (w, h) in [(1280.0, 720.0), (3840.0, 2160.0)] {
            for p in place(&t.widgets, w, h) { assert!(p.x >= 0.0 && p.x + p.w <= w && p.y >= 0.0 && p.y + p.h <= h, "{} {:?}", t.id, p); }
        } }
    }

    #[test]
    fn export_then_import_round_trips_with_wallpaper() {
        let d = tempfile::tempdir().unwrap();
        let st = AppState::for_tests(d.path());
        let img = d.path().join("w.png");
        image::RgbImage::from_pixel(64, 32, image::Rgb([10, 20, 30])).save(&img).unwrap();
        let item = wallpaper::import(&st, &img).unwrap();
        assert_eq!((item.width, item.height), (64, 32));
        let mut t = builtin().remove(1);
        t.name = "Mine".into();
        t.wallpaper = Source::Library { id: item.id.clone() };
        t.dock.items.push(DockItem { id: "a".into(), name: "calc".into(), kind: crate::dock::DockKind::App, target: "calc".into(), icon: None });
        let t = save(&st.store, t).unwrap();
        let f = d.path().join("mine.tessera");
        export(&st, &t.id, &f).unwrap();
        let back = import(&st, &f).unwrap();
        assert_ne!(back.id, t.id);
        assert_eq!(back.widgets, t.widgets);
        assert!(back.dock.items.is_empty(), "local shortcuts are not shared");
        let Source::Library { id } = back.wallpaper else { panic!() };
        assert!(st.store.find::<LibraryItem>(&id).unwrap().is_some());
    }

    #[test]
    fn hostile_archives_are_refused() {
        let d = tempfile::tempdir().unwrap();
        let st = AppState::for_tests(d.path());
        let good = serde_json::to_vec(&builtin()[0]).unwrap();
        assert!(import(&st, &zip_with(d.path(), &[("theme.json", &good), ("../../evil.dll", b"x")])).is_err());
        assert!(import(&st, &zip_with(d.path(), &[("theme.json", &good), ("run.ps1", b"x")])).is_err());
        let mut t = builtin().remove(0);
        t.wallpaper = Source::Library { id: "w.png".into() };
        let j = serde_json::to_vec(&t).unwrap();
        assert!(import(&st, &zip_with(d.path(), &[("theme.json", &j), ("assets/w.png", b"MZ not an image")])).is_err());
        let mut t = builtin().remove(0);
        t.colors.accent = "red;background:url(//evil)".into();
        assert!(import(&st, &zip_with(d.path(), &[("theme.json", &serde_json::to_vec(&t).unwrap())])).is_err());
        assert!(import(&st, &zip_with(d.path(), &[("theme.json", &good)])).is_ok());
    }
}
