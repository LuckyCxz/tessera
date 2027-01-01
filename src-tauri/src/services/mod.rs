//! Runs each module in isolation. A panic or error stops only that module; it
//! is restarted with growing delays and its state is shown in Settings.
pub mod online;

use crate::{error::Result, events};
use futures_util::FutureExt;
use serde::Serialize;
use std::{collections::BTreeMap, future::Future, panic::AssertUnwindSafe, sync::Mutex, time::{Duration, Instant}};
use tauri::{async_runtime::JoinHandle, AppHandle, Manager};
use ts_rs::TS;

const MAX_RESTARTS: u32 = 5;

#[derive(Clone, Debug, PartialEq, Serialize, TS)] #[ts(export)]
pub struct ModuleStatus { pub name: String, /** running | stopped | restarting | failed */ pub state: String, pub error: Option<String>, pub restarts: u32 }

#[derive(Default)]
pub struct Supervisor { tasks: Mutex<BTreeMap<&'static str, JoinHandle<()>>>, status: Mutex<BTreeMap<&'static str, ModuleStatus>> }

impl Supervisor {
    pub fn status(&self) -> Vec<ModuleStatus> { self.status.lock().unwrap_or_else(|p| p.into_inner()).values().cloned().collect() }

    fn report(&self, app: &AppHandle, name: &'static str, state: &str, error: Option<String>, restarts: u32) {
        let s = ModuleStatus { name: name.into(), state: state.into(), error, restarts };
        self.status.lock().unwrap_or_else(|p| p.into_inner()).insert(name, s);
        events::emit(app, events::MODULES, self.status());
    }

    /// Idempotent: does nothing when the module is already running.
    pub fn start<F, Fut>(&self, app: &AppHandle, name: &'static str, f: F)
    where F: Fn(AppHandle) -> Fut + Send + 'static, Fut: Future<Output = Result<()>> + Send + 'static {
        let mut tasks = self.tasks.lock().unwrap_or_else(|p| p.into_inner());
        if tasks.get(name).is_some_and(|t| !t.inner().is_finished()) { return; }
        let app = app.clone();
        tasks.insert(name, tauri::async_runtime::spawn(async move {
            let sup = || app.state::<crate::AppState>();
            let mut restarts = 0;
            loop {
                sup().supervisor.report(&app, name, "running", None, restarts);
                let began = Instant::now();
                let err = match AssertUnwindSafe(f(app.clone())).catch_unwind().await {
                    Ok(Ok(())) => return sup().supervisor.report(&app, name, "stopped", None, restarts),
                    Ok(Err(e)) => e.to_string(),
                    Err(_) => "the module crashed".to_string(),
                };
                log::error!("module {name}: {err}");
                restarts = if began.elapsed() > Duration::from_secs(300) { 1 } else { restarts + 1 };
                if restarts > MAX_RESTARTS { return sup().supervisor.report(&app, name, "failed", Some(err), restarts - 1); }
                sup().supervisor.report(&app, name, "restarting", Some(err), restarts);
                tokio::time::sleep(Duration::from_secs(1 << restarts)).await;
            }
        }));
    }

    pub fn stop(&self, app: &AppHandle, name: &'static str) {
        if let Some(t) = self.tasks.lock().unwrap_or_else(|p| p.into_inner()).remove(name) {
            t.abort();
            self.report(app, name, "stopped", None, 0);
        }
    }

    pub fn stop_all(&self) {
        for (_, t) in std::mem::take(&mut *self.tasks.lock().unwrap_or_else(|p| p.into_inner())) { t.abort(); }
    }
}

/// Bridges a blocking Windows event loop into a supervised module. The thread
/// sleeps inside Windows until something happens.
pub async fn thread(name: &str, f: impl FnOnce() -> Result<()> + Send + 'static) -> Result<()> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::Builder::new().name(name.into()).spawn(move || {
        let r = std::panic::catch_unwind(AssertUnwindSafe(f)).unwrap_or_else(|_| Err(crate::Error::msg("the module crashed")));
        let _ = tx.send(r);
    })?;
    rx.await.unwrap_or_else(|_| Err(crate::Error::msg("the module stopped unexpectedly")))
}
