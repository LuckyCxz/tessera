//! Tasks, reminders, habits, notes and countdowns.
use crate::{error::Result, storage::{Entity, Storage}, AppState};
use chrono::{DateTime, Duration, Local, TimeZone};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

macro_rules! entity {
    ($coll:literal $(#[$m:meta])* $name:ident { $($(#[$fm:meta])* $f:ident : $t:ty),* $(,)? }) => {
        $(#[$m])*
        #[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)] #[ts(export)]
        pub struct $name { pub id: String, $($(#[$fm])* pub $f: $t),* }
        impl Entity for $name { const COLLECTION: &'static str = $coll; fn id(&self) -> &str { &self.id } }
    };
}

entity!("tasks" Task { title: String, done: bool, /** ISO date */ due: Option<String>, priority: u8, #[ts(type = "number")] created: i64 });
entity!("reminders" Reminder { title: String, /** Unix milliseconds */ #[ts(type = "number")] at: i64, repeat: Repeat, done: bool });
entity!("habits" Habit { name: String, color: String, per_week: u8, /** ISO dates completed */ days: Vec<String> });
entity!("notes" Note { title: String, body: String, pinned: bool, #[ts(type = "number")] updated: i64 });
entity!("countdowns" Countdown { name: String, #[ts(type = "number")] at: i64, notify: bool, fired: bool });

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")] #[ts(export)]
pub enum Repeat { None, Daily, Weekdays, Weekly }

/// The next occurrence strictly after `now`, keeping the same local wall-clock time.
pub fn next_occurrence(at: i64, repeat: Repeat, now: DateTime<Local>) -> Option<i64> {
    use chrono::Datelike;
    let step = match repeat { Repeat::None => return None, Repeat::Weekly => 7, _ => 1 };
    let start = Local.timestamp_millis_opt(at).single()?.naive_local();
    let mut days = ((now.naive_local() - start).num_days() / step).max(0) * step;
    loop {
        let t = start + Duration::days(days);
        let weekend = t.weekday().number_from_monday() > 5;
        if !(repeat == Repeat::Weekdays && weekend) {
            // A time skipped by daylight saving moves forward an hour.
            let l = Local.from_local_datetime(&t).earliest().or_else(|| Local.from_local_datetime(&(t + Duration::hours(1))).earliest())?;
            if l > now { return Some(l.timestamp_millis()); }
        }
        days += step;
    }
}

/// Fires whatever is due and returns the titles plus the next wake-up time.
pub fn tick(s: &Storage, now: DateTime<Local>) -> Result<(Vec<(String, String)>, Option<i64>)> {
    let ms = now.timestamp_millis();
    let (mut fired, mut next) = (vec![], None::<i64>);
    let mut soonest = |t: i64| next = Some(next.map_or(t, |n: i64| n.min(t)));
    for mut r in s.list::<Reminder>()?.into_iter().filter(|r| !r.done) {
        if r.at <= ms {
            fired.push(("Reminder".to_string(), r.title.clone()));
            match next_occurrence(r.at, r.repeat, now) { Some(n) => { r.at = n; soonest(n) } None => r.done = true }
            s.put(&r)?;
        } else { soonest(r.at) }
    }
    for mut c in s.list::<Countdown>()?.into_iter().filter(|c| !c.fired) {
        if c.at <= ms {
            if c.notify { fired.push(("Countdown finished".into(), c.name.clone())); }
            c.fired = true;
            s.put(&c)?;
        } else { soonest(c.at) }
    }
    Ok((fired, next))
}

/// Sleeps until the next reminder; woken early when reminders change or the PC resumes.
pub async fn run(app: AppHandle) -> Result<()> {
    loop {
        let st = app.state::<AppState>();
        let (fired, next) = tick(&st.store, Local::now())?;
        if !fired.is_empty() {
            crate::events::emit(&app, crate::events::DOCS_CHANGED, "reminders");
            for (title, body) in fired { crate::notifications::local(&app, &title, &body); }
        }
        let wait = next.map(|n| (n - Local::now().timestamp_millis()).clamp(50, 3_600_000) as u64).unwrap_or(3_600_000);
        tokio::select! {
            _ = tokio::time::sleep(std::time::Duration::from_millis(wait)) => {}
            _ = st.reminders_changed.notified() => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn due_reminders_fire_once_and_repeat() {
        let s = Storage::memory();
        let now = Local::now();
        let ms = now.timestamp_millis();
        let r = |id: &str, at, repeat| Reminder { id: id.into(), title: id.into(), at, repeat, done: false };
        s.put(&r("once", ms - 1000, Repeat::None)).unwrap();
        s.put(&r("daily", ms - 3 * 86_400_000, Repeat::Daily)).unwrap();
        s.put(&r("later", ms + 5000, Repeat::None)).unwrap();
        let (fired, next) = tick(&s, now).unwrap();
        assert_eq!(fired.len(), 2);
        assert_eq!(next, Some(ms + 5000));
        assert!(tick(&s, now).unwrap().0.is_empty());
        let d = s.find::<Reminder>("daily").unwrap().unwrap();
        assert!(d.at > ms && d.at <= ms + 90_000_000 && !d.done);
    }

    #[test]
    fn weekday_reminder_skips_the_weekend() {
        use chrono::Datelike;
        let fri = Local.with_ymd_and_hms(2027, 1, 8, 9, 0, 0).unwrap();
        let n = next_occurrence(fri.timestamp_millis(), Repeat::Weekdays, fri).unwrap();
        assert_eq!(Local.timestamp_millis_opt(n).unwrap().day(), 11);
    }
}
