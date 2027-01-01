use super::{blocking, State};
use crate::{desktop::{self, MonitorInfo, Region}, dock::{self, DockItem, DockKind, DockLayout, OpenApp}, error::{Error, Result}, events, platform, security, widgets::{Layout, Widget, WidgetKind}, AppState};
use serde_json::{json, Value};
use std::path::Path;
use tauri::{AppHandle, Manager, WebviewWindow};

#[tauri::command]
pub fn monitors_get(st: State) -> Vec<MonitorInfo> { st.monitors() }
#[tauri::command]
pub fn region_set(window: WebviewWindow, rects: Option<Vec<Region>>) -> Result<()> { desktop::set_region(&window, rects) }

fn widgets_changed(app: &AppHandle) { events::emit(app, events::WIDGETS, app.state::<AppState>().widgets.all()); desktop::sync(app); }

#[tauri::command]
pub fn widgets_get(st: State) -> Vec<Widget> { st.widgets.all() }
#[tauri::command]
pub fn widget_add(app: AppHandle, st: State, kind: WidgetKind, monitor: String, x: f64, y: f64, config: Value) -> Result<Widget> {
    let w = st.widgets.add(&st.store, kind, monitor, x, y, config)?; widgets_changed(&app); Ok(w)
}
#[tauri::command]
pub fn widget_update(app: AppHandle, st: State, widget: Widget) -> Result<Widget> { let w = st.widgets.update(&st.store, widget)?; widgets_changed(&app); Ok(w) }
#[tauri::command]
pub fn widget_remove(app: AppHandle, st: State, id: String) -> Result<()> { st.widgets.remove(&st.store, &id)?; widgets_changed(&app); Ok(()) }
#[tauri::command]
pub fn widget_restack(app: AppHandle, st: State, id: String, front: bool) -> Result<()> { st.widgets.restack(&st.store, &id, front)?; widgets_changed(&app); Ok(()) }

fn name_ok(n: &str) -> Result<String> {
    let n = n.trim();
    if n.is_empty() || n.chars().count() > 60 { Err(Error::msg("Give it a name of up to 60 characters")) } else { Ok(n.into()) }
}

#[tauri::command]
pub fn layouts_list(st: State) -> Result<Vec<Layout>> { st.store.list() }
#[tauri::command]
pub fn layout_save(st: State, name: String, id: Option<String>) -> Result<Layout> {
    let l = Layout { id: id.unwrap_or_else(crate::new_id), name: name_ok(&name)?, widgets: st.widgets.all(), created: chrono::Utc::now().timestamp_millis() };
    st.store.put(&l)?;
    Ok(l)
}
#[tauri::command]
pub fn layout_load(app: AppHandle, st: State, id: String) -> Result<()> {
    let l = st.store.find::<Layout>(&id)?.ok_or_else(|| Error::msg("That layout no longer exists"))?;
    st.widgets.replace(&st.store, l.widgets)?;
    widgets_changed(&app);
    Ok(())
}
#[tauri::command]
pub fn layout_delete(st: State, id: String) -> Result<()> { st.store.delete::<Layout>(&id) }

// ── Dock ──

fn dock_changed(app: &AppHandle) { events::emit(app, events::DOCK, app.state::<AppState>().dock.all()); }

#[tauri::command]
pub fn dock_get(st: State) -> Vec<DockItem> { st.dock.all() }
#[tauri::command]
pub fn dock_set(app: AppHandle, st: State, items: Vec<DockItem>) -> Result<()> { st.dock.replace(&st.store, items)?; dock_changed(&app); Ok(()) }

/// Extracts an icon once and caches it; a missing icon is not an error.
pub(super) fn cache_icon(st: &AppState, target: &str, is_app: bool) -> Option<String> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (target.to_lowercase(), is_app).hash(&mut h);
    let name = format!("{:016x}.png", h.finish());
    let path = st.dirs.icons().join(&name);
    if path.exists() { return Some(name); }
    std::fs::create_dir_all(st.dirs.icons()).ok()?;
    platform::shell::icon(target, is_app, 128).ok()?.save(&path).ok()?;
    Some(name)
}

fn push(app: &AppHandle, item: DockItem) -> Result<DockItem> {
    let st = app.state::<AppState>();
    let mut items = st.dock.all();
    if item.kind != DockKind::Separator && items.iter().any(|i| i.kind == item.kind && i.target.eq_ignore_ascii_case(&item.target)) { return Err(Error::msg(format!("{} is already in the dock", item.name))); }
    items.push(item.clone());
    st.dock.replace(&st.store, items)?;
    dock_changed(app);
    Ok(item)
}

#[tauri::command]
pub async fn dock_add_path(app: AppHandle, path: String) -> Result<DockItem> {
    blocking(move || {
        let p = security::existing(Path::new(&path))?;
        let name = p.file_stem().or(p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.clone());
        let icon = cache_icon(&app.state::<AppState>(), &path, false);
        push(&app, DockItem { id: crate::new_id(), name, kind: DockKind::Path, target: path, icon })
    }).await
}
#[tauri::command]
pub async fn dock_add_app(app: AppHandle, id: String, name: String) -> Result<DockItem> {
    blocking(move || {
        let icon = cache_icon(&app.state::<AppState>(), &id, true);
        push(&app, DockItem { id: crate::new_id(), name, kind: DockKind::App, target: id, icon })
    }).await
}
#[tauri::command]
pub async fn dock_set_icon(app: AppHandle, id: String, path: String) -> Result<()> {
    blocking(move || {
        let st = app.state::<AppState>();
        let (ty, _) = security::check_media(Path::new(&path))?;
        if ty == security::MediaType::Video { return Err(Error::msg("Choose an image")); }
        // Re-encoding drops anything hidden in the original file.
        let img = image::ImageReader::open(&path)?.with_guessed_format()?.decode()?.thumbnail(192, 192);
        std::fs::create_dir_all(st.dirs.icons())?;
        let name = format!("{}.png", crate::new_id());
        img.save(st.dirs.icons().join(&name))?;
        let mut items = st.dock.all();
        items.iter_mut().find(|i| i.id == id).ok_or_else(|| Error::msg("That item is no longer in the dock"))?.icon = Some(name);
        st.dock.replace(&st.store, items)?;
        dock_changed(&app);
        Ok(())
    }).await
}
/// Switches to the app if it is already open, otherwise starts it.
#[tauri::command]
pub async fn dock_launch(app: AppHandle, id: String, new_window: bool) -> Result<()> {
    blocking(move || {
        let i = app.state::<AppState>().dock.all().into_iter().find(|i| i.id == id).ok_or_else(|| Error::msg("That item is no longer in the dock"))?;
        if !new_window {
            let program = dock::details(i.kind, &i.target).and_then(|d| d.program);
            let open: Vec<isize> = desktop::app_windows(&app).iter().filter(|w| dock::matches(&i, program.as_deref(), w)).map(|w| w.handle).collect();
            if platform::shell::activate(&open) { return Ok(()); }
        }
        dock::launch(&i)
    }).await
}
/// Apps with open windows, grouped the way the dock shows them.
#[tauri::command]
pub async fn dock_open_apps(app: AppHandle) -> Result<Vec<OpenApp>> {
    blocking(move || {
        let st = app.state::<AppState>();
        let mut g = dock::group(&st.dock.all(), &desktop::app_windows(&app), dock::details);
        for a in g.iter_mut().filter(|a| a.item.is_none()) { a.icon = cache_icon(&st, &a.target, a.kind == DockKind::App); }
        Ok(g)
    }).await
}
#[tauri::command]
pub async fn windows_activate(app: AppHandle, handles: Vec<i64>) -> Result<()> {
    blocking(move || {
        // Only windows the dock can list; handles are reused by Windows after closing.
        let open: Vec<isize> = desktop::app_windows(&app).into_iter().map(|w| w.handle).filter(|h| handles.contains(&(*h as i64))).collect();
        if platform::shell::activate(&open) { Ok(()) } else { Err(Error::msg("That window has closed")) }
    }).await
}
#[tauri::command]
pub async fn window_close(app: AppHandle, handle: i64) -> Result<()> {
    blocking(move || if desktop::app_windows(&app).iter().any(|w| w.handle as i64 == handle) { platform::shell::close(handle as isize) } else { Ok(()) }).await
}
/// The dock page reports where its bar rests, so the watcher knows what "covered" means.
#[tauri::command]
pub fn dock_bar_set(window: WebviewWindow, st: State, bar: Region) -> Result<()> {
    if window.label() != "dock" { return Err(Error::msg("Only the dock can do that")); }
    let (p, s) = (window.outer_position()?, window.scale_factor()?);
    *st.dock_bar.lock().unwrap_or_else(|p| p.into_inner()) = Some(platform::Rect { x: p.x + (bar.x * s) as i32, y: p.y + (bar.y * s) as i32, w: (bar.w * s) as i32, h: (bar.h * s) as i32 });
    Ok(())
}
#[tauri::command]
pub fn dock_covered(st: State) -> bool { st.dock_covered.load(std::sync::atomic::Ordering::Relaxed) }
/// Opens Start, quick settings or notifications, or lends the taskbar back for its tray icons.
#[tauri::command]
pub async fn shell_open(app: AppHandle, what: platform::ShellKey) -> Result<()> {
    blocking(move || {
        if what == platform::ShellKey::Tray {
            *app.state::<AppState>().taskbar_peek.lock().unwrap_or_else(|p| p.into_inner()) = Some(std::time::Instant::now());
            platform::taskbar::show();
            std::thread::sleep(std::time::Duration::from_millis(120));
        }
        platform::shell::press(what)
    }).await
}
#[tauri::command]
pub fn dock_layouts_list(st: State) -> Result<Vec<DockLayout>> { st.store.list() }
#[tauri::command]
pub fn dock_layout_save(st: State, name: String) -> Result<DockLayout> {
    let l = DockLayout { id: crate::new_id(), name: name_ok(&name)?, items: st.dock.all(), settings: st.config.get().dock };
    st.store.put(&l)?;
    Ok(l)
}
#[tauri::command]
pub async fn dock_layout_load(app: AppHandle, id: String) -> Result<()> {
    blocking(move || {
        let st = app.state::<AppState>();
        let l = st.store.find::<DockLayout>(&id)?.ok_or_else(|| Error::msg("That dock layout no longer exists"))?;
        st.dock.replace(&st.store, l.items)?;
        super::config::apply(&app, json!({ "dock": l.settings }))?;
        dock_changed(&app);
        Ok(())
    }).await
}
#[tauri::command]
pub fn dock_layout_delete(st: State, id: String) -> Result<()> { st.store.delete::<DockLayout>(&id) }

/// Remembers where the media window was dragged to.
#[tauri::command]
pub async fn media_moved(app: AppHandle, window: WebviewWindow) -> Result<()> {
    let p = window.outer_position()?;
    blocking(move || super::config::apply(&app, json!({"media": {"x": p.x, "y": p.y}})).map(|_| ())).await
}
