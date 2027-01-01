//! Dock items and saved dock layouts.
use crate::{configuration::DockSettings, error::{Error, Result}, platform, security, storage::{Entity, Storage}};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::Mutex};
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")] #[ts(export)]
pub enum DockKind { /** Start-menu or Store app, by AppsFolder id */ App, /** File, folder or .exe */ Path, Url, Separator }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DockItem { pub id: String, pub name: String, pub kind: DockKind, pub target: String, /** file in the icons folder */ pub icon: Option<String> }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DockLayout { pub id: String, pub name: String, pub items: Vec<DockItem>, pub settings: DockSettings }
impl Entity for DockLayout { const COLLECTION: &'static str = "dock_layouts"; fn id(&self) -> &str { &self.id } }

pub struct Dock(Mutex<Vec<DockItem>>);

impl Dock {
    pub fn load(s: &Storage) -> Self { Self(Mutex::new(s.get("dock").unwrap_or_default().unwrap_or_default())) }
    pub fn all(&self) -> Vec<DockItem> { self.0.lock().unwrap_or_else(|p| p.into_inner()).clone() }
    pub fn replace(&self, s: &Storage, items: Vec<DockItem>) -> Result<()> {
        if items.len() > 60 { return Err(Error::msg("The dock holds up to 60 items")); }
        for i in &items { validate(i)?; }
        s.set("dock", &items)?;
        *self.0.lock().unwrap_or_else(|p| p.into_inner()) = items;
        Ok(())
    }
}

pub fn validate(i: &DockItem) -> Result<()> {
    if let Some(ic) = &i.icon { security::plain_name(ic)?; }
    match i.kind {
        DockKind::Url => { security::web_url(&i.target)?; }
        DockKind::App if i.target.is_empty() || i.target.contains(['"', '\0', '\n']) => return Err(Error::msg("That app id is not valid")),
        // A missing target is allowed (a drive may be unplugged); a network path is not.
        DockKind::Path if i.target.starts_with(r"\\") || !Path::new(&i.target).is_absolute() => return Err(Error::msg("Choose a file on this computer")),
        _ => {}
    }
    Ok(())
}

pub fn launch(i: &DockItem) -> Result<()> {
    validate(i)?;
    match i.kind {
        DockKind::App => platform::shell::launch_app(&i.target),
        DockKind::Path => platform::shell::open(&security::existing(Path::new(&i.target))?.to_string_lossy()),
        DockKind::Url => platform::shell::open(&i.target),
        DockKind::Separator => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn items_are_validated() {
        let i = |kind, target: &str| DockItem { id: "1".into(), name: "n".into(), kind, target: target.into(), icon: None };
        assert!(validate(&i(DockKind::Url, "https://a.b")).is_ok());
        assert!(validate(&i(DockKind::Url, "file:///c:/a.exe")).is_err());
        assert!(validate(&i(DockKind::Path, r"\\evil\a.exe")).is_err());
        assert!(validate(&i(DockKind::App, "x\" & calc")).is_err());
        let mut bad = i(DockKind::Separator, ""); bad.icon = Some("../x".into());
        assert!(validate(&bad).is_err());
    }
}
