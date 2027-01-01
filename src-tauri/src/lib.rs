//! Tessera: desktop customization for Windows. See ARCHITECTURE.md.
mod commands;
mod configuration;
mod creative;
mod desktop;
mod dock;
mod error;
mod events;
mod files;
mod gaming;
mod logging;
mod media;
mod notifications;
mod platform;
mod productivity;
mod security;
mod services;
mod state;
mod storage;
mod system;
mod themes;
mod updates;
mod wallpaper;
mod widgets;

pub use error::Error;
pub use state::AppState;

use platform::OsEvent;
use tauri::{menu::{MenuBuilder, MenuItemBuilder}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}, AppHandle, Manager, RunEvent, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

pub fn new_id() -> String { uuid::Uuid::new_v4().simple().to_string() }

pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    if let [_, flag, pid, state] = &args[..] {
        if flag == "--taskbar-guard" { return platform::taskbar::run_guard(pid.parse().unwrap_or(0), state.parse().unwrap_or(0)); }
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| { let _ = spawn_open(app, None); }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(|app, _, e| {
            if e.state() == ShortcutState::Pressed { toggle_palette(app); }
        }).build())
        .invoke_handler(commands::handler())
        .setup(|app| {
            let h = app.handle().clone();
            let dir = app.path().app_local_data_dir()?;
            logging::init(&dir);
            app.manage(AppState::open(&dir)?);
            desktop::refresh_monitors(&h);
            let icon = dir.join("notification.png");
            let _ = std::fs::write(&icon, include_bytes!("../icons/128x128.png"));
            if let Err(e) = platform::startup::register_identity(&app.config().identifier, &icon) { log::warn!("notification identity: {e}"); }
            if let Err(e) = updates::init(&h) { log::warn!("updates: {e}"); }
            tray(&h)?;
            if let Err(e) = register_hotkey(&h, &h.state::<AppState>().config.get().general.launcher_hotkey) { log::warn!("hotkey: {e}"); }
            start_modules(&h);
            desktop::sync(&h);
            if !std::env::args().any(|a| a == "--minimized") { spawn_open(&h, None); }
            Ok(())
        })
        .on_window_event(|w, e| {
            let st = w.state::<AppState>();
            match e {
                WindowEvent::CloseRequested { .. } if w.label() == "main" && !st.config.get().general.close_to_tray => w.app_handle().exit(0),
                WindowEvent::Focused(false) if w.label() == "palette" => { let _ = w.hide(); }
                WindowEvent::ScaleFactorChanged { .. } => desktop::sync(w.app_handle()),
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .expect("Tessera could not start");
    app.run(|app, e| match e {
        // Closing the last window keeps the app in the tray; `exit(0)` carries a code.
        RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
        RunEvent::Exit => if let Some(st) = app.try_state::<AppState>() {
            st.index_stop.store(true, std::sync::atomic::Ordering::Relaxed);
            st.supervisor.stop_all();
            dock::restore_taskbar(&st);
        },
        _ => {}
    });
}

/// Creating a window from inside an event handler can deadlock WebView2, so
/// it always happens on a worker thread.
pub(crate) fn spawn_open(app: &AppHandle, page: Option<String>) {
    let app = app.clone();
    std::thread::spawn(move || if let Err(e) = desktop::open_main(&app, page.as_deref()) { log::error!("main window: {e}"); });
}
pub(crate) fn toggle_palette(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || if let Err(e) = desktop::toggle_palette(&app) { log::error!("search: {e}"); });
}

pub(crate) fn register_hotkey(app: &AppHandle, keys: &str) -> error::Result<()> {
    let g = app.global_shortcut();
    let _ = g.unregister_all();
    let r = if keys.trim().is_empty() { Ok(()) } else { g.register(keys).map_err(|_| Error::msg(format!("{keys} can't be used. Another app may already have it."))) };
    *app.state::<AppState>().hotkey_error.lock().unwrap_or_else(|p| p.into_inner()) = r.as_ref().err().map(|e| e.to_string());
    r
}

/// Starts modules that are enabled and stops those that are not.
pub(crate) fn start_modules(app: &AppHandle) {
    let st = app.state::<AppState>();
    let c = st.config.get();
    let s = &st.supervisor;
    s.start(app, "windows", desktop::run);
    s.start(app, "events", system_events);
    s.start(app, "reminders", productivity::run);
    s.start(app, "updates", updates::run);
    macro_rules! module { ($on:expr, $name:literal, $f:path) => { if $on { s.start(app, $name, $f) } else { s.stop(app, $name) } }; }
    module!(c.modules.wallpaper, "wallpaper", wallpaper::run);
    module!(c.modules.media || c.modules.overlay || (c.modules.widgets && st.widgets.need_media()), "media", media::run);
    module!(c.modules.overlay && c.overlay.windows_notifications, "notifications", notifications::run);
    module!(c.modules.gaming || c.modules.wallpaper, "gaming", gaming::run);
    module!(c.modules.dock && c.dock.layer == "slide", "dock", dock::watch);
    if c.modules.dock && c.taskbar.hide { s.start(app, "taskbar", dock::replace_taskbar) } else { s.stop(app, "taskbar"); dock::restore_taskbar(&st); }
    if !c.modules.files { st.index_stop.store(true, std::sync::atomic::Ordering::Relaxed); }
    module!(c.modules.files, "files", files::run);
}

async fn system_events(app: AppHandle) -> error::Result<()> {
    services::thread("events", move || platform::messages::run(move |e| match e {
        OsEvent::Clipboard => files::on_clipboard(&app),
        OsEvent::Display => desktop::sync(&app),
        OsEvent::Suspend => log::info!("sleeping"),
        OsEvent::Resume => {
            log::info!("resumed");
            let st = app.state::<AppState>();
            st.reminders_changed.notify_one();
            st.wallpaper_changed.notify_one();
            desktop::sync(&app);
        }
        // Explorer restarting destroys its child windows, including ours.
        OsEvent::ExplorerRestarted => {
            for (l, w) in app.webview_windows() { if l.starts_with("wallpaper-") || l.starts_with("surface-") { let _ = w.destroy(); } }
            app.state::<AppState>().placed.lock().unwrap_or_else(|p| p.into_inner()).clear();
            desktop::sync(&app);
        }
    })).await
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, t: &str| MenuItemBuilder::with_id(id, t).build(app);
    let menu = MenuBuilder::new(app)
        .item(&item("open", "Open Tessera")?).item(&item("search", "Search")?).separator()
        .item(&item("lock", "Lock or unlock widgets")?).item(&item("pause", "Pause or resume wallpapers")?).item(&item("game", "Gaming mode on or off")?).separator()
        .item(&item("quit", "Quit")?).build()?;
    let mut t = TrayIconBuilder::with_id("tray").tooltip("Tessera").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(|app, e| {
            let st = app.state::<AppState>();
            match e.id().as_ref() {
                "open" => spawn_open(app, None),
                "search" => toggle_palette(app),
                "lock" => { let v = !st.config.get().widgets.locked; if let Err(e) = commands::config::apply(app, serde_json::json!({"widgets": {"locked": v}})) { log::error!("{e}"); } }
                "pause" => { { let mut p = st.user_paused.lock().unwrap_or_else(|p| p.into_inner()); *p = !*p; } gaming::refresh(app); }
                "game" => commands::system::force_gaming(app, None),
                "quit" => app.exit(0),
                _ => {}
            }
        })
        .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { spawn_open(t.app_handle(), None); });
    if let Some(i) = app.default_window_icon() { t = t.icon(i.clone()); }
    t.build(app)?;
    Ok(())
}
