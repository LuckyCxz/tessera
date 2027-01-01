use crate::error::{Error, Result};
use winreg::{enums::*, RegKey};
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

/// Per-user entry: no administrator rights, and visible in Task Manager.
pub fn set(on: bool, minimized: bool) -> Result<()> {
    let (k, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(RUN)?;
    if on {
        let exe = std::env::current_exe()?;
        k.set_value("Tessera", &format!("\"{}\"{}", exe.display(), if minimized { " --minimized" } else { "" }))?;
    } else if let Err(e) = k.delete_value("Tessera") {
        if e.kind() != std::io::ErrorKind::NotFound { return Err(e.into()); }
    }
    if enabled() == on { Ok(()) } else { Err(Error::msg("Windows did not save the startup setting")) }
}
/// Gives our notifications a name and icon without needing an installer.
pub fn register_identity(id: &str, icon: &std::path::Path) -> Result<()> {
    let (k, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(format!(r"Software\Classes\AppUserModelId\{id}"))?;
    k.set_value("DisplayName", &"Tessera")?;
    k.set_value("IconUri", &icon.to_string_lossy().as_ref())?;
    Ok(())
}
pub fn enabled() -> bool {
    RegKey::predef(HKEY_CURRENT_USER).open_subkey(RUN).and_then(|k| k.get_value::<String, _>("Tessera")).is_ok()
}
