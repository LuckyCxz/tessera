//! The IPC surface. Commands stay thin: validate, call a module, announce the change.
//! Keep names in step with `src/types/commands.ts`.
pub mod config;
mod content;
mod desktop;
mod files;
mod productivity;
pub mod system;

use crate::{error::{Error, Result}, AppState};
pub(crate) type State<'a> = tauri::State<'a, AppState>;

/// Runs blocking work off the async runtime.
pub(crate) async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tokio::task::spawn_blocking(f).await.map_err(|_| Error::msg("That operation crashed. Nothing else was affected."))?
}

pub fn handler() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        config::settings_get, config::settings_update, config::settings_reset, config::backup_create, config::backup_restore, config::app_info, config::module_restart, config::secret_set, config::secret_exists,
        config::open_data_folder, config::restore_windows_wallpaper, config::open_main, config::uninstall_cleanup, config::update_get, config::update_check, config::update_install, config::update_dismiss, config::app_quit, config::hotkey_error,
        desktop::monitors_get, desktop::region_set, desktop::widgets_get, desktop::widget_add, desktop::widget_update, desktop::widget_remove, desktop::widget_restack,
        desktop::layouts_list, desktop::layout_save, desktop::layout_load, desktop::layout_delete,
        desktop::dock_get, desktop::dock_set, desktop::dock_add_path, desktop::dock_add_app, desktop::dock_set_icon, desktop::dock_launch, desktop::dock_open_apps, desktop::windows_activate, desktop::window_close, desktop::dock_bar_set, desktop::dock_covered, desktop::shell_open, desktop::dock_layouts_list, desktop::dock_layout_save, desktop::dock_layout_load, desktop::dock_layout_delete, desktop::media_moved,
        content::themes_list, content::theme_active, content::theme_apply, content::theme_save, content::theme_delete, content::theme_export, content::theme_import,
        content::wallpapers_list, content::wallpaper_import, content::wallpaper_delete, content::wallpaper_assignments, content::wallpaper_assign, content::wallpaper_resolve, content::wallpaper_hidden, content::playback_get, content::playback_toggle,
        content::playlists_list, content::playlist_save, content::playlist_delete, content::schedules_list, content::schedule_save, content::schedule_delete,
        content::projects_list, content::project_save, content::project_delete, content::collections_list, content::collection_save, content::collection_delete, content::asset_import, content::asset_import_bytes, content::asset_dir, content::creative_export,
        productivity::tasks_list, productivity::task_save, productivity::task_delete, productivity::reminders_list, productivity::reminder_save, productivity::reminder_delete,
        productivity::habits_list, productivity::habit_save, productivity::habit_delete, productivity::notes_list, productivity::note_save, productivity::note_delete,
        productivity::countdowns_list, productivity::countdown_save, productivity::countdown_delete, productivity::weather_get, productivity::weather_places,
        files::apps_list, files::app_launch, files::app_icon, files::file_open, files::file_reveal, files::files_search, files::files_recent, files::index_status, files::index_rebuild, files::clips_list, files::clip_copy, files::clip_pin, files::clip_delete, files::clips_clear, files::palette_toggle,
        system::system_stats, system::system_disks, system::system_gpus, system::volume_get, system::volume_set, system::mute_set, system::brightness_get, system::brightness_set, system::radios_get, system::radio_set, system::power_action,
        system::media_get, system::media_control, system::media_lyrics, system::gaming_get, system::gaming_force, system::notifications_request, system::notices_get, system::notice_open, system::notices_clear, system::notice_test,
    ]
}
