//! On-screen notices: our own reminders plus, if allowed, Windows notifications.
//! Recent ones are kept in memory for the notch and are never written to disk.
use crate::{configuration::OverlaySettings, error::{Error, Result}, events, platform::{self, Toast}, AppState};
use serde::{Deserialize, Serialize};
use std::{collections::{HashSet, VecDeque}, time::Duration};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;
use ts_rs::TS;

const KEEP: usize = 30;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)] #[serde(rename_all = "snake_case")] #[ts(export)]
pub enum Category { Calls, Messages, Email, Reminders, Other }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Notice {
    pub id: String, pub category: Category, pub app: String, pub title: String, pub body: String,
    /** Unix milliseconds */ #[ts(type = "number")] pub at: i64,
    /** Whether clicking it leads somewhere */ pub can_open: bool,
}

/// Where a click on a notice leads.
#[derive(Clone, Debug, PartialEq)]
pub enum Target {
    None,
    /// The app that sent it, by its Windows app id
    App(String),
    /// A Discord chat, as "server/channel/message"
    Chat { app_id: String, path: String },
}

pub type Recent = VecDeque<(Notice, Target)>;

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

pub fn is_discord(app_id: &str) -> bool { app_id.starts_with("com.squirrel.Discord") }

/// Finds the chat in the notification Discord gave Windows. Only the ids are
/// kept and the link is rebuilt from them, so nothing else in it can be opened.
fn chat_path(xml: &str) -> Option<String> {
    const LINK: &str = "discord://-/channels/";
    let rest = &xml[xml.find(LINK)? + LINK.len()..];
    let end = rest.find(|c: char| !(c.is_ascii_digit() || matches!(c, '/' | '@' | 'm' | 'e'))).unwrap_or(rest.len());
    let parts: Vec<&str> = rest[..end].split('/').filter(|p| !p.is_empty()).collect();
    let id = |p: &str| (5..=25).contains(&p.len()) && p.bytes().all(|b| b.is_ascii_digit());
    let ok = (2..=3).contains(&parts.len()) && (parts[0] == "@me" || id(parts[0])) && parts[1..].iter().all(|p| id(p));
    ok.then(|| parts.join("/"))
}

fn unescape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let Some(end) = rest.find(';').filter(|e| *e <= 10) else { out.push('&'); rest = &rest[1..]; continue };
        let name = &rest[1..end];
        let c = match name {
            "amp" => Some('&'), "lt" => Some('<'), "gt" => Some('>'), "quot" => Some('"'), "apos" => Some('\''),
            n => n.strip_prefix("#x").or(n.strip_prefix("#X")).map(|h| u32::from_str_radix(h, 16)).or(n.strip_prefix('#').map(str::parse)).and_then(|r| r.ok()).and_then(char::from_u32),
        };
        match c { Some(c) => { out.push(c); rest = &rest[end + 1..]; } None => { out.push('&'); rest = &rest[1..]; } }
    }
    out + rest
}

/// The words in a notification, with spacing evened out so two readings compare equal.
fn words(s: &str) -> String { s.split_whitespace().collect::<Vec<_>>().join(" ") }
fn wording(xml: &str) -> String {
    let mut out = vec![];
    let mut rest = xml;
    while let Some(i) = rest.find("<text") {
        rest = &rest[i + 5..];
        let Some(open) = rest.find('>') else { break };
        if rest[..open].ends_with('/') { rest = &rest[open..]; continue; }
        let Some(close) = rest.find("</text>") else { break };
        if close > open { out.push(unescape(&rest[open + 1..close])); }
        rest = &rest[close..];
    }
    words(&out.join(" "))
}

/// `raw` is newest first, so the same words sent twice lead to the latest chat.
fn find_chat(raw: &[String], t: &Toast) -> Option<String> {
    let want = words(&format!("{} {}", t.title, t.body));
    raw.iter().find(|x| wording(x) == want).and_then(|x| chat_path(x))
}

fn target(t: &Toast) -> Target {
    if t.app_id.is_empty() { return Target::None; }
    if is_discord(&t.app_id) {
        match platform::toasts::raw(&t.app_id) {
            Ok(raw) => if let Some(path) = find_chat(&raw, t) { return Target::Chat { app_id: t.app_id.clone(), path }; },
            Err(e) => log::warn!("finding the Discord chat: {e}"),
        }
    }
    Target::App(t.app_id.clone())
}

fn show(app: &AppHandle, n: Notice, t: Target) {
    let st = app.state::<AppState>();
    {
        let mut r = st.notices.lock().unwrap_or_else(|p| p.into_inner());
        r.push_front((n.clone(), t));
        r.truncate(KEEP);
    }
    events::emit(app, events::NOTICE, n);
}

/// Goes where a notice points: the exact chat in Discord, otherwise the app.
pub fn open(st: &AppState, id: &str) -> Result<()> {
    let t = st.notices.lock().unwrap_or_else(|p| p.into_inner()).iter().find(|(n, _)| n.id == id).map(|(_, t)| t.clone());
    match t.ok_or_else(|| Error::msg("That notification is no longer here"))? {
        Target::None => Err(Error::msg("This notification has nothing to open")),
        Target::App(id) => platform::shell::launch_app(&id),
        Target::Chat { app_id, path } => platform::toasts::open_chat(&app_id, &path),
    }
}

/// Shows one of our own notices: in the notch when it is on screen,
/// otherwise as a normal Windows notification.
pub fn local(app: &AppHandle, title: &str, body: &str) {
    let st = app.state::<AppState>();
    let c = st.config.get();
    let hidden = crate::gaming::active(&st) && c.gaming.hide_overlay;
    if c.modules.overlay && c.overlay.reminders && !hidden {
        show(app, Notice { id: crate::new_id(), category: Category::Reminders, app: "Tessera".into(), title: title.into(), body: body.into(), at: now(), can_open: false }, Target::None);
    } else if let Err(e) = app.notification().builder().title(title).body(body).show() { log::warn!("notification: {e}"); }
}

fn now() -> i64 { chrono::Utc::now().timestamp_millis() }

/// Windows only raises change events for packaged apps, so this checks every
/// two seconds, and only while the user has the feature switched on.
pub async fn run(app: AppHandle) -> Result<()> {
    let mut seen: Option<HashSet<u32>> = None;
    loop {
        let list = tokio::task::spawn_blocking(platform::toasts::list).await.map_err(|_| Error::msg("notification reader stopped"))??;
        let o = app.state::<AppState>().config.get().overlay;
        let ids = list.iter().map(|t| t.id).collect();
        // The first pass only learns what is already in the notification centre.
        if let Some(seen) = &seen {
            for t in list.into_iter().filter(|t| !seen.contains(&t.id) && t.app != "Tessera") {
                let category = classify(&t.app, &format!("{} {}", t.title, t.body));
                if !allowed(&o, category) { continue; }
                // Looked up now, because Windows forgets it once the notification is dismissed.
                let (t, to) = tokio::task::spawn_blocking(move || { let to = target(&t); (t, to) }).await.map_err(|_| Error::msg("notification reader stopped"))?;
                let hide = o.hide_content;
                show(&app, Notice {
                    id: format!("w{}", t.id), category, app: t.app, at: now(), can_open: to != Target::None,
                    title: if hide { "New notification".into() } else { t.title }, body: if hide { String::new() } else { t.body },
                }, to);
            }
        }
        seen = Some(ids);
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

    fn discord(title: &str, body: &str, path: &str) -> String {
        format!(r#"<toast launch="channel:1.3.abc:111111111||discord://-/channels/{path}"><visual><binding template="ToastGeneric"><text>{title}</text><text>{body}</text><image src="x"/></binding></visual></toast>"#)
    }
    fn toast(title: &str, body: &str) -> Toast { Toast { id: 1, app: "Discord".into(), app_id: "com.squirrel.Discord.Discord".into(), title: title.into(), body: body.into() } }

    #[test]
    fn a_discord_notice_leads_to_its_own_chat() {
        let raw = [
            discord("Sam (#general)", "hi", "1234567890/2234567890/3234567890"),
            discord("Alex", "Tom &amp; I said &lt;hi&gt; &#128512;", "@me/4234567890/5234567890"),
            discord("Sam (#general)", "hi", "9234567890/9234567890/9234567890"),
        ];
        assert_eq!(find_chat(&raw, &toast("Alex", "Tom & I said <hi> \u{1F600}")).as_deref(), Some("@me/4234567890/5234567890"));
        assert_eq!(find_chat(&raw, &toast("Sam (#general)", "hi")).as_deref(), Some("1234567890/2234567890/3234567890"), "the newest wins");
        assert_eq!(find_chat(&raw, &toast("Someone else", "hi")), None);
    }

    #[test]
    fn only_real_chat_links_are_followed() {
        for bad in ["../../x", "@me", "12345678/abc", "12345678/12345678/12345678/12345678", "@me/1", "me@/12345678"] {
            assert_eq!(chat_path(&discord("a", "b", bad)), None, "{bad}");
        }
        assert_eq!(chat_path("<toast launch=\"https://example.com\"/>"), None);
        assert_eq!(chat_path(&discord("a", "b", "@me/12345678\" --flag")).as_deref(), Some("@me/12345678"));
    }

    #[test]
    fn odd_text_is_read_without_trouble() {
        assert_eq!(unescape("a & b &bogus; &amp;amp;"), "a & b &bogus; &amp;");
        assert_eq!(wording("<text/><text id='1'> a\n b </text><text>c"), "a b");
    }
}
