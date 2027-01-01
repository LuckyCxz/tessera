//! tessera-sign               make a key pair (this is what a double-click does)
//! tessera-sign sign FILE VERSION   write FILE.sig, with the key from TESSERA_SIGNING_KEY
use minisign::{KeyPair, SecretKeyBox};
use std::{error::Error, fs, io::{BufReader, Write}, path::{Path, PathBuf}};

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let r = match a.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        [] => { let r = generate(&folder()); if let Err(e) = &r { println!("\n{e}"); } pause(); r }
        ["generate", dir] => generate(Path::new(dir)),
        ["sign", file, version] => sign(Path::new(file), version),
        _ => Err("Usage: tessera-sign [generate FOLDER | sign FILE VERSION]".into()),
    };
    if let Err(e) = r { eprintln!("{e}"); std::process::exit(1); }
}

fn folder() -> PathBuf {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default().join("Tessera signing key")
}
fn pause() { print!("\nPress Enter to close. "); let _ = std::io::stdout().flush(); let _ = std::io::stdin().read_line(&mut String::new()); }

fn generate(dir: &Path) -> Result<(), Box<dyn Error>> {
    let (secret, public) = (dir.join("PRIVATE key - keep secret.txt"), dir.join("public key.txt"));
    // Replacing a key in use would cut off every installed copy from updates.
    if secret.exists() || public.exists() { return Err(format!("A key already exists in {}. Nothing was changed.", dir.display()).into()); }
    fs::create_dir_all(dir)?;
    let k = KeyPair::generate_encrypted_keypair(Some(String::new()))?;
    fs::write(&secret, k.sk.to_box(Some("Tessera update key"))?.to_string())?;
    fs::write(&public, k.pk.to_base64())?;
    println!("Your update signing key is ready in:\n  {}\n\n1. Back up that folder somewhere safe, such as a USB stick or password manager.\n2. Never share the PRIVATE file or paste it into a chat.", dir.display());
    Ok(())
}

fn sign(file: &Path, version: &str) -> Result<(), Box<dyn Error>> {
    let key = std::env::var("TESSERA_SIGNING_KEY").map_err(|_| "TESSERA_SIGNING_KEY is not set")?;
    let key = SecretKeyBox::from_string(key.trim())?.into_secret_key(Some(String::new()))?;
    // The version is part of what is signed, so an old installer can't be passed off as new.
    let comment = format!("tessera {version}");
    let sig = minisign::sign(None, &key, BufReader::new(fs::File::open(file)?), Some(&comment), None)?;
    let mut out = file.as_os_str().to_owned();
    out.push(".sig");
    fs::write(out, sig.to_string())?;
    Ok(())
}
