//! Validation for anything that comes from outside the app: paths, imported
//! media and theme archives. Nothing imported is ever executed.
use crate::error::{Error, Result};
use std::{io::Read, path::{Component, Path, PathBuf}};

pub const MAX_IMAGE: u64 = 80 * 1024 * 1024;
pub const MAX_VIDEO: u64 = 2 * 1024 * 1024 * 1024;
/// Decoded size cap: a tiny file can otherwise expand into gigabytes of pixels.
pub const MAX_PIXELS: u64 = 120_000_000;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum MediaType { Image, Animated, Video }

/// Identifies media by content, not by its extension.
pub fn sniff(head: &[u8]) -> Option<(MediaType, &'static str)> {
    use MediaType::*;
    if head.starts_with(b"\x89PNG\r\n\x1a\n") { return Some((Image, "png")); }
    if head.starts_with(b"\xff\xd8\xff") { return Some((Image, "jpg")); }
    if head.starts_with(b"GIF8") { return Some((Animated, "gif")); }
    if head.starts_with(b"BM") { return Some((Image, "bmp")); }
    if head.len() >= 12 && &head[..4] == b"RIFF" && &head[8..12] == b"WEBP" {
        let anim = head.len() > 20 && &head[12..16] == b"VP8X" && head[20] & 2 != 0;
        return Some((if anim { Animated } else { Image }, "webp"));
    }
    if head.len() >= 12 && &head[4..8] == b"ftyp" { return Some((Video, "mp4")); }
    if head.starts_with(b"\x1a\x45\xdf\xa3") { return Some((Video, "webm")); }
    None
}

pub fn check_media(path: &Path) -> Result<(MediaType, &'static str)> {
    let path = existing(path)?;
    let meta = std::fs::metadata(&path)?;
    if !meta.is_file() { return Err(Error::msg("That is a folder, not a file")); }
    let mut head = [0u8; 64];
    let n = std::fs::File::open(&path)?.read(&mut head)?;
    let (ty, ext) = sniff(&head[..n]).ok_or_else(|| Error::msg("Unsupported file. Use PNG, JPEG, WebP, BMP, GIF, MP4 or WebM."))?;
    let max = if ty == MediaType::Video { MAX_VIDEO } else { MAX_IMAGE };
    if meta.len() > max { return Err(Error::msg(format!("That file is too large (limit {} MB)", max / 1024 / 1024))); }
    if ty != MediaType::Video {
        let (w, h) = image::ImageReader::open(&path)?.with_guessed_format()?.into_dimensions()?;
        if w as u64 * h as u64 > MAX_PIXELS { return Err(Error::msg("That image has too many pixels")); }
    }
    Ok((ty, ext))
}

/// An absolute, existing, local path. Network shares and device paths are
/// refused because merely opening one can leak Windows credentials.
pub fn existing(path: &Path) -> Result<PathBuf> {
    let s = path.to_string_lossy();
    if s.contains('\0') || s.starts_with(r"\\") || s.starts_with("//") {
        return Err(Error::msg("Network and device paths are not allowed here"));
    }
    if !path.is_absolute() { return Err(Error::msg("Choose a full path")); }
    if path.components().any(|c| matches!(c, Component::ParentDir)) { return Err(Error::msg("That path is not allowed")); }
    if !path.exists() { return Err(Error::msg(format!("{s} no longer exists"))); }
    Ok(path.to_path_buf())
}

/// Names inside a theme archive: `assets/<plain file name>` only.
pub fn archive_asset(name: &str) -> Result<&str> {
    let file = name.strip_prefix("assets/").ok_or_else(|| Error::msg(format!("Unexpected file in theme: {name}")))?;
    plain_name(file)?;
    Ok(file)
}

pub fn plain_name(n: &str) -> Result<()> {
    let ok = !n.is_empty() && n.len() <= 120 && !n.starts_with('.') && !n.ends_with('.')
        && n.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
    if ok { Ok(()) } else { Err(Error::msg(format!("Unsafe file name: {n}"))) }
}

/// Only schemes a shortcut can reasonably need; never `file:` or custom handlers.
pub fn web_url(u: &str) -> Result<&str> {
    let l = u.to_ascii_lowercase();
    if (l.starts_with("https://") || l.starts_with("http://")) && !u.chars().any(|c| c.is_control() || c == '"' || c == ' ') {
        Ok(u)
    } else { Err(Error::msg("Only http and https links are allowed")) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_dangerous_paths() {
        for p in [r"\\server\share\a.png", r"\\.\PhysicalDrive0", "//host/x", "relative.png", "/tmp/../etc/passwd"] {
            assert!(existing(Path::new(p)).is_err(), "{p}");
        }
    }

    #[test]
    fn archive_names_cannot_escape() {
        assert!(archive_asset("assets/wall.png").is_ok());
        for n in ["../x", "assets/../x", "assets/a/b.png", "assets/", "C:\\x", "assets/..", "run.exe", "assets/a b"] {
            assert!(archive_asset(n).is_err(), "{n}");
        }
    }

    #[test]
    fn sniffs_content_not_extension() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("evil.png");
        std::fs::write(&p, b"MZ\x90\x00 executable").unwrap();
        assert!(check_media(&p).is_err());
        assert_eq!(sniff(b"\0\0\0\x18ftypmp42").unwrap().0, MediaType::Video);
    }

    #[test]
    fn urls() {
        assert!(web_url("https://example.com/a").is_ok());
        for u in ["javascript:alert(1)", "file:///c:/x.exe", "ms-settings:", "https://a b"] { assert!(web_url(u).is_err()); }
    }
}
