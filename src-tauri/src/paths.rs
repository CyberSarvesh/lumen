//! Where Lumen keeps a learner's data, and what a new copy starts with.
//!
//! Everything (the Relate store, notes, session pages, logs) lives under one
//! data root:
//! 1. `LUMEN_HOME`, if set;
//! 2. in a debug build, this repository, so development keeps using it;
//! 3. from the Microsoft Store, `Lumen` in the user's own folder: Windows gives a
//!    Store app a private copy of the app-data folder and deletes it when the
//!    app is uninstalled, which would take the learner's map with it;
//! 4. otherwise the user's app-data folder (`%APPDATA%\\ai.lumen.learninglab`
//!    on Windows), wherever the app was started from.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Must match `identifier` in `tauri.conf.json`.
const APP_ID: &str = "ai.lumen.learninglab";

/// The pages a new copy starts with: (folder, file, content), built into the app.
const STARTER: &[(&str, &str, &str)] = &[
    ("vault", "chain-rule.md", include_str!("../starter/vault/chain-rule.md")),
    ("vault", "derivative.md", include_str!("../starter/vault/derivative.md")),
    ("vault", "gradient-descent.md", include_str!("../starter/vault/gradient-descent.md")),
    ("vault", "slope.md", include_str!("../starter/vault/slope.md")),
    ("notebooks", "sess-001-energy-landscapes.md", include_str!("../starter/notebooks/sess-001-energy-landscapes.md")),
    ("notebooks", "sess-003-derivatives-intro.md", include_str!("../starter/notebooks/sess-003-derivatives-intro.md")),
];

pub fn data_root() -> PathBuf {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        let own = dirs::home_dir().filter(|_| from_store()).map(|h| h.join("Lumen"));
        let root = resolve(std::env::var("LUMEN_HOME").ok(), own.clone(), cfg!(debug_assertions), dirs::data_dir());
        if own.as_ref() == Some(&root) {
            if let Some(old) = dirs::data_dir().map(|d| d.join(APP_ID)) {
                if let Err(e) = bring_over(&old, &root) {
                    eprintln!("[lumen] could not bring over {}: {e}", old.display());
                }
            }
        }
        root
    })
    .clone()
}

/// Whether this copy was installed as a Windows package, as the Store does.
///
/// Being asked as a package isn't enough: a program started by a packaged app can
/// carry that app's identity. This one has to be inside the package too.
#[cfg(windows)]
pub fn from_store() -> bool {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentPackagePath(length: *mut u32, path: *mut u16) -> i32;
    }
    let mut buffer = [0u16; 1024];
    let mut length = buffer.len() as u32;
    // SAFETY: `length` says how many letters `buffer` has room for.
    if unsafe { GetCurrentPackagePath(&mut length, buffer.as_mut_ptr()) } != 0 {
        return false; // Not a package.
    }
    let end = buffer.iter().position(|c| *c == 0).unwrap_or(buffer.len());
    inside(&PathBuf::from(String::from_utf16_lossy(&buffer[..end])), std::env::current_exe().ok())
}

fn inside(package: &Path, exe: Option<PathBuf>) -> bool {
    match (package.canonicalize(), exe.and_then(|e| e.canonicalize().ok())) {
        (Ok(package), Some(exe)) => exe.starts_with(package),
        _ => false,
    }
}

#[cfg(not(windows))]
pub fn from_store() -> bool {
    false
}

/// Someone who moves from the installer to the Store keeps their map. The old
/// copy is only read. `data` goes last: once it is there, this is done.
fn bring_over(old: &Path, new: &Path) -> std::io::Result<()> {
    if new.join("data").exists() || !old.join("data").is_dir() {
        return Ok(());
    }
    for folder in ["vault", "notebooks", "sessions"] {
        if old.join(folder).is_dir() {
            copy_folder(&old.join(folder), &new.join(folder))?;
        }
    }
    let part = new.join("data.part");
    copy_folder(&old.join("data"), &part)?;
    std::fs::rename(part, new.join("data"))
}

fn copy_folder(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn resolve(home: Option<String>, store: Option<PathBuf>, dev: bool, app_data: Option<PathBuf>) -> PathBuf {
    if let Some(h) = home.filter(|h| !h.trim().is_empty()) {
        return PathBuf::from(h.trim());
    }
    if let Some(own) = store {
        return own;
    }
    if !dev {
        if let Some(d) = app_data {
            return d.join(APP_ID);
        }
    }
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf()
}

/// Write the sample learner's pages, when they're chosen. A page that is
/// already there is the learner's now and is left as it is.
pub fn install_starter_pages(root: &Path) -> std::io::Result<()> {
    for folder in ["vault", "notebooks"] {
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir)?;
        for (_, name, content) in STARTER.iter().filter(|(f, ..)| *f == folder) {
            if !dir.join(name).exists() {
                std::fs::write(dir.join(name), content)?;
            }
        }
    }
    Ok(())
}

/// Take the sample learner's pages away again, when someone begins a map of
/// their own. One they changed is theirs and stays. Notes go to the vault's
/// trash, so nothing is lost for good; the session pages are Lumen's own copies.
pub fn put_starter_pages_away(root: &Path) -> std::io::Result<()> {
    let same = |s: &str| s.replace("\r\n", "\n").trim_end().to_string();
    for (folder, name, content) in STARTER {
        let page = root.join(folder).join(name);
        if !std::fs::read_to_string(&page).is_ok_and(|now| same(&now) == same(content)) {
            continue;
        }
        if *folder == "vault" {
            crate::storage::vault::trash_note(&root.join(folder), name).map_err(|e| std::io::Error::other(e.to_string()))?;
        } else {
            std::fs::remove_file(&page)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_installed_copy_keeps_its_data_in_app_data() {
        let app = Some(PathBuf::from("appdata"));
        assert_eq!(resolve(None, None, false, app.clone()), PathBuf::from("appdata").join(APP_ID));
        assert_eq!(resolve(Some("elsewhere".into()), None, false, app.clone()), PathBuf::from("elsewhere"));
        // Development stays in the repository, from any working directory.
        assert!(resolve(None, None, true, app).join("data").join("seed.cypher").exists());
    }

    #[test]
    fn a_store_copy_keeps_its_data_where_uninstalling_leaves_it() {
        let own = Some(PathBuf::from("home").join("Lumen"));
        assert_eq!(resolve(None, own.clone(), false, Some("appdata".into())), PathBuf::from("home").join("Lumen"));
        assert_eq!(resolve(Some("elsewhere".into()), own, false, None), PathBuf::from("elsewhere"));
        assert!(!from_store(), "the tests don't run from a package");
        // Started by a packaged app, but not part of it.
        let exe = std::env::current_exe().unwrap();
        assert!(inside(exe.parent().unwrap(), Some(exe.clone())));
        assert!(!inside(&std::env::temp_dir(), Some(exe)));
    }

    #[test]
    fn moving_to_the_store_copy_brings_the_map_once() {
        let base = std::env::temp_dir().join(format!("lumen-move-{}", uuid::Uuid::new_v4()));
        let (old, new) = (base.join("old"), base.join("new"));
        bring_over(&old, &new).unwrap();
        assert!(!new.exists(), "nothing to bring, nothing made");
        for (file, text) in [("data/learner.rl", "map"), ("data/installed-plugins/a.plugin.html", "p"), ("vault/slope.md", "note")] {
            std::fs::create_dir_all(old.join(file).parent().unwrap()).unwrap();
            std::fs::write(old.join(file), text).unwrap();
        }
        bring_over(&old, &new).unwrap();
        let read = |f: &str| std::fs::read_to_string(new.join(f)).unwrap();
        assert_eq!((read("data/learner.rl"), read("vault/slope.md")), ("map".into(), "note".into()));
        assert!(new.join("data/installed-plugins/a.plugin.html").exists() && old.join("data/learner.rl").exists());
        // What is learned since then is never replaced by the old map.
        std::fs::write(new.join("data/learner.rl"), "newer").unwrap();
        bring_over(&old, &new).unwrap();
        assert_eq!(read("data/learner.rl"), "newer");
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn the_sample_pages_leave_with_the_sample() {
        let root = std::env::temp_dir().join(format!("lumen-starter-{}", uuid::Uuid::new_v4()));
        put_starter_pages_away(&root).unwrap();
        install_starter_pages(&root).unwrap();
        let vault = root.join("vault");
        std::fs::write(vault.join("slope.md"), "what I think").unwrap();
        std::fs::write(vault.join("my-own.md"), "mine").unwrap();
        // The same page with other line endings is still the sample's.
        let chain = std::fs::read_to_string(vault.join("chain-rule.md")).unwrap().replace("\r\n", "\n");
        std::fs::write(vault.join("chain-rule.md"), chain.replace('\n', "\r\n")).unwrap();
        put_starter_pages_away(&root).unwrap();
        let mut left: Vec<_> = std::fs::read_dir(&vault).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left, [".trash", "my-own.md", "slope.md"]);
        assert_eq!(std::fs::read_dir(vault.join(".trash")).unwrap().count(), 3);
        assert_eq!(std::fs::read_dir(root.join("notebooks")).unwrap().count(), 0);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn starter_pages_never_overwrite_the_learners_own() {
        let root = std::env::temp_dir().join(format!("lumen-starter-{}", uuid::Uuid::new_v4()));
        install_starter_pages(&root).unwrap();
        let note = root.join("vault").join("slope.md");
        assert!(note.exists());
        assert_eq!(std::fs::read_dir(root.join("notebooks")).unwrap().count(), 2);
        std::fs::write(&note, "mine").unwrap();
        install_starter_pages(&root).unwrap();
        assert_eq!(std::fs::read_to_string(&note).unwrap(), "mine");
        std::fs::remove_dir_all(&root).unwrap();
    }
}
