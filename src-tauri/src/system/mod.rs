//! Live system readings. Pull-based: nothing is sampled unless a visible
//! widget or panel asks, and requests within a second share one sample.
use crate::platform::{self, Battery, Connection, Gpu};
use serde::Serialize;
use std::{sync::{Mutex, OnceLock}, time::{Duration, Instant}};
use sysinfo::{Disks, Networks, System};
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Disk { pub name: String, pub mount: String, #[ts(type = "number")] pub total: u64, #[ts(type = "number")] pub free: u64 }

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Stats {
    /** percent */ pub cpu: f64, pub cpu_name: String, pub cores: u32, #[ts(type = "number")] pub mem_used: u64, #[ts(type = "number")] pub mem_total: u64,
    /** bytes per second; null until two samples exist */ #[ts(type = "number | null")] pub down: Option<u64>, #[ts(type = "number | null")] pub up: Option<u64>,
    #[ts(type = "number")] pub uptime: u64, pub battery: Option<Battery>, pub connection: Option<Connection>, /** this app's own memory */ #[ts(type = "number")] pub own_memory: u64,
}

struct Inner { sys: System, nets: Networks, at: Instant, cached: Option<Stats> }
pub struct Sampler { inner: Mutex<Option<Inner>>, gpus: OnceLock<Vec<Gpu>> }

impl Default for Sampler { fn default() -> Self { Self { inner: Mutex::new(None), gpus: OnceLock::new() } } }

impl Sampler {
    pub fn stats(&self) -> Stats {
        let mut g = self.inner.lock().unwrap_or_else(|p| p.into_inner());
        let first = g.is_none();
        let i = g.get_or_insert_with(|| {
            let mut sys = System::new();
            sys.refresh_cpu_usage();
            Inner { sys, nets: Networks::new_with_refreshed_list(), at: Instant::now(), cached: None }
        });
        if first { std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL); }
        let dt = i.at.elapsed();
        if let Some(c) = &i.cached { if dt < Duration::from_millis(900) { return c.clone(); } }
        i.sys.refresh_cpu_usage();
        i.sys.refresh_memory();
        i.nets.refresh(true);
        i.at = Instant::now();
        // A long gap means the PC slept or nobody was watching: the rate would be meaningless.
        let rate = (!first && dt < Duration::from_secs(120)).then(|| {
            let (d, u) = i.nets.iter().filter(|(n, _)| !is_virtual(n)).fold((0, 0), |a, (_, n)| (a.0 + n.received(), a.1 + n.transmitted()));
            ((d as f64 / dt.as_secs_f64()) as u64, (u as f64 / dt.as_secs_f64()) as u64)
        });
        let pid = sysinfo::get_current_pid().ok();
        if let Some(p) = pid { i.sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[p]), true); }
        let s = Stats {
            cpu: (i.sys.global_cpu_usage() as f64 * 10.0).round() / 10.0,
            cpu_name: i.sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default(),
            cores: i.sys.cpus().len() as u32, mem_used: i.sys.used_memory(), mem_total: i.sys.total_memory(),
            down: rate.map(|r| r.0), up: rate.map(|r| r.1), uptime: System::uptime(),
            battery: platform::system::battery(), connection: platform::system::connection(),
            own_memory: pid.and_then(|p| i.sys.process(p)).map(|p| p.memory()).unwrap_or(0),
        };
        i.cached = Some(s.clone());
        s
    }
    pub fn gpus(&self) -> Vec<Gpu> { self.gpus.get_or_init(platform::system::gpus).clone() }
}

fn is_virtual(n: &str) -> bool {
    let n = n.to_lowercase();
    n == "lo" || ["loopback", "vethernet", "vmware", "virtualbox", "isatap", "teredo", "wfp", "qos", "npcap"].iter().any(|v| n.contains(v))
}

pub fn disks() -> Vec<Disk> {
    let mut v: Vec<Disk> = Disks::new_with_refreshed_list().iter().filter(|d| d.total_space() > 0).map(|d| Disk {
        name: d.name().to_string_lossy().into(), mount: d.mount_point().to_string_lossy().into(), total: d.total_space(), free: d.available_space(),
    }).collect();
    v.sort_by(|a, b| a.mount.cmp(&b.mount));
    v.dedup_by(|a, b| a.mount == b.mount);
    v
}

#[cfg(test)]
mod tests {
    #[test]
    fn readings_are_plausible() {
        let s = super::Sampler::default();
        let a = s.stats();
        assert!(a.down.is_none(), "no rate is claimed from a single sample");
        assert!((0.0..=100.0).contains(&a.cpu) && a.mem_used <= a.mem_total && a.mem_total > 0);
    }
}
