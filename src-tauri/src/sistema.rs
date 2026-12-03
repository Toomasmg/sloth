//! Lo que la app pregunta al sistema: el tema, si hay corriente y la RAM.
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager, Theme};

pub fn es_oscuro(t: Theme) -> bool {
    t == Theme::Dark
}

#[cfg(windows)]
pub fn con_corriente() -> Option<bool> {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut s = SYSTEM_POWER_STATUS { ACLineStatus: 255, BatteryFlag: 0, BatteryLifePercent: 0, SystemStatusFlag: 0, BatteryLifeTime: 0, BatteryFullLifeTime: 0 };
    // SAFETY: `s` es un SYSTEM_POWER_STATUS válido y vive durante la llamada.
    let ok = unsafe { GetSystemPowerStatus(&mut s) };
    (ok != 0 && s.ACLineStatus != 255).then_some(s.ACLineStatus == 1)
}

#[cfg(not(windows))]
pub fn con_corriente() -> Option<bool> {
    None
}

/// Cuánto hace que nadie toca el teclado ni el mouse.
#[cfg(windows)]
pub fn inactivo_ms() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut u = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    // SAFETY: `u` es un LASTINPUTINFO válido con su tamaño puesto, como pide la API.
    if unsafe { GetLastInputInfo(&mut u) } == 0 {
        return 0;
    }
    // Los dos contadores dan la vuelta cada 49 días: la resta con vuelta sigue siendo correcta.
    u64::from(unsafe { GetTickCount() }.wrapping_sub(u.dwTime))
}

#[cfg(not(windows))]
pub fn inactivo_ms() -> u64 {
    0
}

/// La RAM física en MB, como `os.totalmem()` de Node.
#[cfg(windows)]
pub fn ram_total_mb() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    // SAFETY: MEMORYSTATUSEX es POD; se pone dwLength antes de la llamada, como pide la API.
    let mut m: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    // SAFETY: `m` es válido y vive durante la llamada.
    let ok = unsafe { GlobalMemoryStatusEx(&mut m) };
    if ok == 0 {
        0
    } else {
        m.ullTotalPhys / 1024 / 1024
    }
}

#[cfg(not(windows))]
pub fn ram_total_mb() -> u64 {
    0
}

/// Cada 15 s mira si hay corriente: al enchufar o desenchufar, «rendimiento» aplica el límite de esa energía.
pub fn vigilar_energia(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut anterior: Option<bool> = None;
        loop {
            let ahora = con_corriente();
            if ahora != anterior {
                if let (Some(c), Some(n)) = (ahora, app.try_state::<Arc<crate::nucleo::Nucleo>>()) {
                    n.rendimiento.al_cambiar_energia(!c);
                }
                anterior = ahora;
            }
            std::thread::sleep(Duration::from_secs(15));
        }
    });
}
