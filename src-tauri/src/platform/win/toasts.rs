//! Reads notifications through the documented listener, which only works after
//! the user allows it in Windows privacy settings.
use crate::{error::{Error, Result}, platform::Toast};
use rusqlite::{Connection, OpenFlags};
use std::{path::PathBuf, process::Command, time::Duration};
use windows::{UI::Notifications::{Management::{UserNotificationListener as L, UserNotificationListenerAccessStatus as S}, KnownNotificationBindings, NotificationKinds}, Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY}};

pub fn request_access() -> Result<bool> { Ok(L::Current()?.RequestAccessAsync()?.join()? == S::Allowed) }

pub fn list() -> Result<Vec<Toast>> {
    let all = L::Current()?.GetNotificationsAsync(NotificationKinds::Toast)?.join()?;
    let mut out = vec![];
    for n in all {
        let info = n.AppInfo();
        let app = info.as_ref().ok().and_then(|a| a.DisplayInfo().and_then(|d| d.DisplayName()).ok()).map(|s| s.to_string()).unwrap_or_default();
        let app_id = info.as_ref().ok().and_then(|a| a.AppUserModelId().ok()).map(|s| s.to_string()).unwrap_or_default();
        let texts: Vec<String> = (|| -> windows::core::Result<Vec<String>> {
            let b = n.Notification()?.Visual()?.GetBinding(&KnownNotificationBindings::ToastGeneric()?)?;
            Ok(b.GetTextElements()?.into_iter().filter_map(|t| t.Text().ok().map(|s| s.to_string())).collect())
        })().unwrap_or_default();
        let mut t = texts.into_iter();
        out.push(Toast { id: n.Id()?, app, app_id, title: t.next().unwrap_or_default(), body: t.collect::<Vec<_>>().join(" ") });
    }
    Ok(out)
}

fn local() -> Result<PathBuf> { std::env::var_os("LOCALAPPDATA").map(PathBuf::from).ok_or_else(|| Error::msg("Windows did not say where app data is kept")) }

/// One app's latest notifications as Windows stored them, newest first. The
/// listener leaves out where a click leads, and this undocumented database is
/// the only place that has it. Opened read-only, for one app at a time.
pub fn raw(app_id: &str) -> Result<Vec<String>> {
    let db = Connection::open_with_flags(local()?.join(r"Microsoft\Windows\Notifications\wpndatabase.db"), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(Duration::from_millis(500))?;
    let mut q = db.prepare("SELECT n.Payload FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE h.PrimaryId = ?1 AND n.Type = 'toast' ORDER BY n.ArrivalTime DESC LIMIT 20")?;
    let rows = q.query_map([app_id], |r| Ok(match r.get_ref(0)? {
        rusqlite::types::ValueRef::Text(b) | rusqlite::types::ValueRef::Blob(b) => String::from_utf8_lossy(b).into_owned(),
        _ => String::new(),
    }))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Opens a chat the way Discord's own links do. `path` holds ids only.
pub fn open_chat(app_id: &str, path: &str) -> Result<()> {
    let name = app_id.rsplit('.').next().filter(|n| ["Discord", "DiscordPTB", "DiscordCanary"].contains(n)).ok_or_else(|| Error::msg("This version of Discord is not supported"))?;
    let exe = local()?.join(name).join(format!("{name}.exe"));
    if !exe.is_file() { return super::shell::launch_app(app_id); }
    // The click came to us, so Discord needs our leave to come to the front.
    let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    Command::new(exe).args(["--url", "--", &format!("discord://-/channels/{path}")]).spawn()?;
    Ok(())
}
