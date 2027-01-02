//! Owns every window outside the main one. Callers never touch windows
//! directly: they change state and call `sync`, and one task reconciles the
//! windows that exist with the windows that should exist.
use crate::{error::{Error, Result}, events, gaming, platform::{self, AppWindow, Rect}, wallpaper, AppState};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, time::Duration};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use ts_rs::TS;

#[derive(Clone, Debug, PartialEq, Serialize, TS)] #[ts(export)]
pub struct MonitorInfo { pub id: String, /** 1-based, left to right */ pub number: u32, /** physical pixels */ pub x: i32, pub y: i32, pub width: f64, pub height: f64, pub scale: f64, pub primary: bool, /** usable area, excluding the taskbar */ pub work: WorkArea }
#[derive(Clone, Copy, Debug, PartialEq, Serialize, TS)] #[ts(export)]
pub struct WorkArea { pub x: i32, pub y: i32, pub width: f64, pub height: f64 }

/// Logical pixels inside a window.
#[derive(Clone, Copy, Debug, Deserialize, TS)] #[ts(export)]
pub struct Region { pub x: f64, pub y: f64, pub w: f64, pub h: f64 }

#[derive(Clone, Copy, Debug, PartialEq)]
enum Role { Surface, Wallpaper, Dock, Media, Overlay, Palette }

#[derive(Clone, Debug, PartialEq)]
struct Spec { role: Role, url: String, rect: Rect, visible: bool, /** sits on the desktop, below every app */ low: bool }

pub fn monitors(app: &AppHandle) -> Vec<MonitorInfo> {
    let primary = app.primary_monitor().ok().flatten().map(|m| *m.position());
    let mut v: Vec<MonitorInfo> = app.available_monitors().unwrap_or_default().iter().enumerate().map(|(i, m)| {
        let (p, s, w) = (m.position(), m.size(), m.work_area());
        MonitorInfo {
            id: m.name().cloned().unwrap_or_else(|| format!("monitor-{i}")), number: 0, x: p.x, y: p.y, width: s.width as f64, height: s.height as f64,
            scale: m.scale_factor(), primary: primary == Some(*p),
            work: WorkArea { x: w.position.x, y: w.position.y, width: w.size.width as f64, height: w.size.height as f64 },
        }
    }).collect();
    v.sort_by_key(|m| (m.x, m.y));
    for (i, m) in v.iter_mut().enumerate() { m.number = i as u32 + 1; }
    if !v.is_empty() && !v.iter().any(|m| m.primary) { v[0].primary = true; }
    v
}

fn slug(id: &str) -> String { id.chars().filter(|c| c.is_ascii_alphanumeric()).collect() }
fn encode(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }

/// Windows that belong on a taskbar. Of Tessera's own windows only the main one
/// does: otherwise the dock would list itself and count as covering itself.
pub fn app_windows(app: &AppHandle) -> Vec<AppWindow> {
    let own: Vec<isize> = app.webview_windows().iter().filter(|(l, _)| l.as_str() != "main").map(|(_, w)| hwnd(w)).collect();
    platform::shell::windows().into_iter().filter(|w| !own.contains(&w.handle)).collect()
}

/// Ask for a reconcile soon. Cheap, and safe to call from any thread.
pub fn sync(app: &AppHandle) { app.state::<AppState>().desktop_dirty.notify_one(); }

pub async fn run(app: AppHandle) -> Result<()> {
    loop {
        app.state::<AppState>().desktop_dirty.notified().await;
        // Settings sliders and display changes arrive in bursts.
        tokio::time::sleep(Duration::from_millis(60)).await;
        let a = app.clone();
        tokio::task::spawn_blocking(move || reconcile(&a)).await.map_err(|_| Error::msg("window manager crashed"))?;
    }
}

pub fn refresh_monitors(app: &AppHandle) {
    let now = monitors(app);
    let st = app.state::<AppState>();
    let changed = { let mut m = st.monitors.lock().unwrap_or_else(|p| p.into_inner()); let c = *m != now; *m = now.clone(); c };
    if changed { events::emit(app, events::MONITORS, now); }
}

fn plan(st: &AppState, live: &[String]) -> BTreeMap<String, Spec> {
    let c = st.config.get();
    let mons = st.monitors();
    let game = gaming::active(st);
    let mut out = BTreeMap::new();
    let full = |m: &MonitorInfo| Rect { x: m.x, y: m.y, w: m.width as i32, h: m.height as i32 };
    let Some(primary) = mons.iter().find(|m| m.primary) else { return out };

    if c.modules.widgets {
        let all = st.widgets.all();
        for m in &mons {
            let used = all.iter().any(|w| w.monitor == m.id || (m.primary && !mons.iter().any(|x| x.id == w.monitor)));
            if used {
                out.insert(format!("surface-{}", slug(&m.id)), Spec { low: false, role: Role::Surface, url: format!("index.html?view=surface&monitor={}", encode(&m.id)), rect: full(m), visible: !(game && c.gaming.hide_widgets) });
            }
        }
    }
    for m in mons.iter().filter(|m| live.contains(&m.id)) {
        out.insert(format!("wallpaper-{}", slug(&m.id)), Spec { low: false, role: Role::Wallpaper, url: format!("index.html?view=wallpaper&monitor={}", encode(&m.id)), rect: full(m), visible: true });
    }
    if c.modules.dock {
        let m = mons.iter().find(|m| m.id == c.dock.monitor).unwrap_or(primary);
        out.insert("dock".into(), Spec { role: Role::Dock, low: c.dock.layer == "desktop", url: "index.html?view=dock".into(), rect: dock_rect(m, &c.dock), visible: !(game && c.gaming.hide_dock) });
    }
    if c.modules.media {
        let playing = st.media.lock().unwrap_or_else(|p| p.into_inner()).available;
        let s = primary.scale;
        let (w, h) = if c.media.mode == "expanded" { (360.0, 520.0) } else { (380.0, 112.0) };
        let (w, h) = ((w * s) as i32, (h * s) as i32);
        let wa = primary.work;
        // Saved positions are physical; drop ones that are no longer on any monitor.
        let on_screen = mons.iter().any(|m| c.media.x >= m.x as f64 && c.media.y >= m.y as f64 && c.media.x < m.x as f64 + m.width - 40.0 && c.media.y < m.y as f64 + m.height - 40.0);
        let (x, y) = if (c.media.x, c.media.y) != (-1.0, -1.0) && on_screen { (c.media.x as i32, c.media.y as i32) } else { (wa.x + wa.width as i32 - w - 24, wa.y + wa.height as i32 - h - 24) };
        out.insert("media".into(), Spec { low: false, role: Role::Media, url: "index.html?view=media".into(), rect: Rect { x, y, w, h }, visible: (playing || !c.media.hide_when_idle) && !(game && c.gaming.hide_overlay) });
    }
    if c.modules.overlay {
        let (s, wa) = (primary.scale, primary.work);
        // Room for the opened notch. Only the part its page reports is solid.
        let k = c.overlay.size * c.appearance.scale;
        let (w, h) = (((500.0 * k * s) as i32).min(wa.width as i32), (((320.0 * k + c.overlay.margin) * s) as i32).min(wa.height as i32));
        let x = match c.overlay.position.as_str() { "left" => wa.x, "right" => wa.x + wa.width as i32 - w, _ => wa.x + (wa.width as i32 - w) / 2 };
        out.insert("overlay".into(), Spec { low: false, role: Role::Overlay, url: "index.html?view=overlay".into(), rect: Rect { x, y: wa.y, w, h }, visible: !(game && c.gaming.hide_overlay) });
    }
    out
}

/// A strip along one edge, tall enough for magnified icons and their labels.
pub fn dock_rect(m: &MonitorInfo, d: &crate::configuration::DockSettings) -> Rect {
    let depth = ((d.icon_size * d.magnification + 24.0 + d.margin + 220.0) * m.scale) as i32;
    let w = m.work;
    let (ww, wh) = (w.width as i32, w.height as i32);
    match d.position.as_str() {
        "top" => Rect { x: w.x, y: w.y, w: ww, h: depth },
        // Side docks need room for a label beside the icon.
        "left" => Rect { x: w.x, y: w.y, w: depth + (60.0 * m.scale) as i32, h: wh },
        "right" => { let d = depth + (60.0 * m.scale) as i32; Rect { x: w.x + ww - d, y: w.y, w: d, h: wh } }
        _ => Rect { x: w.x, y: w.y + wh - depth, w: ww, h: depth },
    }
}

fn reconcile(app: &AppHandle) {
    refresh_monitors(app);
    let st = app.state::<AppState>();
    // A music widget may have just been added. The listener is left running when
    // the last one goes, because it sleeps and cannot be woken to stop.
    if st.config.get().modules.widgets && st.widgets.need_media() { st.supervisor.start(app, "media", crate::media::run); }
    let live = wallpaper::apply(app).unwrap_or_else(|e| { log::error!("wallpaper: {e}"); vec![] });
    let want = plan(&st, &live);
    let managed = |l: &str| l.starts_with("surface-") || l.starts_with("wallpaper-") || ["dock", "media", "overlay"].contains(&l);
    let have: Vec<WebviewWindow> = app.webview_windows().into_values().filter(|w| managed(w.label())).collect();
    for w in &have {
        if !want.contains_key(w.label()) {
            st.placed.lock().unwrap_or_else(|p| p.into_inner()).remove(w.label());
            let _ = w.destroy();
        }
    }
    for (label, spec) in want {
        // One window failing must not stop the others.
        if let Err(e) = ensure(app, &label, &spec) { log::error!("window {label}: {e}"); st.window_errors.lock().unwrap_or_else(|p| p.into_inner()).insert(label, e.to_string()); }
        else { st.window_errors.lock().unwrap_or_else(|p| p.into_inner()).remove(&label); }
    }
    gaming::refresh(app);
}

fn ensure(app: &AppHandle, label: &str, s: &Spec) -> Result<()> {
    let st = app.state::<AppState>();
    let key = (s.rect.x, s.rect.y, s.rect.w, s.rect.h);
    // Moving between layers changes ownership and styles, so start fresh.
    if s.role == Role::Dock {
        let was = st.dock_low.swap(s.low, std::sync::atomic::Ordering::Relaxed);
        if was != s.low { if let Some(w) = app.get_webview_window(label) { w.destroy()?; std::thread::sleep(Duration::from_millis(150)); } }
    }
    let (w, fresh) = match app.get_webview_window(label) { Some(w) => (w, false), None => (build(app, label, s)?, true) };
    let moved = st.placed.lock().unwrap_or_else(|p| p.into_inner()).insert(label.into(), key) != Some(key);
    if s.role == Role::Wallpaper {
        if fresh || moved {
            w.set_size(PhysicalSize::new(s.rect.w as u32, s.rect.h as u32))?;
            let (h, r) = (hwnd(&w), s.rect);
            on_main(app, move || platform::window::behind_icons(h, r)).inspect_err(|_| { let _ = w.destroy(); })?;
        }
        return Ok(());
    }
    if fresh || moved {
        w.set_position(PhysicalPosition::new(s.rect.x, s.rect.y))?;
        w.set_size(PhysicalSize::new(s.rect.w as u32, s.rect.h as u32))?;
    }
    if fresh {
        let (h, role, low) = (hwnd(&w), s.role, s.low);
        on_main(app, move || {
            match role {
                Role::Surface => platform::window::pin_to_desktop(h)?,
                Role::Dock if low => platform::window::pin_to_desktop(h)?,
                Role::Palette => platform::window::tool_window(h, false)?,
                _ => platform::window::tool_window(h, true)?,
            }
            // Until the page reports its shape, only one pixel takes clicks.
            if matches!(role, Role::Surface | Role::Dock | Role::Overlay) { platform::window::set_region(h, Some(&[Rect { x: 0, y: 0, w: 1, h: 1 }]))?; }
            Ok(())
        })?;
    }
    if s.visible != w.is_visible()? { if s.visible { w.show()?; } else { w.hide()?; } }
    // Showing a window makes the window library write its own styles again, which
    // would put this one back in Alt+Tab and let it take focus.
    let (h, quiet) = (hwnd(&w), !(s.low || matches!(s.role, Role::Surface | Role::Palette)));
    on_main(app, move || platform::window::tool_window(h, quiet))?;
    Ok(())
}

fn build(app: &AppHandle, label: &str, s: &Spec) -> Result<WebviewWindow> {
    let top = !s.low && matches!(s.role, Role::Dock | Role::Media | Role::Overlay | Role::Palette);
    let b = WebviewWindowBuilder::new(app, label, WebviewUrl::App(s.url.clone().into()))
        .title("Tessera").decorations(false).transparent(s.role != Role::Wallpaper).shadow(false).resizable(false)
        .skip_taskbar(true).visible(false).focused(false).always_on_top(top).maximizable(false).minimizable(false);
    Ok(browser_args(b).build()?)
}

/// Every webview must use the same arguments because they share one browser
/// process. Occlusion tracking is off because it would freeze windows that
/// live behind the desktop icons. One page process serves every window, which
/// saves 15 to 30 MB for each window after the first. Networking runs inside the
/// browser process, which saved about 3 MB in the Bench workflow.
pub fn browser_args<'a>(b: WebviewWindowBuilder<'a, tauri::Wry, AppHandle>) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    let mut args = String::from("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required --process-per-site --enable-features=NetworkServiceInProcess2");
    // Only the copy built by the Bench workflow reads this. Releases never do.
    if option_env!("TESSERA_BENCH").is_some() {
        if let Ok(extra) = std::env::var("TESSERA_BENCH_ARGS") { args = format!("{args} {extra}"); }
    }
    b.additional_browser_args(&args)
}

#[cfg(windows)]
pub fn hwnd(w: &WebviewWindow) -> isize { w.hwnd().map(|h| h.0 as isize).unwrap_or(0) }
#[cfg(not(windows))]
pub fn hwnd(_: &WebviewWindow) -> isize { 0 }

/// Window styles and subclasses must be changed on the thread that owns the window.
fn on_main<T: Send + 'static>(app: &AppHandle, f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || { let _ = tx.send(f()); })?;
    rx.recv_timeout(Duration::from_secs(5)).map_err(|_| Error::msg("The window did not respond"))?
}

/// Called by surface, dock and overlay pages to say which parts are solid.
pub fn set_region(w: &WebviewWindow, rects: Option<Vec<Region>>) -> Result<()> {
    if !(w.label().starts_with("surface-") || w.label() == "dock" || w.label() == "overlay") { return Err(Error::msg("This window has a fixed shape")); }
    let s = w.scale_factor()?;
    let rects = rects.map(|v| v.iter().take(200).map(|r| {
        let (x, y) = ((r.x * s).floor() as i32, (r.y * s).floor() as i32);
        Rect { x, y, w: ((r.x + r.w) * s).ceil() as i32 - x, h: ((r.y + r.h) * s).ceil() as i32 - y }
    }).collect::<Vec<_>>());
    platform::window::set_region(hwnd(w), rects.as_deref())
}

/// Shows the search palette on the monitor under the cursor, or hides it.
pub fn toggle_palette(app: &AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window("palette") { if w.is_visible()? { return Ok(w.hide()?); } }
    let st = app.state::<AppState>();
    let mons = st.monitors();
    let at = app.cursor_position().ok();
    let m = at.and_then(|p| mons.iter().find(|m| p.x >= m.x as f64 && p.y >= m.y as f64 && p.x < m.x as f64 + m.width && p.y < m.y as f64 + m.height))
        .or_else(|| mons.iter().find(|m| m.primary)).ok_or_else(|| Error::msg("No display found"))?;
    let (w, h) = ((680.0 * m.scale) as i32, (460.0 * m.scale) as i32);
    let rect = Rect { x: m.x + (m.width as i32 - w) / 2, y: m.y + (m.height * 0.2) as i32, w, h };
    ensure(app, "palette", &Spec { low: false, role: Role::Palette, url: "index.html?view=palette".into(), rect, visible: true })?;
    if let Some(w) = app.get_webview_window("palette") { w.set_focus()?; }
    events::emit(app, events::PALETTE_SHOWN, ());
    Ok(())
}

pub fn open_main(app: &AppHandle, page: Option<&str>) -> Result<()> {
    let w = match app.get_webview_window("main") {
        Some(w) => w,
        None => {
            let b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Tessera").inner_size(1180.0, 760.0).min_inner_size(920.0, 600.0).center().decorations(false).transparent(true).shadow(true).visible(false);
            let w = browser_args(b).build()?;
            #[cfg(windows)]
            let _ = w.set_effects(tauri::window::EffectsBuilder::new().effect(tauri::window::Effect::Mica).build());
            w
        }
    };
    w.show()?;
    w.unminimize()?;
    w.set_focus()?;
    if let Some(p) = page { events::emit(app, events::NAVIGATE, p); }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::widgets::WidgetKind;

    fn mon(id: &str, x: i32, primary: bool, scale: f64) -> MonitorInfo {
        MonitorInfo { id: id.into(), number: 1, x, y: 0, width: 1920.0, height: 1080.0, scale, primary, work: WorkArea { x, y: 0, width: 1920.0, height: 1040.0 } }
    }

    #[test]
    fn plans_only_the_windows_that_are_needed() {
        let d = tempfile::tempdir().unwrap();
        let st = AppState::for_tests(d.path());
        *st.monitors.lock().unwrap() = vec![mon("A", 0, true, 1.0), mon("B", 1920, false, 1.5)];
        assert!(plan(&st, &[]).is_empty(), "nothing placed, nothing running");
        st.widgets.add(&st.store, WidgetKind::Clock, "B".into(), 0.0, 0.0, serde_json::Value::Null).unwrap();
        assert_eq!(plan(&st, &[]).keys().collect::<Vec<_>>(), ["surface-B"]);
        // Unplugging B moves its widgets to the primary display.
        st.monitors.lock().unwrap().pop();
        assert_eq!(plan(&st, &[]).keys().collect::<Vec<_>>(), ["surface-A"]);
        st.config.patch(&st.store, serde_json::json!({"modules": {"dock": true, "overlay": true}})).unwrap();
        st.gaming.lock().unwrap().active = true;
        let p = plan(&st, &["A".into()]);
        assert!(!p["dock"].visible && !p["overlay"].visible && !p["surface-A"].visible);
        assert!(p.contains_key("wallpaper-A"));
        st.gaming.lock().unwrap().active = false;
        assert!(plan(&st, &[])["surface-A"].visible, "restored after the game");
    }

    #[test]
    fn dock_hugs_its_edge_inside_the_work_area() {
        let m = mon("A", 100, true, 1.5);
        let mut d = crate::configuration::DockSettings::default();
        let r = dock_rect(&m, &d);
        assert_eq!((r.x, r.y + r.h, r.w), (100, 1040, 1920));
        d.position = "right".into();
        let r = dock_rect(&m, &d);
        assert_eq!((r.x + r.w, r.h), (2020, 1040));
    }
}
