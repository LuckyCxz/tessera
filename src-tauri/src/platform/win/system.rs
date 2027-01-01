use super::{unwide, Com};
use crate::{error::{Error, Result}, platform::*};
use windows::{core::{w, BSTR, PCWSTR}, Devices::Radios as R, Networking::Connectivity as N, Win32::{
    Devices::Display::*, Foundation::*, Graphics::{Dxgi::*, Gdi::*},
    Media::Audio::{Endpoints::IAudioEndpointVolume, *}, Security::*,
    System::{Com::{StructuredStorage::*, *}, Power::*, Shutdown::*, Threading::*, Variant::*, Wmi::*},
}};

fn endpoint() -> Result<(IAudioEndpointVolume, String)> {
    unsafe {
        let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let d = e.GetDefaultAudioEndpoint(eRender, eMultimedia).map_err(|_| Error::msg("No sound output device is connected"))?;
        let name = d.OpenPropertyStore(STGM_READ)
            .and_then(|s| s.GetValue(&windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName))
            .map(|v| v.to_string()).unwrap_or_default();
        Ok((d.Activate(CLSCTX_ALL, None)?, name))
    }
}
fn read_volume(v: &IAudioEndpointVolume, device: String) -> Result<Volume> {
    unsafe { Ok(Volume { level: (v.GetMasterVolumeLevelScalar()? * 100.0).round() as f64, muted: v.GetMute()?.as_bool(), device }) }
}
pub fn volume() -> Result<Volume> { let _c = Com::new(); let (v, n) = endpoint()?; read_volume(&v, n) }
/// Every setter returns what Windows reports afterwards, not what was asked for.
pub fn set_volume(level: f64) -> Result<Volume> {
    let _c = Com::new();
    let (v, n) = endpoint()?;
    unsafe { v.SetMasterVolumeLevelScalar((level.clamp(0.0, 100.0) / 100.0) as f32, std::ptr::null())?; }
    read_volume(&v, n)
}
pub fn set_muted(muted: bool) -> Result<Volume> {
    let _c = Com::new();
    let (v, n) = endpoint()?;
    unsafe { v.SetMute(muted, std::ptr::null())?; }
    read_volume(&v, n)
}

// ── Brightness: WMI for built-in panels, DDC/CI for external monitors ──

fn wmi() -> Result<IWbemServices> {
    unsafe {
        let l: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
        let s = l.ConnectServer(&BSTR::from(r"root\wmi"), &BSTR::new(), &BSTR::new(), &BSTR::new(), 0, &BSTR::new(), None)?;
        CoSetProxyBlanket(&s, 10, 0, None, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE, None, EOAC_NONE)?;
        Ok(s)
    }
}
fn wmi_first(s: &IWbemServices, q: &str) -> Result<Option<IWbemClassObject>> {
    unsafe {
        let e = s.ExecQuery(&BSTR::from("WQL"), &BSTR::from(q), WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY, None)?;
        let mut o = [None];
        let mut n = 0;
        let _ = e.Next(3000, &mut o, &mut n);
        Ok(o[0].take())
    }
}
fn internal() -> Result<f64> {
    let s = wmi()?;
    let o = wmi_first(&s, "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE")?.ok_or(Error::Unsupported("Built-in display brightness"))?;
    let mut v = VARIANT::default();
    unsafe { o.Get(w!("CurrentBrightness"), 0, &mut v, None, None)?; }
    Ok(u32::try_from(&v).map_err(|_| Error::msg("Brightness could not be read"))? as f64)
}
fn set_internal(level: u8) -> Result<()> {
    unsafe {
        let s = wmi()?;
        let o = wmi_first(&s, "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE")?.ok_or(Error::Unsupported("Built-in display brightness"))?;
        let mut path = VARIANT::default();
        o.Get(w!("__PATH"), 0, &mut path, None, None)?;
        let path = BSTR::try_from(&path)?;
        let mut class = None;
        s.GetObject(&BSTR::from("WmiMonitorBrightnessMethods"), WBEM_GENERIC_FLAG_TYPE(0), None, Some(&mut class), None)?;
        let mut sig = None;
        class.ok_or(Error::Unsupported("Built-in display brightness"))?.GetMethod(w!("WmiSetBrightness"), 0, &mut sig, std::ptr::null_mut())?;
        let args = sig.ok_or(Error::Unsupported("Built-in display brightness"))?.SpawnInstance(0)?;
        args.Put(w!("Timeout"), 0, &VARIANT::from(1i32), 0)?;
        args.Put(w!("Brightness"), 0, &VARIANT::from(level), 0)?;
        s.ExecMethod(&path, &BSTR::from("WmiSetBrightness"), WBEM_GENERIC_FLAG_TYPE(0), None, &args, None, None)?;
    }
    Ok(())
}

fn externals<T>(mut f: impl FnMut(u32, &PHYSICAL_MONITOR) -> Option<T>) -> Vec<T> {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> windows::core::BOOL {
        (*(out.0 as *mut Vec<HMONITOR>)).push(m);
        true.into()
    }
    let (mut mons, mut out, mut idx) = (Vec::<HMONITOR>::new(), vec![], 0);
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut mons as *mut _ as isize));
        for m in mons {
            let mut n = 0;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(m, &mut n).is_err() || n == 0 { continue; }
            let mut p = vec![PHYSICAL_MONITOR::default(); n as usize];
            if GetPhysicalMonitorsFromHMONITOR(m, &mut p).is_err() { continue; }
            for x in &p { if let Some(v) = f(idx, x) { out.push(v); } idx += 1; }
            let _ = DestroyPhysicalMonitors(&p);
        }
    }
    out
}
fn ddc(p: &PHYSICAL_MONITOR) -> Option<(u32, u32, u32)> {
    let (mut lo, mut cur, mut hi) = (0, 0, 0);
    let h = p.hPhysicalMonitor;
    (unsafe { GetMonitorBrightness(h, &mut lo, &mut cur, &mut hi) } != 0 && hi > lo).then_some((lo, cur, hi))
}

pub fn brightness() -> Result<Vec<Brightness>> {
    let _c = Com::new();
    let mut out = vec![];
    if let Ok(level) = internal() { out.push(Brightness { kind: "internal".into(), name: "Built-in display".into(), index: 0, level }); }
    out.extend(externals(|index, p| {
        let (lo, cur, hi) = ddc(p)?;
        let d = p.szPhysicalMonitorDescription;
        Some(Brightness { kind: "external".into(), name: unwide(&d), index, level: ((cur - lo) as f64 * 100.0 / (hi - lo) as f64).round() })
    }));
    Ok(out)
}
pub fn set_brightness(kind: &str, index: u32, level: f64) -> Result<f64> {
    let _c = Com::new();
    let level = level.clamp(0.0, 100.0);
    if kind == "internal" { set_internal(level as u8)?; return internal(); }
    externals(|i, p| {
        if i != index { return None; }
        let (lo, _, hi) = ddc(p)?;
        let v = lo + ((hi - lo) as f64 * level / 100.0).round() as u32;
        if unsafe { SetMonitorBrightness(p.hPhysicalMonitor, v) } == 0 { return None; }
        let (lo, cur, hi) = ddc(p)?;
        Some(((cur - lo) as f64 * 100.0 / (hi - lo) as f64).round())
    }).pop().ok_or_else(|| Error::msg("The monitor did not accept the change"))
}

// ── Radios ──

fn radio_list() -> Result<Vec<R::Radio>> { Ok(R::Radio::GetRadiosAsync()?.join()?.into_iter().collect()) }
fn kind(r: &R::Radio) -> Option<&'static str> {
    match r.Kind().ok()? { R::RadioKind::WiFi => Some("wifi"), R::RadioKind::Bluetooth => Some("bluetooth"), _ => None }
}
pub fn radios() -> Result<Vec<Radio>> {
    Ok(radio_list()?.iter().filter_map(|r| Some(Radio {
        kind: kind(r)?.into(), name: r.Name().ok()?.to_string(),
        state: match r.State().ok()? { R::RadioState::On => "on", R::RadioState::Off => "off", _ => "disabled" }.into(),
    })).collect())
}
pub fn set_radio(k: &str, on: bool) -> Result<Vec<Radio>> {
    if R::Radio::RequestAccessAsync()?.join()? != R::RadioAccessStatus::Allowed {
        return Err(Error::msg("Windows is not letting apps control radios. Check Windows Settings, Privacy & security, Radios."));
    }
    let r = radio_list()?.into_iter().find(|r| kind(r) == Some(k)).ok_or(Error::Unsupported("That radio"))?;
    let s = r.SetStateAsync(if on { R::RadioState::On } else { R::RadioState::Off })?.join()?;
    if s != R::RadioAccessStatus::Allowed { return Err(Error::msg("Windows refused the change")); }
    radios()
}

// ── Power ──

pub fn power(a: PowerAction) -> Result<()> {
    unsafe {
        match a {
            PowerAction::Lock => LockWorkStation()?,
            PowerAction::Sleep => if !SetSuspendState(false, false, false) { return Err(windows::core::Error::from_thread().into()); },
            _ => {
                let mut t = HANDLE::default();
                OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut t)?;
                let mut tp = TOKEN_PRIVILEGES { PrivilegeCount: 1, ..Default::default() };
                tp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;
                let r = LookupPrivilegeValueW(None, SE_SHUTDOWN_NAME, &mut tp.Privileges[0].Luid)
                    .and_then(|_| AdjustTokenPrivileges(t, false, Some(&tp), 0, None, None));
                let _ = CloseHandle(t);
                r?;
                let why = SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED;
                // No "force" flag: apps may still ask the user to save work.
                ExitWindowsEx(match a { PowerAction::Restart => EWX_REBOOT, PowerAction::SignOut => EWX_LOGOFF, _ => EWX_POWEROFF }, why)?;
            }
        }
    }
    Ok(())
}

pub fn battery() -> Option<Battery> {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s).ok()?; }
    if s.BatteryFlag & 128 != 0 || s.BatteryFlag == 255 || s.BatteryLifePercent == 255 { return None; }
    Some(Battery {
        percent: s.BatteryLifePercent, charging: s.BatteryFlag & 8 != 0, plugged_in: s.ACLineStatus == 1,
        remaining: (s.BatteryLifeTime != u32::MAX).then_some(s.BatteryLifeTime),
    })
}

pub fn gpus() -> Vec<Gpu> {
    let mut out: Vec<Gpu> = vec![];
    unsafe {
        let Ok(f) = CreateDXGIFactory1::<IDXGIFactory1>() else { return out };
        let mut i = 0;
        while let Ok(a) = f.EnumAdapters1(i) {
            i += 1;
            let Ok(d) = a.GetDesc1() else { continue };
            if d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 { continue; }
            let g = Gpu { name: unwide(&d.Description), memory: d.DedicatedVideoMemory as u64 };
            if !out.iter().any(|o| o.name == g.name) { out.push(g); }
        }
    }
    out
}

pub fn connection() -> Option<Connection> {
    let Ok(p) = N::NetworkInformation::GetInternetConnectionProfile() else {
        return Some(Connection { online: false, name: String::new(), kind: "other".into(), bars: None });
    };
    let online = p.GetNetworkConnectivityLevel().ok()? == N::NetworkConnectivityLevel::InternetAccess;
    let wifi = p.IsWlanConnectionProfile().unwrap_or(false);
    let kind = if wifi { "wifi" } else if p.IsWwanConnectionProfile().unwrap_or(false) { "mobile" } else {
        match p.NetworkAdapter().and_then(|a| a.IanaInterfaceType()) { Ok(6) => "ethernet", _ => "other" }
    };
    Some(Connection {
        online, kind: kind.into(), name: p.ProfileName().map(|n| n.to_string()).unwrap_or_default(),
        bars: if wifi { p.GetSignalBars().and_then(|b| b.Value()).ok() } else { None },
    })
}
#[allow(unused)] fn _keep(_: PCWSTR, _: PROPVARIANT) {}
