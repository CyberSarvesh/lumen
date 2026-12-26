//! Pictures and films of the map that the learner chose to save.
//!
//! They go to `Pictures/Lumen`, or inside `LUMEN_HOME` when that is set, so a
//! test copy of Lumen never writes to the real Pictures folder. Map packs go to
//! `Documents/Lumen` in the same way.

use anyhow::{anyhow, Result};
use std::path::{Path, PathBuf};

const KINDS: &[&str] = &["png", "mp4", "webm"];

pub fn folder() -> Result<PathBuf> {
    pick(std::env::var("LUMEN_HOME").ok(), "pictures", dirs::picture_dir()).ok_or_else(|| anyhow!("No Pictures folder was found"))
}

/// Where the map packs and study files a learner makes are saved.
pub fn packs_folder() -> Result<PathBuf> {
    pick(std::env::var("LUMEN_HOME").ok(), "packs", dirs::document_dir()).ok_or_else(|| anyhow!("No Documents folder was found"))
}

fn pick(home: Option<String>, inside: &str, usual: Option<PathBuf>) -> Option<PathBuf> {
    match home.filter(|h| !h.trim().is_empty()) {
        Some(h) => Some(PathBuf::from(h.trim()).join(inside)),
        None => usual.map(|p| p.join("Lumen")),
    }
}

/// Save a map pack in `dir`, named after its title.
pub fn save_pack(dir: &Path, title: &str, text: &str) -> Result<PathBuf> {
    // A title with no Latin letters has nothing to make a file name from.
    let named = title.chars().any(|c| c.is_ascii_alphanumeric());
    let stem = if named { crate::storage::vault::slugify(title) } else { "map-pack".into() };
    save_new(dir, &stem, "lumen.json", text.as_bytes())
}

/// Save a study file in `dir`, named after the person.
pub fn save_study(dir: &Path, name: &str, text: &str) -> Result<PathBuf> {
    let named = name.chars().any(|c| c.is_ascii_alphanumeric());
    let stem = if named { crate::storage::vault::slugify(name) } else { "my-map".into() };
    save_new(dir, &stem, "study.json", text.as_bytes())
}

/// Save under a plain name in `dir`, never over a file that is already there.
pub fn save(dir: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf> {
    let (stem, ext) = name.rsplit_once('.').ok_or_else(|| anyhow!("A file name needs an ending"))?;
    let ext = ext.to_ascii_lowercase();
    if !KINDS.contains(&ext.as_str()) {
        return Err(anyhow!("Only pictures and videos of the map can be saved here"));
    }
    let plain = !stem.is_empty() && stem.len() <= 80 && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !plain {
        return Err(anyhow!("That file name can't be used"));
    }
    if bytes.is_empty() {
        return Err(anyhow!("There was nothing to save"));
    }
    save_new(dir, stem, &ext, bytes)
}

fn save_new(dir: &Path, stem: &str, ext: &str, bytes: &[u8]) -> Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    for n in 1..1000 {
        let file = if n == 1 { format!("{stem}.{ext}") } else { format!("{stem}-{n}.{ext}") };
        let path = dir.join(file);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                std::io::Write::write_all(&mut f, bytes)?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.into()),
        }
    }
    Err(anyhow!("Too many files share that name"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        std::env::temp_dir().join(format!("lumen-shares-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn saves_beside_an_earlier_file_instead_of_over_it() {
        let dir = temp();
        let a = save(&dir, "lumen-2026-12-25.png", b"one").unwrap();
        let b = save(&dir, "lumen-2026-12-25.png", b"two").unwrap();
        assert_ne!(a, b);
        assert_eq!(std::fs::read(&a).unwrap(), b"one");
        assert_eq!(std::fs::read(&b).unwrap(), b"two");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_pack_is_named_after_its_title_and_never_overwrites() {
        let dir = temp();
        let name = |t: &str| save_pack(&dir, t, "{}").unwrap().file_name().unwrap().to_string_lossy().to_string();
        assert_eq!(name("A-level Mechanics"), "a-level-mechanics.lumen.json");
        assert_eq!(name("../A level: mechanics"), "a-level-mechanics-2.lumen.json");
        assert_eq!(name("यांत्रिकी"), "map-pack.lumen.json");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_other_kinds_and_names_that_leave_the_folder() {
        let dir = temp();
        for bad in ["../up.png", "a/b.png", "a\\b.png", "run.exe", "page.html", "none", ".png", "C:x.png"] {
            assert!(save(&dir, bad, b"x").is_err(), "{bad} was accepted");
        }
        assert!(save(&dir, "empty.png", b"").is_err());
        assert!(!dir.exists());
    }

    #[test]
    fn a_test_home_keeps_its_pictures_to_itself() {
        let real = Some(PathBuf::from("P"));
        assert_eq!(pick(Some("H".into()), "pictures", real.clone()), Some(Path::new("H").join("pictures")));
        assert_eq!(pick(Some(" ".into()), "pictures", real), Some(Path::new("P").join("Lumen")));
        assert_eq!(pick(None, "pictures", None), None);
    }
}
