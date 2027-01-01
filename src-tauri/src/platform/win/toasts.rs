//! Reads notifications through the documented listener, which only works after
//! the user allows it in Windows privacy settings.
use crate::{error::Result, platform::Toast};
use windows::UI::Notifications::{Management::{UserNotificationListener as L, UserNotificationListenerAccessStatus as S}, KnownNotificationBindings, NotificationKinds};

pub fn request_access() -> Result<bool> { Ok(L::Current()?.RequestAccessAsync()?.join()? == S::Allowed) }

pub fn list() -> Result<Vec<Toast>> {
    let all = L::Current()?.GetNotificationsAsync(NotificationKinds::Toast)?.join()?;
    let mut out = vec![];
    for n in all {
        let app = n.AppInfo().and_then(|a| a.DisplayInfo()).and_then(|d| d.DisplayName()).map(|s| s.to_string()).unwrap_or_default();
        let texts: Vec<String> = (|| -> windows::core::Result<Vec<String>> {
            let b = n.Notification()?.Visual()?.GetBinding(&KnownNotificationBindings::ToastGeneric()?)?;
            Ok(b.GetTextElements()?.into_iter().filter_map(|t| t.Text().ok().map(|s| s.to_string())).collect())
        })().unwrap_or_default();
        let mut t = texts.into_iter();
        out.push(Toast { id: n.Id()?, app, title: t.next().unwrap_or_default(), body: t.collect::<Vec<_>>().join(" ") });
    }
    Ok(out)
}
