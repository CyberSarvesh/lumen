//! Bringing in notes the learner already has: an Obsidian vault, or any folder
//! of Markdown. Their folder is only ever read. What they choose is copied into
//! Lumen's own vault, so nothing Lumen writes can touch the originals.

use crate::storage::vault;
use anyhow::{anyhow, Result};
use std::path::{Path, PathBuf};

/// Enough for a large personal vault; past this the scan says it stopped.
const MAX_NOTES: usize = 2000;
/// A note longer than this is more likely an export or a log than a note.
const MAX_BYTES: u64 = 512 * 1024;
const MAX_DEPTH: usize = 12;
const ATTACHMENTS: &[&str] = &[
    ".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".pdf", ".mp3", ".mp4", ".canvas",
];

/// One note as it was found, before anything is copied.
#[derive(Debug, Clone)]
pub struct SourceNote {
    /// Path inside the folder, with forward slashes.
    pub rel: String,
    /// The file's name without `.md`: what a `[[link]]` in Obsidian names.
    pub title: String,
    /// Titles of the notes this one links to.
    pub links: Vec<String>,
    pub tags: Vec<String>,
    pub raw: String,
}

#[derive(Debug, Default)]
pub struct Scan {
    pub notes: Vec<SourceNote>,
    /// Markdown files left out for being too large.
    pub too_large: usize,
    /// True when the folder held more notes than one scan reads.
    pub truncated: bool,
}

/// A path as typed or pasted: Explorer's "Copy as path" wraps it in quotes.
pub fn tidy_path(raw: &str) -> PathBuf {
    PathBuf::from(raw.trim().trim_matches(['"', '\'']).trim())
}

/// Read every Markdown note under `folder`. `own_data` is Lumen's data folder,
/// which is refused as a source: copying it into itself would double every note.
pub fn scan(folder: &Path, own_data: &Path) -> Result<Scan> {
    let folder = folder
        .canonicalize()
        .map_err(|_| anyhow!("Lumen can't find that folder."))?;
    if !folder.is_dir() {
        return Err(anyhow!(
            "That is a file. Choose the folder your notes are in."
        ));
    }
    if let Ok(own) = own_data.canonicalize() {
        let own_vault = own.join("vault");
        if folder.starts_with(&own_vault) || own.starts_with(&folder) {
            return Err(anyhow!(
                "That folder holds Lumen's own data. Choose where your own notes are."
            ));
        }
    }
    let mut scan = Scan::default();
    walk(&folder, &folder, 0, &mut scan);
    scan.notes.sort_by(|a, b| a.rel.cmp(&b.rel));
    if scan.notes.is_empty() {
        return Err(anyhow!("No Markdown notes (.md files) in that folder."));
    }
    Ok(scan)
}

fn walk(root: &Path, dir: &Path, depth: usize, scan: &mut Scan) {
    // A folder Windows won't open is skipped, not the whole import.
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if scan.notes.len() >= MAX_NOTES {
            scan.truncated = true;
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        // .obsidian, .trash, .git and the like are not notes.
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = entry.path();
        // Never follow a link out of the folder the learner chose.
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            if depth < MAX_DEPTH {
                walk(root, &path, depth + 1, scan);
            }
            continue;
        }
        let is_markdown = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("md") || e.eq_ignore_ascii_case("markdown"));
        if !is_markdown {
            continue;
        }
        if meta.len() > MAX_BYTES {
            scan.too_large += 1;
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else {
            continue;
        };
        let raw = String::from_utf8_lossy(&bytes)
            .trim_start_matches('\u{feff}')
            .to_string();
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .components()
            .map(|c| c.as_os_str().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join("/");
        let title = path
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        scan.notes.push(source_note(rel, title, raw));
    }
}

fn source_note(rel: String, title: String, raw: String) -> SourceNote {
    let parsed = vault::parse_note("note.md", &raw, String::new());
    let mut links: Vec<String> = Vec::new();
    for link in &parsed.links {
        if let Some(t) = link_title(link) {
            if !links.iter().any(|l| l.eq_ignore_ascii_case(&t)) {
                links.push(t);
            }
        }
    }
    let tags = tags(&raw);
    SourceNote {
        rel,
        title,
        links,
        tags,
        raw,
    }
}

/// `folder/Note` and `Note.md` name the note `Note`; an embedded picture or
/// file names no note at all.
fn link_title(link: &str) -> Option<String> {
    let last = link.rsplit(['/', '\\']).next().unwrap_or(link).trim();
    let lower = last.to_lowercase();
    if ATTACHMENTS.iter().any(|ext| lower.ends_with(ext)) {
        return None;
    }
    let name = if lower.ends_with(".md") {
        &last[..last.len() - 3]
    } else {
        last
    };
    (!name.is_empty()).then(|| name.to_string())
}

/// The lines of the front matter block, without the `---` fences.
pub(crate) fn front_matter_lines(raw: &str) -> Vec<&str> {
    let mut lines = raw.lines();
    if lines.next().map(str::trim_end) != Some("---") {
        return Vec::new();
    }
    let mut block = Vec::new();
    for line in lines {
        if line.trim_end() == "---" {
            return block;
        }
        block.push(line);
    }
    // Never closed: it was a horizontal rule, not front matter.
    Vec::new()
}

/// `tags: [a, b]`, `tags: a, b`, or Obsidian's list on the lines below.
fn tags(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut listing = false;
    let clean = |s: &str| {
        s.trim()
            .trim_matches(['"', '\''])
            .trim_start_matches('#')
            .to_string()
    };
    for line in front_matter_lines(raw) {
        if let Some(rest) = line.strip_prefix("tags:") {
            listing = rest.trim().is_empty();
            out.extend(rest.trim().trim_matches(['[', ']']).split(',').map(clean));
        } else if listing && line.trim_start().starts_with("- ") {
            out.push(clean(&line.trim_start()[2..]));
        } else {
            listing = false;
        }
    }
    out.retain(|t| !t.is_empty());
    out
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A throwaway folder holding the given files.
    pub(crate) fn folder(files: &[(&str, &str)]) -> PathBuf {
        let root = std::env::temp_dir().join(format!("lumen-import-{}", uuid::Uuid::new_v4()));
        for (name, content) in files {
            let path = root.join(name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, content).unwrap();
        }
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn reads_notes_in_subfolders_and_skips_what_is_not_one() {
        let root = folder(&[
            (
                "Calculus/Chain Rule.md",
                "See [[Derivative]] and [[Calculus/Limits.md|limits]] ![[graph.png]]",
            ),
            (
                "Derivative.md",
                "---\ntags:\n  - maths\n  - calculus\naliases: [d]\n---\nSlope.",
            ),
            (".obsidian/config.md", "not a note"),
            (".trash/Old.md", "deleted"),
            ("picture.png", "x"),
        ]);
        let other = folder(&[]);
        let scan = scan(&root, &other).unwrap();
        let rel: Vec<&str> = scan.notes.iter().map(|n| n.rel.as_str()).collect();
        assert_eq!(rel, ["Calculus/Chain Rule.md", "Derivative.md"]);
        assert_eq!(scan.notes[0].title, "Chain Rule");
        assert_eq!(scan.notes[0].links, ["Derivative", "Limits"]);
        assert_eq!(scan.notes[1].tags, ["maths", "calculus"]);
        std::fs::remove_dir_all(root).unwrap();
        std::fs::remove_dir_all(other).unwrap();
    }

    #[test]
    fn refuses_lumens_own_folder_a_missing_one_and_an_empty_one() {
        let data = folder(&[("vault/slope.md", "mine")]);
        for bad in [
            data.clone(),
            data.join("vault"),
            data.parent().unwrap().to_path_buf(),
        ] {
            assert!(
                scan(&bad, &data)
                    .unwrap_err()
                    .to_string()
                    .contains("own data"),
                "{bad:?}"
            );
        }
        let other = folder(&[("readme.txt", "no notes")]);
        assert!(scan(&other, &data).is_err());
        assert!(scan(&other.join("nowhere"), &data).is_err());
        std::fs::remove_dir_all(data).unwrap();
        std::fs::remove_dir_all(other).unwrap();
    }

    #[test]
    fn a_pasted_path_loses_its_quotes() {
        assert_eq!(
            tidy_path("  \"C:\\Notes\\My Vault\" "),
            PathBuf::from("C:\\Notes\\My Vault")
        );
    }
}
