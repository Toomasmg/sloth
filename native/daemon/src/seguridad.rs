//! El daemon corre como administrador y la app no: sin esto, el pipe nace con la etiqueta de integridad alta y Windows no
//! deja que la app (integridad media) le escriba. Se abre al usuario dueño del proceso y a nadie más (más SYSTEM y
//! Administradores), con la etiqueta media.

use std::ffi::c_void;
use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, HANDLE};
use windows_sys::Win32::Security::Authorization::{ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1};
use windows_sys::Win32::Security::{GetTokenInformation, TokenUser, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES, TOKEN_QUERY, TOKEN_USER};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

/// Los atributos viven lo que vive el proceso: cada instancia del pipe los vuelve a usar.
pub struct AtributosDelPipe(SECURITY_ATTRIBUTES);

unsafe impl Send for AtributosDelPipe {}
unsafe impl Sync for AtributosDelPipe {}

impl AtributosDelPipe {
    pub fn puntero(&'static self) -> *mut c_void {
        &self.0 as *const SECURITY_ATTRIBUTES as *mut c_void
    }
}

pub fn sddl_del_pipe(sid_usuario: &str) -> String {
    format!("D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;{sid_usuario})S:(ML;;NW;;;ME)")
}

fn sid_del_usuario() -> Result<String, String> {
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err(format!("OpenProcessToken: {}", std::io::Error::last_os_error()));
        }
        let mut largo = 0u32;
        GetTokenInformation(token, TokenUser, std::ptr::null_mut(), 0, &mut largo);
        let mut buf = vec![0u8; largo as usize];
        let ok = GetTokenInformation(token, TokenUser, buf.as_mut_ptr().cast(), largo, &mut largo);
        let err = std::io::Error::last_os_error();
        CloseHandle(token);
        if ok == 0 {
            return Err(format!("GetTokenInformation: {err}"));
        }
        let usuario = &*(buf.as_ptr() as *const TOKEN_USER);
        let mut texto: *mut u16 = std::ptr::null_mut();
        if ConvertSidToStringSidW(usuario.User.Sid, &mut texto) == 0 {
            return Err(format!("ConvertSidToStringSidW: {}", std::io::Error::last_os_error()));
        }
        let n = (0..).take_while(|&i| *texto.add(i) != 0).count();
        let sid = String::from_utf16_lossy(std::slice::from_raw_parts(texto, n));
        LocalFree(texto.cast());
        Ok(sid)
    }
}

pub fn atributos_del_pipe() -> Result<&'static AtributosDelPipe, String> {
    let sddl: Vec<u16> = sddl_del_pipe(&sid_del_usuario()?).encode_utf16().chain([0]).collect();
    let mut sd: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
    if unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(), SDDL_REVISION_1, &mut sd, std::ptr::null_mut()) } == 0 {
        return Err(format!("descriptor del pipe: {}", std::io::Error::last_os_error()));
    }
    let sa = SECURITY_ATTRIBUTES { nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32, lpSecurityDescriptor: sd, bInheritHandle: 0 };
    Ok(Box::leak(Box::new(AtributosDelPipe(sa))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_pipe_es_solo_del_usuario_con_etiqueta_media() {
        assert_eq!(sddl_del_pipe("S-1-5-21-1"), "D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;S-1-5-21-1)S:(ML;;NW;;;ME)");
    }

    #[test]
    fn arma_el_descriptor_con_el_usuario_real() {
        assert!(sid_del_usuario().unwrap().starts_with("S-1-"));
        assert!(atributos_del_pipe().is_ok());
    }
}
