//! In-app updates from GitHub Releases.
//!
//! The release list only says what is new. An installer runs solely if it is
//! signed by the key built into this copy, for exactly the version on offer.
use crate::{error::{Error, Result}, events, services::online, AppState};
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use std::{io::Read, time::Duration};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

const REPO: &str = "LuckyCxz/tessera";
/// Set when the release is built. Local builds have none and never update.
const KEY: Option<&str> = option_env!("TESSERA_UPDATE_PUBKEY");
const MAX_SIZE: u64 = 300 * 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
pub struct Change { pub version: String, pub date: String, pub notes: Vec<String> }

#[derive(Debug, Deserialize)]
struct Manifest { version: String, signature: String, changes: Vec<Change> }

#[derive(Clone, Debug, Default, Serialize, TS)] #[ts(export)]
pub struct UpdateState {
    /** false for builds that were not made by the release process */ pub configured: bool,
    pub checking: bool, /** newer version on offer */ pub version: Option<String>, /** everything since the installed version, newest first */ pub changes: Vec<Change>,
    /** 0–100 while downloading */ pub progress: Option<u32>, pub error: Option<String>, #[ts(type = "number | null")] pub checked: Option<i64>,
    /** the automatic check wants to ask the user */ pub ask: bool, /** first start after an update */ pub just_updated: bool,
    #[serde(skip)] #[ts(skip)] signature: String,
}

pub fn parse(v: &str) -> Option<[u32; 3]> {
    let p: Vec<u32> = v.split('.').map(|p| if p.len() <= 5 && p.chars().all(|c| c.is_ascii_digit()) { p.parse().ok() } else { None }).collect::<Option<_>>()?;
    p.try_into().ok()
}
fn newer(a: &str, b: &str) -> bool { matches!((parse(a), parse(b)), (Some(a), Some(b)) if a > b) }

fn since(mut all: Vec<Change>, current: &str, latest: &str) -> Vec<Change> {
    all.retain(|c| newer(&c.version, current) && !newer(&c.version, latest));
    all.sort_by_key(|c| std::cmp::Reverse(parse(&c.version)));
    all.truncate(20);
    all
}

pub fn verify(key: &str, file: &[u8], signature: &str, version: &str) -> Result<()> {
    let bad = |_| Error::msg("This update is not signed by Tessera's developer, so it was not installed.");
    let sig = Signature::decode(signature).map_err(bad)?;
    PublicKey::from_base64(key.trim()).map_err(bad)?.verify(file, &sig, false).map_err(bad)?;
    if sig.trusted_comment() != format!("tessera {version}") { return Err(Error::msg("The update's signature is for a different version, so it was not installed.")); }
    Ok(())
}

fn change(app: &AppHandle, f: impl FnOnce(&mut UpdateState)) -> UpdateState {
    let s = { let st = app.state::<AppState>(); let mut g = st.update.lock().unwrap_or_else(|p| p.into_inner()); f(&mut g); g.clone() };
    events::emit(app, events::UPDATE, s.clone());
    s
}

/// Notes the first start after an update, and whether this build can update.
pub fn init(app: &AppHandle) -> Result<()> {
    let st = app.state::<AppState>();
    let now = app.package_info().version.to_string();
    let before = st.store.get::<String>("last_version")?;
    st.store.set("last_version", &now)?;
    let mut g = st.update.lock().unwrap_or_else(|p| p.into_inner());
    g.configured = KEY.is_some_and(|k| !k.trim().is_empty());
    g.just_updated = before.is_some_and(|b| newer(&now, &b));
    Ok(())
}

pub fn check(app: &AppHandle, automatic: bool) -> Result<UpdateState> {
    if !app.state::<AppState>().update.lock().unwrap_or_else(|p| p.into_inner()).configured { return Err(Error::msg("This build can't update itself. Install the version from GitHub.")); }
    change(app, |s| { s.checking = true; s.error = None; });
    let r = online::get(&format!("https://github.com/{REPO}/releases/latest/download/latest.json"), &[])
        .and_then(|v| Ok(serde_json::from_value::<Manifest>(v)?))
        .and_then(|m| if parse(&m.version).is_some() { Ok(m) } else { Err(Error::msg("The release list could not be read")) });
    let current = app.package_info().version.to_string();
    let skipped = app.state::<AppState>().config.get().updates.skipped;
    match r {
        Ok(m) => Ok(change(app, |s| {
            s.checking = false;
            s.checked = Some(chrono::Utc::now().timestamp_millis());
            let found = newer(&m.version, &current);
            s.ask = found && (!automatic || m.version != skipped);
            s.changes = if found { since(m.changes, &current, &m.version) } else { vec![] };
            s.version = found.then_some(m.version);
            s.signature = m.signature;
        })),
        Err(e) => { change(app, |s| { s.checking = false; if !automatic { s.error = Some(e.to_string()); } }); Err(e) }
    }
}

/// Downloads, verifies, then hands over to the installer, which waits for
/// this copy to close, replaces it in place and starts the new one.
pub fn install(app: &AppHandle) -> Result<()> {
    let (version, signature) = { let st = app.state::<AppState>(); let g = st.update.lock().unwrap_or_else(|p| p.into_inner()); if g.progress.is_some() { return Ok(()); } (g.version.clone(), g.signature.clone()) };
    let version = version.ok_or_else(|| Error::msg("There is no update to install"))?;
    change(app, |s| { s.progress = Some(0); s.error = None; });
    let r = (|| {
        // Built from fixed parts: the release list cannot point anywhere else.
        let mut r = online::download(&format!("https://github.com/{REPO}/releases/download/v{version}/Tessera-Setup.exe"))?;
        let total = r.0;
        if total > MAX_SIZE { return Err(Error::msg("The update is unexpectedly large, so it was not downloaded")); }
        let (mut file, mut buf, mut shown) = (vec![], vec![0u8; 64 * 1024], 0);
        loop {
            let n = r.1.read(&mut buf).map_err(|_| Error::msg("The download was interrupted. Try again."))?;
            if n == 0 { break; }
            file.extend_from_slice(&buf[..n]);
            if file.len() as u64 > MAX_SIZE { return Err(Error::msg("The update is unexpectedly large, so it was stopped")); }
            let p = if total > 0 { (file.len() as u64 * 100 / total).min(100) as u32 } else { 0 };
            if p != shown { shown = p; change(app, |s| s.progress = Some(p)); }
        }
        verify(KEY.unwrap_or(""), &file, &signature, &version)?;
        let dir = std::env::temp_dir().join(format!("tessera-update-{}", crate::new_id()));
        std::fs::create_dir_all(&dir)?;
        let exe = dir.join("Tessera-Setup.exe");
        std::fs::write(&exe, &file)?;
        let here = std::env::current_exe()?.parent().map(|p| p.to_path_buf()).ok_or_else(|| Error::msg("Tessera's folder could not be found"))?;
        crate::platform::startup::run_installer(&exe, &here)
    })();
    match r {
        Ok(()) => { app.exit(0); Ok(()) }
        Err(e) => { change(app, |s| { s.progress = None; s.error = Some(e.to_string()); }); Err(e) }
    }
}

pub fn dismiss(app: &AppHandle) { change(app, |s| { s.ask = false; s.just_updated = false; }); }

/// Checks shortly after launch, then once a day for copies that stay open.
pub async fn run(app: AppHandle) -> Result<()> {
    tokio::time::sleep(Duration::from_secs(5)).await;
    loop {
        let st = app.state::<AppState>();
        let c = app.state::<AppState>().config.get();
        let ready = app.state::<AppState>().update.lock().unwrap_or_else(|p| p.into_inner()).configured;
        if ready && c.updates.auto_check && c.terms_accepted > 0 {
            let a = app.clone();
            match tokio::task::spawn_blocking(move || check(&a, true)).await.map_err(|_| Error::msg("the update check crashed"))? {
                Ok(s) if s.ask => {
                    let open = app.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false));
                    if !open { crate::notifications::local(&app, "Update available", &format!("Tessera {} is ready. Open Tessera to see what's new.", s.version.unwrap_or_default())); }
                }
                Ok(_) => {}
                // Being offline at launch is normal and not worth interrupting anyone for.
                Err(e) => log::info!("update check: {e}"),
            }
        }
        tokio::select! { _ = tokio::time::sleep(Duration::from_secs(24 * 3600)) => {} _ = st.update_check.notified() => {} }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    // Throwaway key made for this test only.
    const PK: &str = "RWRoRnui5kjGBy341b6meSehZ78TF3PEKJIxhvewRDmT4lWxcC99i4Je";
    const SIG: &str = "untrusted comment: signature from rsign secret key
RURoRnui5kjGB2dCxzJi2FnZGgQRFcgW0XxRqiptyhwHe7/bOkA6J7FUqbalq6uKxl+R8nWyzcFg1nrpEYZRG1V4Uj78b0ImQQw=
trusted comment: tessera 0.3.1
9NwR+FdZK2ePZUz+gzPMAgJCUN4TP3iP5Y4rTIOX0tp7HcfdGy0LqqGZrK23FVbQ6KH6wCzK8IgjqEM7yQ7cDw==";

    #[test]
    fn only_the_right_signed_file_and_version_installs() {
        assert!(verify(PK, b"hello", SIG, "0.3.1").is_ok());
        assert!(verify(PK, b"hellO", SIG, "0.3.1").is_err(), "changed file");
        assert!(verify(PK, b"hello", SIG, "0.3.2").is_err(), "old installer offered as a newer one");
        assert!(verify(PK, b"hello", &SIG.replace("0.3.1", "0.3.2"), "0.3.2").is_err(), "edited comment");
        assert!(verify("RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3", b"hello", SIG, "0.3.1").is_err(), "someone else's key");
        assert!(verify("", b"hello", SIG, "0.3.1").is_err() && verify(PK, b"hello", "", "0.3.1").is_err());
    }

    #[test]
    fn versions_compare_as_numbers_and_reject_tricks() {
        assert!(newer("0.10.0", "0.9.9") && !newer("0.3.0", "0.3.0") && !newer("0.2.9", "0.3.0"));
        for v in ["", "1.2", "1.2.3.4", "1.2.x", "../1.2.3", "1.2.-3", "1.2.3/..", "+1.2.3"] { assert!(parse(v).is_none(), "{v}"); }
    }

    #[test]
    fn lists_every_missed_version() {
        let c = |v: &str| Change { version: v.into(), date: "".into(), notes: vec![] };
        let got = since(vec![c("0.2.0"), c("0.3.0"), c("0.10.0"), c("0.4.0"), c("9.0.0")], "0.2.0", "0.10.0");
        assert_eq!(got.iter().map(|c| c.version.as_str()).collect::<Vec<_>>(), ["0.10.0", "0.4.0", "0.3.0"]);
    }
}
