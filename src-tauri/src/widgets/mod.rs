//! Widget instances and saved layouts. Positions are logical pixels relative
//! to the widget's monitor, so they survive DPI and arrangement changes.
use crate::{error::{Error, Result}, storage::{Entity, Storage}};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Mutex;
use ts_rs::TS;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")] #[ts(export)]
pub enum WidgetKind { Clock, Calendar, Weather, Tasks, Reminders, Habits, Notes, Countdown, System, Network, Storage, Text, Music, Lyrics, Volume, Focus, WorldClock, Progress, Photo }

impl WidgetKind {
    pub fn min_size(self) -> (f64, f64) {
        use WidgetKind::*;
        match self { Clock | Text | Network | Countdown => (120.0, 60.0), Storage | System | Weather | Volume | WorldClock | Progress | Photo => (160.0, 90.0), Music => (220.0, 110.0), Focus => (180.0, 140.0), _ => (200.0, 140.0) }
    }
    pub fn default_size(self) -> (f64, f64) {
        use WidgetKind::*;
        match self {
            Clock => (320.0, 150.0), Calendar => (300.0, 310.0), Weather => (300.0, 180.0), Tasks | Reminders => (300.0, 300.0),
            Habits => (340.0, 240.0), Notes => (280.0, 260.0), Countdown => (260.0, 130.0), System => (300.0, 190.0),
            Network => (280.0, 150.0), Storage => (280.0, 170.0), Text => (320.0, 110.0),
            Music => (360.0, 130.0), Lyrics => (320.0, 280.0), Volume => (300.0, 100.0), Focus => (240.0, 180.0), WorldClock | Progress => (280.0, 190.0), Photo => (320.0, 220.0),
        }
    }
    /// Seconds between refreshes; 0 means the widget only redraws on change.
    pub fn default_refresh(self) -> f64 {
        use WidgetKind::*;
        match self { Clock | Countdown => 1.0, System | Network => 2.0, Weather => 1800.0, Storage => 60.0, _ => 0.0 }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Widget {
    pub id: String,
    pub kind: WidgetKind,
    /// Monitor id; empty means the primary monitor.
    #[serde(default)] pub monitor: String,
    pub x: f64, pub y: f64, pub w: f64, pub h: f64,
    #[serde(default)] pub z: i32,
    #[serde(default)] pub locked: bool,
    #[serde(default = "one")] pub opacity: f64,
    #[serde(default)] pub refresh: f64,
    /// Per-kind options and style overrides, interpreted by the widget itself.
    #[serde(default)] #[ts(type = "Record<string, unknown>")] pub config: Value,
}
fn one() -> f64 { 1.0 }

impl Widget {
    pub fn sanitize(&mut self) {
        let f = |v: f64, d: f64| if v.is_finite() { v } else { d };
        let (mw, mh) = self.kind.min_size();
        let (dw, dh) = self.kind.default_size();
        self.x = f(self.x, 40.0).clamp(-4000.0, 16000.0);
        self.y = f(self.y, 40.0).clamp(-4000.0, 16000.0);
        self.w = f(self.w, dw).clamp(mw, 4000.0);
        self.h = f(self.h, dh).clamp(mh, 4000.0);
        self.opacity = f(self.opacity, 1.0).clamp(0.1, 1.0);
        self.refresh = f(self.refresh, 0.0).clamp(0.0, 86400.0);
        if matches!(self.kind, WidgetKind::Weather) && self.refresh < 600.0 { self.refresh = 600.0; }
        if matches!(self.kind, WidgetKind::System | WidgetKind::Network) && self.refresh < 1.0 { self.refresh = 1.0; }
        if !self.config.is_object() { self.config = Value::Object(Default::default()); }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Layout { pub id: String, pub name: String, pub widgets: Vec<Widget>, #[ts(type = "number")] pub created: i64 }
impl Entity for Layout { const COLLECTION: &'static str = "layouts"; fn id(&self) -> &str { &self.id } }

pub struct Widgets(Mutex<Vec<Widget>>);

impl Widgets {
    pub fn load(s: &Storage) -> Self {
        Self(Mutex::new(s.get("widgets").unwrap_or_default().unwrap_or_default()))
    }
    pub fn all(&self) -> Vec<Widget> { self.0.lock().unwrap_or_else(|p| p.into_inner()).clone() }

    /// Whether any widget shows what is playing, which keeps the media listener on.
    pub fn need_media(&self) -> bool { self.all().iter().any(|w| matches!(w.kind, WidgetKind::Music | WidgetKind::Lyrics)) }

    fn edit<T>(&self, s: &Storage, f: impl FnOnce(&mut Vec<Widget>) -> Result<T>) -> Result<T> {
        let mut g = self.0.lock().unwrap_or_else(|p| p.into_inner());
        let mut next = g.clone();
        let out = f(&mut next)?;
        s.set("widgets", &next)?;
        *g = next;
        Ok(out)
    }

    pub fn add(&self, s: &Storage, kind: WidgetKind, monitor: String, x: f64, y: f64, config: Value) -> Result<Widget> {
        self.edit(s, |v| {
            if v.len() >= 100 { return Err(Error::msg("You can place up to 100 widgets")); }
            let (w, h) = kind.default_size();
            let mut n = Widget {
                id: crate::new_id(), kind, monitor, x, y, w, h, z: v.iter().map(|w| w.z).max().unwrap_or(0) + 1,
                locked: false, opacity: 1.0, refresh: kind.default_refresh(), config,
            };
            n.sanitize();
            v.push(n.clone());
            Ok(n)
        })
    }

    pub fn update(&self, s: &Storage, mut w: Widget) -> Result<Widget> {
        w.sanitize();
        self.edit(s, |v| {
            let t = v.iter_mut().find(|x| x.id == w.id).ok_or_else(|| Error::msg("That widget no longer exists"))?;
            *t = w.clone();
            Ok(w)
        })
    }

    pub fn remove(&self, s: &Storage, id: &str) -> Result<()> {
        self.edit(s, |v| { v.retain(|w| w.id != id); Ok(()) })
    }

    pub fn replace(&self, s: &Storage, mut all: Vec<Widget>) -> Result<()> {
        all.truncate(100);
        for w in &mut all { w.sanitize(); }
        self.edit(s, |v| { *v = all; Ok(()) })
    }

    /// Moves a widget to the front or back and renumbers so z stays compact.
    pub fn restack(&self, s: &Storage, id: &str, front: bool) -> Result<()> {
        self.edit(s, |v| {
            let t = v.iter_mut().find(|w| w.id == id).ok_or_else(|| Error::msg("That widget no longer exists"))?;
            t.z = if front { i32::MAX } else { i32::MIN };
            let mut order: Vec<(i32, String)> = v.iter().map(|w| (w.z, w.id.clone())).collect();
            order.sort();
            for w in v.iter_mut() { w.z = order.iter().position(|o| o.1 == w.id).unwrap_or(0) as i32; }
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_move_restack_remove_persist() {
        let s = Storage::memory();
        let w = Widgets::load(&s);
        let a = w.add(&s, WidgetKind::Clock, "".into(), 10.0, 10.0, Value::Null).unwrap();
        let b = w.add(&s, WidgetKind::Notes, "".into(), 10.0, 10.0, Value::Null).unwrap();
        let mut m = a.clone();
        m.x = 300.0; m.w = 1.0;
        let m = w.update(&s, m).unwrap();
        assert_eq!((m.x, m.w), (300.0, 120.0), "moved, and kept at minimum width");
        w.restack(&s, &a.id, true).unwrap();
        let all = Widgets::load(&s).all();
        let z = |id: &str| all.iter().find(|w| w.id == id).unwrap().z;
        assert!(z(&a.id) > z(&b.id));
        w.remove(&s, &a.id).unwrap();
        assert_eq!(Widgets::load(&s).all().len(), 1);
        assert!(w.update(&s, a).is_err());
    }

    #[test]
    fn music_widgets_ask_for_the_media_listener() {
        let s = Storage::memory();
        let w = Widgets::load(&s);
        w.add(&s, WidgetKind::WorldClock, "".into(), 0.0, 0.0, Value::Null).unwrap();
        assert!(!w.need_media());
        let m = w.add(&s, WidgetKind::Music, "".into(), 0.0, 0.0, Value::Null).unwrap();
        assert!(w.need_media());
        w.remove(&s, &m.id).unwrap();
        assert!(!w.need_media());
        assert_eq!(serde_json::to_value(WidgetKind::WorldClock).unwrap(), "world_clock", "the name the page uses");
    }
}
