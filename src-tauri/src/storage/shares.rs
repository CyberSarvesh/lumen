//! Pictures and films of the map that the learner chose to save.
//!
//! They go to `Pictures/Lumen`, or inside `LUMEN_HOME` when that is set, so a
//! test copy of Lumen never writes to the real Pictures folder.

use anyhow::{anyhow, Result};
use std::path::{Path, PathBuf};

const KINDS: &[&str] = &["png", "mp4", "webm"];

pub fn folder() -> Result<PathBuf> {
    pick(std::env::var("LUMEN_HOME").ok(), dirs::picture_dir()).ok_or_else(|| anyhow!("No Pictures folder was found"))
}

fn pick(home: Option<String>, pictures: Option<PathBuf>) -> Option<PathBuf> {
    match home.filter(|h| !h.trim().is_empty()) {
        Some(h) => Some(PathBuf::from(h.trim()).join("pictures")),
        None => pictures.map(|p| p.join("Lumen")),
    }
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
        assert_eq!(pick(Some("H".into()), real.clone()), Some(Path::new("H").join("pictures")));
        assert_eq!(pick(Some(" ".into()), real), Some(Path::new("P").join("Lumen")));
        assert_eq!(pick(None, None), None);
    }
}
