//! File index, clipboard history. Both stay in the local database and both
//! are off until the user turns them on.
use crate::{error::Result, events, platform, security, storage::Storage, AppState};
use rusqlite::params;
use serde::Serialize;
use std::{path::Path, sync::atomic::{AtomicBool, Ordering}, time::Duration};
use tauri::{AppHandle, Manager};
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct FileHit { pub path: String, pub name: String, #[ts(type = "number")] pub size: u64, /** Unix seconds */ #[ts(type = "number")] pub modified: i64, pub dir: bool }
#[derive(Clone, Debug, Default, Serialize, TS)] #[ts(export)]
pub struct IndexStatus { pub running: bool, pub files: u32, #[ts(type = "number | null")] pub finished: Option<i64>, pub skipped: u32 }
#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Clip { #[ts(type = "number")] pub id: i64, pub text: String, pub pinned: bool, #[ts(type = "number")] pub at: i64 }

/// Rebuilds the index for the chosen folders. Unreadable folders are counted
/// and skipped; links are not followed.
pub fn index(s: &Storage, roots: &[String], exclude: &[String], stop: &AtomicBool, mut progress: impl FnMut(u32)) -> Result<(u32, u32)> {
    let (mut n, mut skipped) = (0u32, 0u32);
    s.conn().execute("DELETE FROM files", [])?;
    let mut batch: Vec<(String, String, u64, i64, bool, &str)> = vec![];
    let flush = |b: &mut Vec<(String, String, u64, i64, bool, &str)>| -> Result<()> {
        let mut c = s.conn();
        let tx = c.transaction()?;
        {
            let mut q = tx.prepare_cached("INSERT OR REPLACE INTO files VALUES (?1,?2,?3,?4,?5,?6)")?;
            for (p, name, size, m, d, r) in b.drain(..) { q.execute(params![p, name, size as i64, m, d, r])?; }
        }
        Ok(tx.commit()?)
    };
    for root in roots {
        let Ok(path) = security::existing(Path::new(root)) else { skipped += 1; continue };
        let walk = walkdir::WalkDir::new(path).follow_links(false).into_iter()
            .filter_entry(|e| !exclude.iter().any(|x| e.file_name().to_string_lossy().eq_ignore_ascii_case(x)));
        for e in walk {
            if stop.load(Ordering::Relaxed) { return Ok((n, skipped)); }
            let Ok(e) = e else { skipped += 1; continue };
            let Ok(m) = e.metadata() else { skipped += 1; continue };
            let t = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0);
            batch.push((e.path().to_string_lossy().into(), e.file_name().to_string_lossy().into(), m.len(), t, m.is_dir(), root));
            n += 1;
            if batch.len() >= 2000 { flush(&mut batch)?; progress(n); }
        }
    }
    flush(&mut batch)?;
    Ok((n, skipped))
}

pub fn search(s: &Storage, q: &str, limit: u32) -> Result<Vec<FileHit>> {
    let words: Vec<String> = q.split_whitespace().take(6).map(|w| {
        format!("%{}%", w.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"))
    }).collect();
    if words.is_empty() { return Ok(vec![]); }
    let cond = (1..=words.len()).map(|i| format!("name LIKE ?{i} ESCAPE '\\'")).collect::<Vec<_>>().join(" AND ");
    let c = s.conn();
    // Names that start with the query first, then short names, then recent ones.
    let sql = format!("SELECT path,name,size,modified,dir FROM files WHERE {cond} ORDER BY (name LIKE substr(?1,2) ESCAPE '\\') DESC, length(name), modified DESC LIMIT {}", limit.min(200));
    let mut st = c.prepare(&sql)?;
    let rows = st.query_map(rusqlite::params_from_iter(words), |r| Ok(FileHit { path: r.get(0)?, name: r.get(1)?, size: r.get::<_, i64>(2)? as u64, modified: r.get(3)?, dir: r.get(4)? }))?;
    Ok(rows.collect::<std::result::Result<_, _>>()?)
}

/// Indexes on start and then every six hours, or when asked.
pub async fn run(app: AppHandle) -> Result<()> {
    loop {
        let st = app.state::<AppState>();
        let c = st.config.get();
        if !c.files.locations.is_empty() {
            st.index_stop.store(false, Ordering::Relaxed);
            let set = |s: IndexStatus| { *app.state::<AppState>().index.lock().unwrap_or_else(|p| p.into_inner()) = s.clone(); events::emit(&app, events::INDEX, s); };
            set(IndexStatus { running: true, ..Default::default() });
            let a = app.clone();
            let r = tokio::task::spawn_blocking(move || {
                let st = a.state::<AppState>();
                index(&st.store, &c.files.locations, &c.files.exclude, &st.index_stop, |n| events::emit(&a, events::INDEX, IndexStatus { running: true, files: n, ..Default::default() }))
            }).await.map_err(|_| crate::Error::msg("indexing stopped unexpectedly"))?;
            let (files, skipped) = r.inspect_err(|_| set(IndexStatus::default()))?;
            set(IndexStatus { running: false, files, skipped, finished: Some(chrono::Utc::now().timestamp_millis()) });
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(6 * 3600)) => {}
            _ = st.reindex.notified() => {}
        }
    }
}

pub fn remember_clip(s: &Storage, text: &str, limit: u32) -> Result<bool> {
    if text.trim().is_empty() || text.len() > 200_000 { return Ok(false); }
    let c = s.conn();
    c.execute("INSERT INTO clipboard (text) VALUES (?1) ON CONFLICT(text) DO UPDATE SET at=unixepoch()", [text])?;
    c.execute("DELETE FROM clipboard WHERE pinned=0 AND id NOT IN (SELECT id FROM clipboard WHERE pinned=0 ORDER BY at DESC, id DESC LIMIT ?1)", [limit])?;
    Ok(true)
}

pub fn clips(s: &Storage, q: &str) -> Result<Vec<Clip>> {
    let c = s.conn();
    let mut st = c.prepare_cached("SELECT id,text,pinned,at FROM clipboard WHERE ?1='' OR instr(lower(text), lower(?1))>0 ORDER BY pinned DESC, at DESC, id DESC LIMIT 300")?;
    let r = st.query_map([q], |r| Ok(Clip { id: r.get(0)?, text: r.get(1)?, pinned: r.get(2)?, at: r.get(3)? }))?;
    Ok(r.collect::<std::result::Result<_, _>>()?)
}

pub fn on_clipboard(app: &AppHandle) {
    let st = app.state::<AppState>();
    let c = st.config.get();
    if !c.modules.clipboard { return; }
    match platform::clipboard::read_text() {
        Ok(Some(t)) => match remember_clip(&st.store, &t, c.privacy.clipboard_limit) {
            Ok(true) => events::emit(app, events::CLIPBOARD, ()),
            Ok(false) => {}
            Err(e) => log::warn!("clipboard: {e}"),
        },
        Ok(None) => {}
        Err(e) => log::warn!("clipboard: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_searches_and_excludes() {
        let d = tempfile::tempdir().unwrap();
        for f in ["report_2026.txt", "reportX2026.txt", "node_modules/report.js", "sub/My Report.pdf"] {
            let p = d.path().join(f);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, "x").unwrap();
        }
        let s = Storage::memory();
        let roots = [d.path().to_string_lossy().to_string()];
        index(&s, &roots, &["node_modules".into()], &AtomicBool::new(false), |_| {}).unwrap();
        let names = |q: &str| search(&s, q, 50).unwrap().into_iter().map(|h| h.name).collect::<Vec<_>>();
        assert_eq!(names("report").len(), 3);
        assert_eq!(names("report_"), ["report_2026.txt"], "_ is literal, not a wildcard");
        assert_eq!(names("pdf my"), ["My Report.pdf"]);
        assert!(names("%").is_empty() && names("'; DROP TABLE files").is_empty());
    }

    #[test]
    fn clipboard_keeps_pins_and_drops_the_oldest() {
        let s = Storage::memory();
        for i in 0..5 { remember_clip(&s, &format!("item {i}"), 3).unwrap(); }
        assert_eq!(clips(&s, "").unwrap().len(), 3);
        let id = clips(&s, "item 2").unwrap()[0].id;
        s.conn().execute("UPDATE clipboard SET pinned=1 WHERE id=?1", [id]).unwrap();
        for i in 5..9 { remember_clip(&s, &format!("item {i}"), 3).unwrap(); }
        let all = clips(&s, "").unwrap();
        assert_eq!(all.len(), 4);
        assert!(all[0].pinned && all[0].text == "item 2");
        assert!(!remember_clip(&s, "  ", 3).unwrap());
    }
}
