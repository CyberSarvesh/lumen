//! The plugins a learner has added, and the little each one saves.
//!
//! They live in `data/installed-plugins/`, not in the repository's `plugins/`
//! folder (the ones that come with Lumen): in a development build both are
//! under the same root, and removing a plugin must never delete a shared one.
//!
//! What a plugin may do is decided on the page (`src/lib/plugins/`). Here:
//! plain file names, sizes, and who is switched on.

use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Must match `MAX_FILE` in `src/lib/plugins/file.ts`, which counts letters: a
/// letter can take up to three bytes.
const MAX_FILE: usize = 4_500_000;
const MAX_SAVE: usize = 200_000;
const MAX_PLUGINS: usize = 30;

#[derive(Debug, Serialize, PartialEq)]
pub struct Installed {
    pub id: String,
    pub text: String,
    pub paused: bool,
}

#[derive(Debug, Serialize)]
pub struct Shelf {
    /// The box was only proven in the web view Windows uses, so nowhere else yet.
    pub supported: bool,
    /// The learner's switch for all of them.
    pub on: bool,
    /// Lumen was opened with `--no-plugins`: none run until it is opened again.
    pub held_back: bool,
    pub plugins: Vec<Installed>,
}

#[derive(Serialize, Deserialize)]
#[serde(default)]
struct Switches {
    on: bool,
    paused: Vec<String>,
}

impl Default for Switches {
    fn default() -> Self {
        Self { on: true, paused: vec![] }
    }
}

pub fn folder() -> PathBuf {
    crate::paths::data_root().join("data").join("installed-plugins")
}

/// `lumen --no-plugins`, or `LUMEN_NO_PLUGINS` set to anything.
pub fn held_back() -> bool {
    std::env::args().any(|a| a == "--no-plugins") || std::env::var_os("LUMEN_NO_PLUGINS").is_some_and(|v| !v.is_empty())
}

/// An id becomes a file name, so it is held to letters no system treats specially.
fn check(id: &str) -> Result<()> {
    let plain = (2..=40).contains(&id.len())
        && !id.starts_with('-')
        && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    let kept_by_windows = matches!(id, "con" | "prn" | "aux" | "nul")
        || (id.len() == 4 && (id.starts_with("com") || id.starts_with("lpt")) && id.ends_with(|c: char| c.is_ascii_digit()));
    if plain && !kept_by_windows {
        Ok(())
    } else {
        Err(anyhow!("That isn't a plugin's name"))
    }
}

fn page(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.plugin.html"))
}

fn saved(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.save.json"))
}

fn switches(dir: &Path) -> Switches {
    std::fs::read_to_string(dir.join("switches.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn set_switches(dir: &Path, s: &Switches) -> Result<()> {
    write(&dir.join("switches.json"), &serde_json::to_string_pretty(s)?)
}

/// All or nothing: a crash halfway leaves the old file.
fn write(path: &Path, text: &str) -> Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut part = path.as_os_str().to_owned();
    part.push(".part");
    std::fs::write(&part, text)?;
    std::fs::rename(&part, path)?;
    Ok(())
}

fn ids(dir: &Path) -> Vec<String> {
    let mut ids: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".plugin.html")).map(str::to_string))
        .filter(|id| check(id).is_ok())
        .collect();
    ids.sort();
    ids
}

pub fn shelf(dir: &Path) -> Shelf {
    let s = switches(dir);
    let plugins = ids(dir)
        .into_iter()
        .filter_map(|id| {
            let text = std::fs::read_to_string(page(dir, &id)).ok()?;
            Some(Installed { paused: s.paused.contains(&id), id, text })
        })
        .collect();
    Shelf { supported: cfg!(windows), on: s.on, held_back: held_back(), plugins }
}

/// Add a plugin, or put a new version in place of the old. What it saved stays.
pub fn add(dir: &Path, id: &str, text: &str) -> Result<()> {
    check(id)?;
    if text.len() > MAX_FILE {
        return Err(anyhow!("This plugin is too big"));
    }
    let have = ids(dir);
    if have.len() >= MAX_PLUGINS && !have.iter().any(|h| h == id) {
        return Err(anyhow!("You have {MAX_PLUGINS} plugins, the most there can be. Remove one first."));
    }
    write(&page(dir, id), text)?;
    pause(dir, id, false)
}

/// Take a plugin away, with everything it saved.
pub fn remove(dir: &Path, id: &str) -> Result<()> {
    check(id)?;
    for path in [page(dir, id), saved(dir, id)] {
        match std::fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    pause(dir, id, false)
}

pub fn pause(dir: &Path, id: &str, paused: bool) -> Result<()> {
    check(id)?;
    let mut s = switches(dir);
    s.paused.retain(|p| p != id);
    if paused {
        s.paused.push(id.to_string());
    }
    set_switches(dir, &s)
}

pub fn set_on(dir: &Path, on: bool) -> Result<()> {
    set_switches(dir, &Switches { on, ..switches(dir) })
}

pub fn save(dir: &Path, id: &str, value: &str) -> Result<()> {
    check(id)?;
    if value.len() > MAX_SAVE {
        return Err(anyhow!("A plugin can save up to 200 KB"));
    }
    // A plugin just removed must not leave a file behind.
    if !page(dir, id).is_file() {
        return Err(anyhow!("That plugin isn't here any more"));
    }
    write(&saved(dir, id), value)
}

pub fn load(dir: &Path, id: &str) -> Result<Option<String>> {
    check(id)?;
    match std::fs::read_to_string(saved(dir, id)) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        std::env::temp_dir().join(format!("lumen-plugins-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn a_plugin_is_added_paused_and_removed() {
        let dir = temp();
        assert!(shelf(&dir).plugins.is_empty() && shelf(&dir).on);
        add(&dir, "star-timer", "one").unwrap();
        save(&dir, "star-timer", "{\"n\":1}").unwrap();
        pause(&dir, "star-timer", true).unwrap();
        assert_eq!(shelf(&dir).plugins, [Installed { id: "star-timer".into(), text: "one".into(), paused: true }]);

        // A new version runs again and keeps what the old one saved.
        add(&dir, "star-timer", "two").unwrap();
        assert_eq!(shelf(&dir).plugins[0], Installed { id: "star-timer".into(), text: "two".into(), paused: false });
        assert_eq!(load(&dir, "star-timer").unwrap().as_deref(), Some("{\"n\":1}"));

        remove(&dir, "star-timer").unwrap();
        assert!(shelf(&dir).plugins.is_empty());
        assert!(save(&dir, "star-timer", "1").is_err(), "a removed plugin saved something");
        assert_eq!(load(&dir, "star-timer").unwrap(), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn one_switch_turns_them_all_off() {
        let dir = temp();
        add(&dir, "aa", "x").unwrap();
        pause(&dir, "aa", true).unwrap();
        set_on(&dir, false).unwrap();
        assert!(!shelf(&dir).on);
        assert!(shelf(&dir).plugins[0].paused, "the one switch forgot which were paused");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn names_never_leave_the_folder() {
        let dir = temp();
        for bad in ["", "a", "../up", "a/b", "a\\b", "A1", "-a", "a.b", "con", "nul", "com1", "c:x", &"a".repeat(41)] {
            assert!(add(&dir, bad, "x").is_err(), "{bad} was accepted");
            assert!(remove(&dir, bad).is_err() && save(&dir, bad, "1").is_err() && load(&dir, bad).is_err());
        }
        assert!(!dir.exists());
    }

    #[test]
    fn sizes_are_held() {
        let dir = temp();
        assert!(add(&dir, "big", &"x".repeat(MAX_FILE + 1)).is_err());
        add(&dir, "ok", "x").unwrap();
        assert!(save(&dir, "ok", &"x".repeat(MAX_SAVE + 1)).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
