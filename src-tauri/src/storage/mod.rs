//! SQLite persistence. Structured features get their own tables; everything
//! that is a small user document (tasks, layouts, themes…) goes through `Repo`.
use crate::error::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Serialize};
use std::{path::Path, sync::{Mutex, MutexGuard}};

const MIGRATIONS: &[&str] = &["
    CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE docs (
        collection TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL,
        updated INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (collection, id)
    );
    CREATE TABLE clipboard (
        id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL UNIQUE,
        pinned INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE files (
        path TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL,
        modified INTEGER NOT NULL, dir INTEGER NOT NULL, root TEXT NOT NULL
    );
    CREATE INDEX files_name ON files (name COLLATE NOCASE);
    CREATE TABLE secrets (name TEXT PRIMARY KEY, blob BLOB NOT NULL);
"];

/// A user document stored as JSON in its own collection.
pub trait Entity: Serialize + DeserializeOwned {
    const COLLECTION: &'static str;
    fn id(&self) -> &str;
}

pub struct Storage(Mutex<Connection>);

impl Storage {
    pub fn open(path: &Path) -> Result<Self> {
        let c = Connection::open(path)?;
        c.pragma_update(None, "journal_mode", "WAL")?;
        c.pragma_update(None, "synchronous", "NORMAL")?;
        Self::init(c)
    }

    #[cfg(test)]
    pub fn memory() -> Self {
        Self::init(Connection::open_in_memory().unwrap()).unwrap()
    }

    fn init(mut c: Connection) -> Result<Self> {
        let v: usize = c.pragma_query_value(None, "user_version", |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(v) {
            let tx = c.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", i + 1)?;
            tx.commit()?;
        }
        Ok(Self(Mutex::new(c)))
    }

    /// A panic while holding the lock must not take the database down with it.
    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn get<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>> {
        let s: Option<String> = self.conn().query_row("SELECT value FROM kv WHERE key=?1", [key], |r| r.get(0)).optional()?;
        Ok(match s { Some(s) => Some(serde_json::from_str(&s)?), None => None })
    }

    pub fn set<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        self.conn().execute(
            "INSERT INTO kv VALUES (?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, serde_json::to_string(value)?],
        )?;
        Ok(())
    }

    /// Documents that no longer parse are skipped, so one bad row never hides the rest.
    pub fn list<T: Entity>(&self) -> Result<Vec<T>> {
        let c = self.conn();
        let mut q = c.prepare_cached("SELECT json FROM docs WHERE collection=?1 ORDER BY rowid")?;
        let rows = q.query_map([T::COLLECTION], |r| r.get::<_, String>(0))?;
        let mut out = vec![];
        for r in rows {
            match serde_json::from_str(&r?) {
                Ok(v) => out.push(v),
                Err(e) => log::warn!("skipping unreadable {} entry: {e}", T::COLLECTION),
            }
        }
        Ok(out)
    }

    pub fn find<T: Entity>(&self, id: &str) -> Result<Option<T>> {
        let s: Option<String> = self.conn()
            .query_row("SELECT json FROM docs WHERE collection=?1 AND id=?2", [T::COLLECTION, id], |r| r.get(0)).optional()?;
        Ok(match s { Some(s) => Some(serde_json::from_str(&s)?), None => None })
    }

    pub fn put<T: Entity>(&self, v: &T) -> Result<()> {
        self.conn().execute(
            "INSERT INTO docs (collection,id,json) VALUES (?1,?2,?3)
             ON CONFLICT(collection,id) DO UPDATE SET json=excluded.json, updated=unixepoch()",
            params![T::COLLECTION, v.id(), serde_json::to_string(v)?],
        )?;
        Ok(())
    }

    pub fn delete<T: Entity>(&self, id: &str) -> Result<()> {
        self.conn().execute("DELETE FROM docs WHERE collection=?1 AND id=?2", [T::COLLECTION, id])?;
        Ok(())
    }

    /// Writes a consistent copy of the database (used for backups). Secrets,
    /// clipboard history and the file index are left out on purpose.
    pub fn backup_to(&self, path: &Path) -> Result<()> {
        if path.exists() { std::fs::remove_file(path)?; }
        self.conn().execute("VACUUM INTO ?1", [path.to_string_lossy()])?;
        let c = Connection::open(path)?;
        c.execute_batch("DELETE FROM secrets; DELETE FROM clipboard; DELETE FROM files; VACUUM;")?;
        Ok(())
    }

    /// Replaces settings and documents with those from a backup file.
    pub fn restore_from(&self, path: &Path) -> Result<()> {
        {
            let src = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            let v: usize = src.pragma_query_value(None, "user_version", |r| r.get(0))
                .map_err(|_| crate::Error::msg("That file is not a Tessera backup"))?;
            if v == 0 || v > MIGRATIONS.len() {
                return Err(crate::Error::msg("That backup was made by a different version of Tessera"));
            }
            src.query_row("SELECT count(*) FROM docs", [], |_| Ok(()))?;
        }
        let c = self.conn();
        c.execute("ATTACH ?1 AS bak", [path.to_string_lossy()])?;
        let r = c.execute_batch(
            "BEGIN; DELETE FROM kv; INSERT INTO kv SELECT key,value FROM bak.kv;
             DELETE FROM docs; INSERT INTO docs SELECT collection,id,json,updated FROM bak.docs; COMMIT;");
        if r.is_err() { let _ = c.execute_batch("ROLLBACK"); }
        let _ = c.execute_batch("DETACH bak");
        Ok(r?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::productivity::Note;

    fn note(id: &str, body: &str) -> Note {
        Note { id: id.into(), title: "t".into(), body: body.into(), pinned: false, updated: 0 }
    }

    #[test]
    fn docs_round_trip_and_survive_bad_rows() {
        let s = Storage::memory();
        s.put(&note("a", "1")).unwrap();
        s.put(&note("a", "2")).unwrap();
        s.conn().execute("INSERT INTO docs (collection,id,json) VALUES ('notes','bad','{')", []).unwrap();
        let all = s.list::<Note>().unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].body, "2");
        s.delete::<Note>("a").unwrap();
        assert!(s.find::<Note>("a").unwrap().is_none());
    }

    #[test]
    fn backup_restores_documents_but_never_contains_secrets() {
        let dir = tempfile::tempdir().unwrap();
        let s = Storage::open(&dir.path().join("a.db")).unwrap();
        s.put(&note("a", "keep")).unwrap();
        s.conn().execute("INSERT INTO secrets VALUES ('k', x'00')", []).unwrap();
        s.conn().execute("INSERT INTO clipboard (text) VALUES ('private')", []).unwrap();
        let bak = dir.path().join("b.tessera-backup");
        s.backup_to(&bak).unwrap();
        let n: i64 = Connection::open(&bak).unwrap()
            .query_row("SELECT (SELECT count(*) FROM secrets)+(SELECT count(*) FROM clipboard)", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
        s.delete::<Note>("a").unwrap();
        s.restore_from(&bak).unwrap();
        assert_eq!(s.find::<Note>("a").unwrap().unwrap().body, "keep");
    }

    #[test]
    fn restore_rejects_other_files() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("x");
        std::fs::write(&p, b"not a database, just some text that is long enough").unwrap();
        assert!(Storage::memory().restore_from(&p).is_err());
    }
}
