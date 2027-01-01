//! On-screen notices: our own reminders plus, if allowed, Windows notifications.
use crate::{configuration::OverlaySettings, error::{Error, Result}, events, platform, AppState};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, time::Duration};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)] #[serde(rename_all = "snake_case")] #[ts(export)]
pub enum Category { Calls, Messages, Email, Reminders, Other }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Notice { pub id: String, pub category: Category, pub app: String, pub title: String, pub body: String }

/// Windows has no "incoming call" signal for desktop apps, so calls are
/// recognised from the notification's app and wording. Best effort by nature.
pub fn classify(app: &str, text: &str) -> Category {
    let (a, t) = (app.to_lowercase(), text.to_lowercase());
    let any = |s: &str, l: &[&str]| l.iter().any(|x| s.contains(x));
    let talk = any(&a, &["whatsapp", "telegram", "discord", "slack", "teams", "messenger", "signal", "phone link", "skype", "viber", "zoom"]);
    if talk && any(&t, &["incoming call", "incoming voice", "incoming video", "is calling", "calling you", "anrop", "ringer deg", "bejövő hívás", "eingehender anruf", "appel entrant", "llamada entrante"]) { return Category::Calls; }
    if talk { return Category::Messages; }
    if any(&a, &["outlook", "mail", "thunderbird"]) { return Category::Email; }
    Category::Other
}

pub fn allowed(o: &OverlaySettings, c: Category) -> bool {
    match c { Category::Calls => o.calls, Category::Messages => o.messages, Category::Email => o.email, Category::Reminders => o.reminders, Category::Other => o.other }
}

/// Shows one of our own notices: in the overlay when it is on screen,
/// otherwise as a normal Windows notification.
pub fn local(app: &AppHandle, title: &str, body: &str) {
    let st = app.state::<AppState>();
    let c = st.config.get();
    let hidden = crate::gaming::active(&st) && c.gaming.hide_overlay;
    if c.modules.overlay && c.overlay.reminders && !hidden {
        events::emit(app, events::NOTICE, Notice { id: crate::new_id(), category: Category::Reminders, app: "Tessera".into(), title: title.into(), body: body.into() });
    } else if let Err(e) = app.notification().builder().title(title).body(body).show() { log::warn!("notification: {e}"); }
}

/// Windows only raises change events for packaged apps, so this checks every
/// two seconds, and only while the user has the feature switched on.
pub async fn run(app: AppHandle) -> Result<()> {
    let mut seen: Option<HashSet<u32>> = None;
    loop {
        let list = tokio::task::spawn_blocking(platform::toasts::list).await.map_err(|_| Error::msg("notification reader stopped"))??;
        let st = app.state::<AppState>();
        let o = st.config.get().overlay;
        // The first pass only learns what is already in the notification centre.
        if let Some(seen) = &seen {
            for t in list.iter().filter(|t| !seen.contains(&t.id) && t.app != "Tessera") {
                let category = classify(&t.app, &format!("{} {}", t.title, t.body));
                if allowed(&o, category) {
                    let hide = o.hide_content;
                    events::emit(&app, events::NOTICE, Notice {
                        id: format!("w{}", t.id), category, app: t.app.clone(),
                        title: if hide { "New notification".into() } else { t.title.clone() }, body: if hide { String::new() } else { t.body.clone() },
                    });
                }
            }
        }
        seen = Some(list.iter().map(|t| t.id).collect());
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn classification() {
        assert_eq!(classify("WhatsApp", "Anna Incoming voice call"), Category::Calls);
        assert_eq!(classify("WhatsApp", "Anna: call me later"), Category::Messages);
        assert_eq!(classify("Mail", "incoming call"), Category::Email);
        assert_eq!(classify("Steam", "x"), Category::Other);
    }
}
