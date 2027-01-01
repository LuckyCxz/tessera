//! DPAPI: only this Windows account on this PC can decrypt the result.
use crate::error::Result;
use windows::{core::w, Win32::{Foundation::{LocalFree, HLOCAL}, Security::Cryptography::*}};

fn take(b: CRYPT_INTEGER_BLOB) -> Vec<u8> {
    unsafe {
        let v = std::slice::from_raw_parts(b.pbData, b.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(b.pbData as _)));
        v
    }
}
fn blob(d: &[u8]) -> CRYPT_INTEGER_BLOB { CRYPT_INTEGER_BLOB { cbData: d.len() as u32, pbData: d.as_ptr() as *mut u8 } }

pub fn protect(data: &[u8]) -> Result<Vec<u8>> {
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe { CryptProtectData(&blob(data), w!("Tessera"), None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)?; }
    Ok(take(out))
}
pub fn unprotect(data: &[u8]) -> Result<Vec<u8>> {
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe { CryptUnprotectData(&blob(data), None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)?; }
    Ok(take(out))
}

#[cfg(test)]
mod tests {
    #[test]
    fn round_trip() {
        let e = super::protect(b"api-key").unwrap();
        assert!(!e.windows(7).any(|w| w == b"api-key"));
        assert_eq!(super::unprotect(&e).unwrap(), b"api-key");
    }
}
