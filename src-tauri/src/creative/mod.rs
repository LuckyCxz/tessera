//! Creative workspace documents. Drawing happens in the frontend; Rust owns
//! validation, storage and export.
use crate::{error::{Error, Result}, security, storage::Entity, AppState};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Project {
    pub id: String, pub name: String, pub width: f64, pub height: f64, pub background: String,
    #[ts(type = "import('../creative').Element[]")] pub elements: Value,
    pub palette: Vec<String>, pub thumb: Option<String>, #[ts(type = "number")] pub updated: i64,
}
impl Entity for Project { const COLLECTION: &'static str = "projects"; fn id(&self) -> &str { &self.id } }

#[derive(Clone, Debug, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Collection { pub id: String, pub name: String, /** asset file names */ pub images: Vec<String> }
impl Entity for Collection { const COLLECTION: &'static str = "collections"; fn id(&self) -> &str { &self.id } }

#[derive(Clone, Debug, Serialize, TS)]
#[ts(export)]
pub struct Asset { pub file: String, pub width: u32, pub height: u32 }

/// Copies an image into the library after checking its real content.
pub fn import(st: &AppState, src: &Path) -> Result<Asset> {
    let (ty, ext) = security::check_media(src)?;
    if ty == security::MediaType::Video { return Err(Error::msg("The workspace accepts images, not video")); }
    let (width, height) = image::ImageReader::open(src)?.with_guessed_format()?.into_dimensions()?;
    let file = format!("{}.{ext}", crate::new_id());
    std::fs::create_dir_all(st.dirs.creative())?;
    std::fs::copy(src, st.dirs.creative().join(&file))?;
    Ok(Asset { file, width, height })
}

/// For images dropped or pasted from a browser, which have no path.
pub fn import_bytes(st: &AppState, b64: &str) -> Result<Asset> {
    if b64.len() as u64 > security::MAX_IMAGE * 4 / 3 { return Err(Error::msg("That image is too large")); }
    let bytes = STANDARD.decode(b64).map_err(|_| Error::msg("That image could not be read"))?;
    let tmp = std::env::temp_dir().join(format!("tessera-{}", crate::new_id()));
    std::fs::write(&tmp, bytes)?;
    let r = import(st, &tmp);
    let _ = std::fs::remove_file(tmp);
    r
}

/// Writes an export the user chose a location for. Only image extensions.
pub fn export(path: &Path, data: &str) -> Result<()> {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let bytes = match ext.as_str() {
        "png" | "jpg" | "jpeg" => {
            let b = STANDARD.decode(data.split_once("base64,").map(|x| x.1).unwrap_or(data)).map_err(|_| Error::msg("Export failed: bad image data"))?;
            if !matches!(security::sniff(&b), Some((security::MediaType::Image, _))) { return Err(Error::msg("Export failed: not an image")); }
            b
        }
        "svg" if data.trim_start().starts_with("<svg") => data.as_bytes().to_vec(),
        _ => return Err(Error::msg("Export as PNG, JPEG or SVG")),
    };
    if !path.is_absolute() { return Err(Error::msg("Choose a full path")); }
    Ok(std::fs::write(path, bytes)?)
}
