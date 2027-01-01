//! Local log file only. Starts over when it passes 1 MB; never leaves the PC.
use std::{io::Write, path::Path, sync::Mutex};
struct L(Mutex<std::fs::File>);
impl log::Log for L {
    fn enabled(&self, m: &log::Metadata) -> bool { m.level() <= if m.target().starts_with("tessera") { log::Level::Info } else { log::Level::Warn } }
    fn log(&self, r: &log::Record) {
        if !self.enabled(r.metadata()) { return; }
        let line = format!("{} {:5} {}\n", chrono::Local::now().format("%F %T"), r.level(), r.args());
        if cfg!(debug_assertions) { eprint!("{line}"); }
        if let Ok(mut f) = self.0.lock() { let _ = f.write_all(line.as_bytes()); }
    }
    fn flush(&self) {}
}
pub fn init(dir: &Path) {
    let _ = std::fs::create_dir_all(dir);
    let p = dir.join("tessera.log");
    let big = std::fs::metadata(&p).is_ok_and(|m| m.len() > 1_000_000);
    if let Ok(f) = std::fs::OpenOptions::new().create(true).write(true).append(!big).truncate(big).open(p) {
        if log::set_boxed_logger(Box::new(L(Mutex::new(f)))).is_ok() { log::set_max_level(log::LevelFilter::Info); }
    }
}
