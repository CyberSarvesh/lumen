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
    /// The folder as the disk knows it, so one folder is always written one way.
    pub folder: PathBuf,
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

/// A vault Obsidian has opened on this computer.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct KnownVault {
    pub name: String,
    pub path: String,
}

/// Obsidian keeps the vaults it knows in `obsidian.json`. Lumen reads only
/// their folder paths, to offer them by name; most recently used first.
pub fn obsidian_vaults(config: &Path) -> Vec<KnownVault> {
    let json: serde_json::Value = match std::fs::read_to_string(config)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
    {
        Some(j) => j,
        None => return Vec::new(),
    };
    let mut found: Vec<(u64, KnownVault)> = json
        .get("vaults")
        .and_then(|v| v.as_object())
        .into_iter()
        .flat_map(|m| m.values())
        .filter_map(|v| {
            let path = v.get("path")?.as_str()?;
            // One that has since been moved or deleted is not offered.
            if !Path::new(path).is_dir() {
                return None;
            }
            let name = Path::new(path).file_name()?.to_string_lossy().into_owned();
            let used = v.get("ts").and_then(|t| t.as_u64()).unwrap_or(0);
            Some((
                used,
                KnownVault {
                    name,
                    path: path.to_string(),
                },
            ))
        })
        .collect();
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, v)| v).collect()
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
    let mut scan = Scan {
        folder: folder.clone(),
        ..Scan::default()
    };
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

/// What copying one note did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Copied {
    /// A new file in the vault.
    New(String),
    /// Brought in on an earlier import; left as the learner has it now.
    Already(String),
    /// The vault has its own note by this title, so this one stays out: two
    /// notes with one title would make `[[links]]` to it ambiguous.
    TitleTaken(String),
}

/// What marks a vault note as a copy of `rel` from `folder`.
pub fn source_of(folder: &Path, rel: &str) -> String {
    let folder = folder.to_string_lossy().replace('\\', "/");
    let folder = folder.trim_start_matches("//?/").trim_end_matches('/');
    format!("{folder}/{rel}")
}

fn source_line(note: &vault::VaultNote) -> Option<&str> {
    front_matter_lines(&note.content)
        .into_iter()
        .find_map(|l| l.strip_prefix("source:").map(str::trim))
}

/// Whether `note` (from `folder`) is already in the vault, or its title is.
pub fn in_vault(existing: &[vault::VaultNote], folder: &Path, note: &SourceNote) -> Option<Copied> {
    let source = source_of(folder, &note.rel);
    if let Some(v) = existing
        .iter()
        .find(|v| source_line(v) == Some(source.as_str()))
    {
        return Some(Copied::Already(v.path.clone()));
    }
    existing
        .iter()
        .find(|v| v.title.eq_ignore_ascii_case(&note.title))
        .map(|v| Copied::TitleTaken(v.path.clone()))
}

/// The note as Lumen keeps it: its own front matter and words, plus the title
/// `[[links]]` use, where it came from, and the idea it is about.
fn vault_content(note: &SourceNote, source: &str, concept: Option<&str>) -> String {
    let theirs = front_matter_lines(&note.raw);
    let body = if theirs.is_empty() {
        note.raw.as_str()
    } else {
        // Past the opening fence, the block, and the closing fence.
        let mut rest = note.raw.as_str();
        for _ in 0..theirs.len() + 2 {
            rest = rest.split_once('\n').map_or("", |(_, r)| r);
        }
        rest
    };
    let mut out = format!("---\ntitle: {}\nsource: {source}\n", note.title);
    if let Some(c) = concept {
        out.push_str(&format!("concept: {c}\n"));
    }
    for line in theirs {
        if !["title:", "source:", "concept:"]
            .iter()
            .any(|k| line.starts_with(k))
        {
            out.push_str(line);
            out.push('\n');
        }
    }
    out.push_str("---\n\n");
    out.push_str(body.trim_start_matches(['\r', '\n']));
    out
}

/// Copy one note into the vault. Never overwrites a file. `existing` is what the
/// vault holds, read once by the caller; the copy is added to it, so a large
/// import doesn't re-read the vault for every note.
pub fn copy_into(
    vault_dir: &Path,
    existing: &mut Vec<vault::VaultNote>,
    folder: &Path,
    note: &SourceNote,
    concept: Option<&str>,
) -> Result<Copied> {
    if let Some(found) = in_vault(existing, folder, note) {
        return Ok(found);
    }
    let base = vault::slugify(&note.title);
    let name = (1..=MAX_NOTES)
        .map(|i| {
            if i == 1 {
                format!("{base}.md")
            } else {
                format!("{base}-{i}.md")
            }
        })
        .find(|n| !vault_dir.join(n).exists())
        .ok_or_else(|| anyhow!("Too many notes named '{}'", note.title))?;
    let content = vault_content(note, &source_of(folder, &note.rel), concept);
    vault::write_note(vault_dir, &name, &content)?;
    existing.push(vault::parse_note(&name, &content, String::new()));
    Ok(Copied::New(name))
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
    fn copies_keep_their_words_and_links_and_leave_the_original_alone() {
        let original =
            "---\ntags:\n  - maths\ntitle: Something else\n---\n\nUses [[Derivative]].\n";
        let src = folder(&[
            ("Deep/Chain Rule.md", original),
            ("Other/Chain Rule.md", "another"),
        ]);
        let vault_dir = folder(&[]);
        let found = scan(&src, &vault_dir.join("nowhere")).unwrap();

        let mut existing = Vec::new();

        let first = copy_into(
            &vault_dir,
            &mut existing,
            &found.folder,
            &found.notes[0],
            Some("chain-rule"),
        )
        .unwrap();
        assert_eq!(first, Copied::New("chain-rule.md".into()));
        let note = vault::read_note(&vault_dir, "chain-rule.md").unwrap();
        assert_eq!(note.title, "Chain Rule");
        assert_eq!(note.concept.as_deref(), Some("chain-rule"));
        assert_eq!(note.links, ["Derivative"]);
        assert!(note.content.contains("  - maths\n") && !note.content.contains("Something else"));
        assert_eq!(note.body.trim(), "Uses [[Derivative]].");

        // Importing again changes nothing; a same-titled note is not doubled.
        assert_eq!(
            copy_into(
                &vault_dir,
                &mut existing,
                &found.folder,
                &found.notes[0],
                None
            )
            .unwrap(),
            Copied::Already("chain-rule.md".into())
        );
        assert_eq!(
            copy_into(
                &vault_dir,
                &mut existing,
                &found.folder,
                &found.notes[1],
                None
            )
            .unwrap(),
            Copied::TitleTaken("chain-rule.md".into())
        );
        assert_eq!(
            std::fs::read_to_string(src.join("Deep/Chain Rule.md")).unwrap(),
            original
        );
        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }

    #[test]
    fn offers_the_obsidian_vaults_that_still_exist_newest_first() {
        let root = folder(&[("Old/a.md", ""), ("New/b.md", "")]);
        let config = root.join("obsidian.json");
        let at = |n: &str| root.join(n).to_string_lossy().into_owned();
        let json = serde_json::json!({ "vaults": {
            "1": { "path": at("Old"), "ts": 1 },
            "2": { "path": at("New"), "ts": 2 },
            "3": { "path": at("Gone"), "ts": 3 }
        } });
        std::fs::write(&config, json.to_string()).unwrap();
        let names: Vec<String> = obsidian_vaults(&config)
            .into_iter()
            .map(|v| v.name)
            .collect();
        assert_eq!(names, ["New", "Old"]);
        assert!(obsidian_vaults(&root.join("none.json")).is_empty());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_pasted_path_loses_its_quotes() {
        assert_eq!(
            tidy_path("  \"C:\\Notes\\My Vault\" "),
            PathBuf::from("C:\\Notes\\My Vault")
        );
    }
}
