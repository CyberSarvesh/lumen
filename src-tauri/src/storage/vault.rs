//! The vault: one Markdown note per idea, Obsidian-compatible.
//!
//! Notes are plain `.md` files with a small front-matter block and `[[wikilinks]]`,
//! so the folder can be opened in Obsidian as-is. The tutor may create notes, but
//! never overwrites one: it files a *suggestion* (stored under `.suggestions/`) that
//! the learner accepts or rejects. A suggestion only applies if the note hasn't
//! changed since it was made, so nothing the learner wrote is ever lost.

use anyhow::{anyhow, bail, Result};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VaultNote {
    /// File name inside the vault, e.g. `derivative.md`.
    pub path: String,
    pub title: String,
    /// The map concept this note is about, if any.
    pub concept: Option<String>,
    pub tags: Vec<String>,
    /// Targets of `[[wikilinks]]` in the body, in order, without duplicates.
    pub links: Vec<String>,
    /// The whole file, front matter included.
    pub content: String,
    /// The note without its front matter.
    pub body: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VaultSuggestion {
    pub id: String,
    pub path: String,
    pub title: String,
    /// The note's full content when the suggestion was made.
    pub before: String,
    /// The full content the suggestion would write.
    pub after: String,
    pub reason: String,
    pub created_at: String,
    /// The AI app that suggested it, when it wasn't Lumen's own tutor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
}

pub fn vault_dir() -> PathBuf {
    crate::paths::data_root().join("vault")
}

fn suggestions_dir(dir: &Path) -> PathBuf {
    dir.join(".suggestions")
}

/// Only flat, lower-case `name.md` files: no paths, no traversal, no surprises.
pub fn safe_name(name: &str) -> Result<String> {
    let n = name.trim();
    let stem = n.strip_suffix(".md").ok_or_else(|| anyhow!("Note names end in .md: '{}'", n))?;
    let ok = !stem.is_empty()
        && stem.len() <= 80
        && stem.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && stem.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
    if !ok {
        bail!("Not a valid note name: '{}'", n);
    }
    Ok(n.to_string())
}

/// `"Chain Rule (calculus)"` → `chain-rule-calculus`.
pub fn slugify(title: &str) -> String {
    let mut out = String::new();
    for c in title.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let s: String = out.trim_matches('-').chars().take(70).collect();
    let s = s.trim_end_matches('-').to_string();
    if s.is_empty() {
        "note".to_string()
    } else {
        s
    }
}

/// Split `---\nkey: value\n---\nbody` into (front matter lines, body).
fn split_front_matter(raw: &str) -> (Vec<(String, String)>, &str) {
    let text = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let Some(rest) = text.strip_prefix("---\n").or_else(|| text.strip_prefix("---\r\n")) else {
        return (Vec::new(), text);
    };
    let mut fields = Vec::new();
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        offset += line.len();
        let l = line.trim_end_matches(['\r', '\n']);
        if l == "---" {
            return (fields, &rest[offset..]);
        }
        if let Some((k, v)) = l.split_once(':') {
            fields.push((k.trim().to_lowercase(), v.trim().to_string()));
        }
    }
    // No closing fence: treat the whole thing as body.
    (Vec::new(), text)
}

/// A body written by the model, minus what the app adds itself: a whole-body
/// `markdown` code fence, and any front matter (it is told to leave that out, and
/// cheap models don't — the note then showed two headers, one as text).
fn clean_body(body: &str) -> String {
    let mut b = body.trim().replace("\r\n", "\n");
    for lang in ["```markdown\n", "```md\n", "```\n"] {
        if b.starts_with(lang) && b.ends_with("```") && b.matches("```").count() == 2 {
            b = b[lang.len()..b.len() - 3].trim().to_string();
            break;
        }
    }
    loop {
        let (fields, rest) = split_front_matter(&b);
        if fields.is_empty() {
            break;
        }
        b = rest.trim_start().to_string();
    }
    b.trim().to_string()
}

fn front_matter_block(raw: &str) -> &str {
    let (fields, body) = split_front_matter(raw);
    if fields.is_empty() && body.len() == raw.len() {
        return "";
    }
    &raw[..raw.len() - body.len()]
}

fn parse_list(v: &str) -> Vec<String> {
    v.trim_start_matches('[')
        .trim_end_matches(']')
        .split(',')
        .map(|s| s.trim().trim_matches(['"', '\'']).to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// The prose of a note: fenced blocks and `inline code` blanked out, so
/// JSON in a drawing (`"edges": [["A","B"]]`) is never read as `[[links]]`.
pub fn prose_only(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut fenced = false;
    for line in body.split_inclusive('\n') {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
            out.push('\n');
            continue;
        }
        if fenced {
            out.push('\n');
            continue;
        }
        let mut in_code = false;
        for c in line.chars() {
            if c == '`' {
                in_code = !in_code;
                out.push(' ');
            } else {
                out.push(if in_code && c != '\n' { ' ' } else { c });
            }
        }
    }
    out
}

/// `[[Target]]`, `[[Target|alias]]`, `[[Target#heading]]` → `Target`.
pub fn extract_links(body: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let prose = prose_only(body);
    let mut rest = prose.as_str();
    while let Some(i) = rest.find("[[") {
        rest = &rest[i + 2..];
        let Some(j) = rest.find("]]") else { break };
        let inner = &rest[..j];
        rest = &rest[j + 2..];
        if inner.contains('\n') {
            continue;
        }
        let target = inner.split(['|', '#']).next().unwrap_or("").trim();
        if !target.is_empty() && !out.iter().any(|t| t.eq_ignore_ascii_case(target)) {
            out.push(target.to_string());
        }
    }
    out
}

pub fn parse_note(path: &str, raw: &str, updated_at: String) -> VaultNote {
    let (fields, body) = split_front_matter(raw);
    let get = |k: &str| fields.iter().find(|(key, _)| key == k).map(|(_, v)| v.trim_matches(['"', '\'']).to_string());
    let title = get("title")
        .filter(|t| !t.is_empty())
        .or_else(|| body.lines().find(|l| l.starts_with("# ")).map(|l| l[2..].trim().to_string()))
        .unwrap_or_else(|| path.trim_end_matches(".md").replace('-', " "));
    VaultNote {
        path: path.to_string(),
        title,
        concept: get("concept").filter(|c| !c.is_empty()),
        tags: fields.iter().find(|(k, _)| k == "tags").map(|(_, v)| parse_list(v)).unwrap_or_default(),
        links: extract_links(body),
        content: raw.to_string(),
        body: body.to_string(),
        updated_at,
    }
}

fn modified(path: &Path) -> String {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339())
        .unwrap_or_default()
}

/// Write via a temporary file and rename, so a crash never leaves half a note.
fn atomic_write(path: &Path, content: &str) -> Result<()> {
    let dir = path.parent().ok_or_else(|| anyhow!("no parent directory"))?;
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(".{}.tmp", Uuid::new_v4()));
    std::fs::write(&tmp, content)?;
    std::fs::rename(&tmp, path).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })?;
    Ok(())
}

pub fn list_notes(dir: &Path) -> Result<Vec<VaultNote>> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut notes = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let path = entry?.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else { continue };
        if safe_name(name).is_err() || !path.is_file() {
            continue;
        }
        let raw = std::fs::read_to_string(&path).unwrap_or_default();
        notes.push(parse_note(name, &raw, modified(&path)));
    }
    // Ties (two notes with the same title) fall back to the file name, so the
    // order, and which note a [[link]] opens first, never depends on the disk.
    notes.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()).then_with(|| a.path.cmp(&b.path)));
    Ok(notes)
}

pub fn read_note(dir: &Path, name: &str) -> Result<VaultNote> {
    let name = safe_name(name)?;
    let path = dir.join(&name);
    let raw = std::fs::read_to_string(&path).map_err(|_| anyhow!("No note named '{}'", name))?;
    Ok(parse_note(&name, &raw, modified(&path)))
}

/// The learner's own save: writes exactly what they typed.
pub fn write_note(dir: &Path, name: &str, content: &str) -> Result<VaultNote> {
    let name = safe_name(name)?;
    let path = dir.join(&name);
    atomic_write(&path, content)?;
    Ok(parse_note(&name, content, modified(&path)))
}

/// Move a note into `.trash/` beside the vault (recoverable by hand), with a
/// time stamp so trashing the same name twice keeps both.
pub fn trash_note(dir: &Path, name: &str) -> Result<PathBuf> {
    let name = safe_name(name)?;
    let from = dir.join(&name);
    if !from.is_file() {
        bail!("No note '{}'", name);
    }
    let trash = dir.join(".trash");
    std::fs::create_dir_all(&trash)?;
    let stem = name.trim_end_matches(".md");
    let to = trash.join(format!("{stem}-{}.md", Utc::now().format("%Y%m%d-%H%M%S")));
    std::fs::rename(&from, &to)?;
    Ok(to)
}

/// Put a trashed note back (`.trash/<stem>-<stamp>.md` → `<stem>.md`, or
/// `<stem>-2.md` if that name was taken since). Returns the restored note.
pub fn restore_note(dir: &Path, trashed: &str) -> Result<VaultNote> {
    let trashed = safe_name(trashed)?;
    let from = dir.join(".trash").join(&trashed);
    if !from.is_file() {
        bail!("Nothing in the trash named '{}'", trashed);
    }
    let stem = trashed.trim_end_matches(".md");
    // Drop the "-YYYYMMDD-HHMMSS" the trash added.
    let base = match stem.len().checked_sub(16) {
        Some(i) if stem.is_char_boundary(i) && stem[i..].starts_with('-') && stem[i + 1..].chars().filter(|c| c.is_ascii_digit()).count() == 14 => &stem[..i],
        _ => stem,
    };
    let name = (1..100)
        .map(|i| if i == 1 { format!("{base}.md") } else { format!("{base}-{i}.md") })
        .find(|n| !dir.join(n).exists())
        .ok_or_else(|| anyhow!("No free name to restore '{}'", base))?;
    std::fs::rename(&from, dir.join(&name))?;
    read_note(dir, &name)
}

/// `[[Old]]`, `[[old|shown]]`, `[[Old#part]]` → the same with `new`, outside
/// code. Returns the new text and how many links changed.
pub fn rewrite_links(body: &str, old: &str, new: &str) -> (String, usize) {
    let old_l = old.trim().to_lowercase();
    let mut out = String::with_capacity(body.len());
    let mut n = 0;
    let mut fenced = false;
    for line in body.split_inclusive('\n') {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
            out.push_str(line);
            continue;
        }
        if fenced || !line.contains("[[") {
            out.push_str(line);
            continue;
        }
        let mut rest = line;
        let mut in_code = false;
        while !rest.is_empty() {
            if rest.starts_with('`') {
                in_code = !in_code;
                out.push('`');
                rest = &rest[1..];
                continue;
            }
            if !in_code && rest.starts_with("[[") {
                if let Some(j) = rest[2..].find("]]") {
                    let inner = &rest[2..2 + j];
                    let cut = inner.find(['|', '#']).unwrap_or(inner.len());
                    if !inner.contains('\n') && inner[..cut].trim().to_lowercase() == old_l {
                        out.push_str("[[");
                        out.push_str(new.trim());
                        out.push_str(&inner[cut..]);
                        out.push_str("]]");
                        rest = &rest[2 + j + 2..];
                        n += 1;
                        continue;
                    }
                }
            }
            let c = rest.chars().next().unwrap();
            out.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    (out, n)
}

/// Say which idea a note is about, replacing what its front matter said before.
/// The rest of the note is untouched. A note with no front matter is left alone.
pub fn set_concept(dir: &Path, name: &str, concept: &str) -> Result<()> {
    let note = read_note(dir, name)?;
    if front_matter_block(&note.content).is_empty() {
        return Ok(());
    }
    let eol = if note.content.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = note.content.split(eol).map(str::to_string).collect();
    // Only look inside the block: the body may mention `concept:` too.
    let end = lines.iter().skip(1).position(|l| l.trim_end() == "---").map_or(1, |i| i + 1);
    let line = format!("concept: {concept}");
    match lines[..end].iter().position(|l| l.starts_with("concept:")) {
        Some(i) => lines[i] = line,
        None => lines.insert(1, line),
    }
    write_note(dir, name, &lines.join(eol))?;
    Ok(())
}

/// Set (or add) the `title:` line of a note's front matter.
fn with_title(raw: &str, title: &str) -> String {
    let title = title.replace(['\n', '\r'], " ");
    let block = front_matter_block(raw);
    if block.is_empty() {
        return format!("---\ntitle: {title}\n---\n\n{raw}");
    }
    let body = &raw[block.len()..];
    let mut lines: Vec<String> = block.lines().map(str::to_string).collect();
    let eol = if block.contains("\r\n") { "\r\n" } else { "\n" };
    match lines.iter().position(|l| l.trim_start().to_lowercase().starts_with("title:")) {
        Some(i) => lines[i] = format!("title: {title}"),
        None => lines.insert(1, format!("title: {title}")),
    }
    format!("{}{eol}{body}", lines.join(eol))
}

/// What a rename did: the note (at its new path) and the notes whose links followed it.
#[derive(Debug, Clone, Serialize)]
pub struct Renamed {
    pub note: VaultNote,
    pub old_path: String,
    pub relinked: Vec<String>,
}

/// Give a note a new title: its file takes the new name (when free), pending
/// suggestions follow it, and `[[links]]` to the old title in other notes
/// are rewritten so nothing points at a name that no longer exists.
pub fn retitle_note(dir: &Path, name: &str, new_title: &str) -> Result<Renamed> {
    let note = read_note(dir, name)?;
    let new_title = new_title.trim();
    if new_title.is_empty() {
        bail!("A note needs a title");
    }
    let old_title = note.title.clone();
    if new_title == old_title {
        return Ok(Renamed { old_path: note.path.clone(), note, relinked: Vec::new() });
    }
    // Links in the other notes.
    let mut relinked = Vec::new();
    for other in list_notes(dir)? {
        if other.path == note.path {
            continue;
        }
        let (text, n) = rewrite_links(&other.content, &old_title, new_title);
        if n > 0 {
            write_note(dir, &other.path, &text)?;
            relinked.push(other.path);
        }
    }
    // The note itself, under its new name if that name is free.
    let content = with_title(&note.content, new_title);
    let wanted = format!("{}.md", slugify(new_title));
    let path = if wanted != note.path && !dir.join(&wanted).exists() { wanted } else { note.path.clone() };
    write_note(dir, &note.path, &content)?;
    if path != note.path {
        std::fs::rename(dir.join(&note.path), dir.join(&path))?;
        // Suggestions waiting on the old name follow the note.
        let sd = suggestions_dir(dir);
        if let Ok(rd) = std::fs::read_dir(&sd) {
            for e in rd.flatten() {
                let p = e.path();
                let Ok(raw) = std::fs::read_to_string(&p) else { continue };
                let Ok(mut s) = serde_json::from_str::<VaultSuggestion>(&raw) else { continue };
                if s.path == note.path {
                    s.path = path.clone();
                    s.title = new_title.to_string();
                    // The title line changed under it: re-base so it still applies.
                    s.before = with_title(&s.before, new_title);
                    s.after = with_title(&s.after, new_title);
                    atomic_write(&p, &serde_json::to_string_pretty(&s)?)?;
                }
            }
        }
    }
    Ok(Renamed { note: read_note(dir, &path)?, old_path: note.path, relinked })
}

/// Create a new note from a title; never overwrites. Returns the new note.
pub fn create_note(dir: &Path, title: &str, concept: Option<&str>, body: &str) -> Result<VaultNote> {
    let title = title.trim();
    if title.is_empty() {
        bail!("A note needs a title");
    }
    let base = slugify(title);
    let name = (1..100)
        .map(|i| if i == 1 { format!("{base}.md") } else { format!("{base}-{i}.md") })
        .find(|n| !dir.join(n).exists())
        .ok_or_else(|| anyhow!("Too many notes named '{}'", title))?;
    let mut fm = format!("---\ntitle: {}\n", title.replace('\n', " "));
    if let Some(c) = concept.map(str::trim).filter(|c| !c.is_empty()) {
        fm.push_str(&format!("concept: {c}\n"));
    }
    fm.push_str("---\n\n");
    let content = format!("{fm}{}\n", clean_body(body));
    write_note(dir, &name, &content)
}

/// File a suggested rewrite of a note's body. The front matter is kept as is.
pub fn suggest_edit(dir: &Path, name: &str, new_body: &str, reason: &str, via: Option<&str>) -> Result<VaultSuggestion> {
    let note = read_note(dir, name)?;
    // Keep the note's own line endings: a CRLF note stays CRLF, so the review
    // shows only the lines that really change.
    let crlf = note.content.contains("\r\n");
    let body = clean_body(new_body);
    let body = if crlf { body.replace('\n', "\r\n") } else { body };
    let eol = if crlf { "\r\n" } else { "\n" };
    // ...and its spacing under the front matter.
    let lead: String = note.body.chars().take_while(|c| *c == '\n' || *c == '\r').collect();
    let after = format!("{}{}{}{}", front_matter_block(&note.content), lead, body, eol);
    if after.replace("\r\n", "\n").trim_end() == note.content.replace("\r\n", "\n").trim_end() {
        bail!("That suggestion would not change '{}'", note.path);
    }
    let s = VaultSuggestion {
        id: format!("sug-{}", &Uuid::new_v4().to_string()[..8]),
        path: note.path.clone(),
        title: note.title.clone(),
        before: note.content,
        after,
        reason: reason.trim().to_string(),
        created_at: Utc::now().to_rfc3339(),
        via: via.map(str::to_string),
    };
    atomic_write(&suggestions_dir(dir).join(format!("{}.json", s.id)), &serde_json::to_string_pretty(&s)?)?;
    Ok(s)
}

pub fn list_suggestions(dir: &Path) -> Result<Vec<VaultSuggestion>> {
    let sd = suggestions_dir(dir);
    if !sd.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&sd)? {
        let path = entry?.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        if let Ok(s) = serde_json::from_str::<VaultSuggestion>(&std::fs::read_to_string(&path).unwrap_or_default()) {
            // A suggestion for a note that was renamed or deleted can never be
            // applied; leave it on disk but don't offer it.
            if dir.join(&s.path).is_file() {
                out.push(s);
            }
        }
    }
    out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(out)
}

fn suggestion_path(dir: &Path, id: &str) -> Result<PathBuf> {
    let ok = id.starts_with("sug-") && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !ok {
        bail!("Not a suggestion id: '{}'", id);
    }
    Ok(suggestions_dir(dir).join(format!("{id}.json")))
}

/// Accept (apply) or reject (discard) a suggestion. Accepting fails, and keeps the
/// suggestion, if the note was edited after the suggestion was made.
pub fn resolve_suggestion(dir: &Path, id: &str, accept: bool) -> Result<Option<VaultNote>> {
    let sp = suggestion_path(dir, id)?;
    let s: VaultSuggestion = serde_json::from_str(
        &std::fs::read_to_string(&sp).map_err(|_| anyhow!("No suggestion '{}'", id))?,
    )?;
    if !accept {
        std::fs::remove_file(&sp)?;
        return Ok(None);
    }
    let current = read_note(dir, &s.path).map_err(|_| {
        anyhow!("'{}' was renamed or deleted after this suggestion was made; it was not applied", s.title)
    })?;
    if current.content != s.before {
        bail!("'{}' changed after this suggestion was made; it was not applied", s.title);
    }
    let note = write_note(dir, &s.path, &s.after)?;
    std::fs::remove_file(&sp)?;
    Ok(Some(note))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("lumen-vault-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn trashing_moves_a_note_aside_and_out_of_the_list() {
        let d = tmp();
        let n = create_note(&d, "Gone soon", None, "text").unwrap();
        let to = trash_note(&d, &n.path).unwrap();
        assert!(to.is_file());
        assert!(!d.join(&n.path).exists());
        assert!(list_notes(&d).unwrap().iter().all(|x| x.path != n.path));
        assert!(trash_note(&d, "../x.md").is_err());
    }

    #[test]
    fn a_trashed_note_comes_back_under_its_old_name() {
        let d = tmp();
        let n = create_note(&d, "Back again", None, "text").unwrap();
        let to = trash_note(&d, &n.path).unwrap();
        let back = restore_note(&d, to.file_name().unwrap().to_str().unwrap()).unwrap();
        assert_eq!(back.path, "back-again.md");
        assert_eq!(back.title, "Back again");
    }

    #[test]
    fn renaming_moves_the_file_and_the_links_follow() {
        let d = tmp();
        let a = create_note(&d, "Slope", None, "Rise over run.").unwrap();
        let b = create_note(&d, "Derivative", None, "The [[slope]] at a point, see [[Slope|it]] and [[Slope#Sign]].\n`[[Slope]]` stays.\n```\n[[Slope]]\n```").unwrap();
        suggest_edit(&d, &a.path, "Rise over run, the gradient.", "clearer", None).unwrap();
        let r = retitle_note(&d, &a.path, "Gradient of a line").unwrap();
        assert_eq!(r.note.path, "gradient-of-a-line.md");
        assert_eq!(r.note.title, "Gradient of a line");
        assert!(!d.join("slope.md").exists());
        assert_eq!(r.relinked, vec![b.path.clone()]);
        let b2 = read_note(&d, &b.path).unwrap();
        assert!(b2.body.contains("The [[Gradient of a line]] at a point, see [[Gradient of a line|it]] and [[Gradient of a line#Sign]]."));
        assert!(b2.body.contains("`[[Slope]]` stays."));
        assert!(b2.body.contains("```\n[[Slope]]\n```"));
        // The pending suggestion follows and still applies.
        let s = list_suggestions(&d).unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!(s[0].path, "gradient-of-a-line.md");
        assert!(resolve_suggestion(&d, &s[0].id, true).unwrap().is_some());
    }

    #[test]
    fn links_inside_code_are_not_links() {
        let body = "See [[Slope]].\n\n```visual\n{\"edges\": [[\"Heat\",\"Speed\"]]}\n```\n\nAnd `[[Not]]` but [[Chain Rule]].";
        assert_eq!(extract_links(body), vec!["Slope".to_string(), "Chain Rule".to_string()]);
    }

    #[test]
    fn a_model_body_never_brings_its_own_front_matter() {
        let d = tmp();
        let n = create_note(&d, "Slope", Some("slope"), "---\ntitle: Slope\n---\n\nRise over run.").unwrap();
        assert_eq!(n.content.matches("---").count(), 2, "{}", n.content);
        assert!(n.content.ends_with("Rise over run.\n"));
        let s = suggest_edit(&d, &n.path, "```markdown\n---\ntitle: Slope\nconcept: slope\n---\n\nRise over run, again.\n```", "x", None).unwrap();
        assert_eq!(s.after.matches("---").count(), 2, "{}", s.after);
        assert!(s.after.contains("Rise over run, again."));
        assert!(!s.after.contains("```"));
    }

    #[test]
    fn names_are_flat_and_safe() {
        assert!(safe_name("derivative.md").is_ok());
        assert!(safe_name("chain-rule_2.md").is_ok());
        for bad in ["../x.md", "a/b.md", "x.txt", ".hidden.md", "Upper.md", "", ".md", "a b.md", "..\\x.md"] {
            assert!(safe_name(bad).is_err(), "{bad} should be rejected");
        }
        assert_eq!(slugify("Chain Rule (calculus)!"), "chain-rule-calculus");
        assert_eq!(slugify("∂/∂x"), "x");
        assert_eq!(slugify("???"), "note");
    }

    #[test]
    fn parses_front_matter_and_links() {
        let raw = "---\ntitle: Derivative\nconcept: derivative\ntags: [maths, calculus]\n---\n\nSee [[Slope]], [[Limit|limits]] and [[slope#rise]].\n[[\nnot a link]]";
        let n = parse_note("derivative.md", raw, String::new());
        assert_eq!(n.title, "Derivative");
        assert_eq!(n.concept.as_deref(), Some("derivative"));
        assert_eq!(n.tags, vec!["maths", "calculus"]);
        assert_eq!(n.links, vec!["Slope", "Limit"]);
        assert!(n.body.starts_with("\nSee"));

        let plain = parse_note("my-idea.md", "# A heading\ntext", String::new());
        assert_eq!(plain.title, "A heading");
        assert!(plain.concept.is_none());
        assert_eq!(parse_note("my-idea.md", "text", String::new()).title, "my idea");
    }

    #[test]
    fn create_never_overwrites() {
        let d = tmp();
        let a = create_note(&d, "Slope", Some("slope"), "Rise over run.").unwrap();
        let b = create_note(&d, "Slope", None, "Another.").unwrap();
        assert_eq!(a.path, "slope.md");
        assert_eq!(b.path, "slope-2.md");
        assert_eq!(read_note(&d, "slope.md").unwrap().body.trim(), "Rise over run.");
        assert_eq!(list_notes(&d).unwrap().len(), 2);
        assert!(read_note(&d, "../slope.md").is_err());
    }

    #[test]
    fn suggestions_keep_front_matter_and_respect_learner_edits() {
        let d = tmp();
        create_note(&d, "Slope", Some("slope"), "Rise over run.").unwrap();

        // Accept: front matter kept, body replaced.
        let s = suggest_edit(&d, "slope.md", "Rise over run, with an example.", "add an example", None).unwrap();
        assert_eq!(list_suggestions(&d).unwrap().len(), 1);
        let n = resolve_suggestion(&d, &s.id, true).unwrap().unwrap();
        assert_eq!(n.concept.as_deref(), Some("slope"));
        assert_eq!(n.body.trim(), "Rise over run, with an example.");
        assert!(list_suggestions(&d).unwrap().is_empty());

        // Conflict: the learner edited after the suggestion, so it is not applied.
        let s2 = suggest_edit(&d, "slope.md", "Something else.", "rewrite", None).unwrap();
        write_note(&d, "slope.md", &format!("{}My own words.\n", front_matter_block(&n.content))).unwrap();
        assert!(resolve_suggestion(&d, &s2.id, true).is_err());
        assert_eq!(read_note(&d, "slope.md").unwrap().body.trim(), "My own words.");
        assert_eq!(list_suggestions(&d).unwrap().len(), 1);

        // Reject discards it.
        assert!(resolve_suggestion(&d, &s2.id, false).unwrap().is_none());
        assert!(list_suggestions(&d).unwrap().is_empty());

        // No-op suggestions and bad ids are refused.
        assert!(suggest_edit(&d, "slope.md", "My own words.", "same", None).is_err());
        assert!(resolve_suggestion(&d, "../../etc", true).is_err());
    }

    #[test]
    fn crlf_notes_parse_and_keep_their_line_endings() {
        let d = tmp();
        let raw = "---\r\ntitle: Slope\r\nconcept: slope\r\n---\r\n\r\nRise over run.\r\nSee [[Derivative]].\r\n";
        write_note(&d, "slope.md", raw).unwrap();
        let n = read_note(&d, "slope.md").unwrap();
        assert_eq!(n.title, "Slope");
        assert_eq!(n.concept.as_deref(), Some("slope"));
        assert_eq!(n.links, vec!["Derivative"]);
        assert_eq!(front_matter_block(raw), "---\r\ntitle: Slope\r\nconcept: slope\r\n---\r\n");

        // The same text with LF endings is no change at all, not a +0 -0 review.
        assert!(suggest_edit(&d, "slope.md", "Rise over run.\nSee [[Derivative]].", "same", None).is_err());

        // A real change keeps CRLF throughout, so only the edited line differs.
        let s = suggest_edit(&d, "slope.md", "Rise over run.\nSee [[Derivative]] and [[Limit]].", "link", None).unwrap();
        assert!(!s.after.replace("\r\n", "").contains('\n'), "mixed line endings: {:?}", s.after);
        let changed = s.before.lines().zip(s.after.lines()).filter(|(a, b)| a != b).count();
        assert_eq!(changed, 1);
    }

    #[test]
    fn a_suggestion_for_a_renamed_note_is_hidden_and_explains_itself() {
        let d = tmp();
        create_note(&d, "Slope", None, "Rise over run.").unwrap();
        let s = suggest_edit(&d, "slope.md", "Rise over run, steeply.", "tweak", None).unwrap();
        std::fs::rename(d.join("slope.md"), d.join("gradient.md")).unwrap();

        assert!(list_suggestions(&d).unwrap().is_empty());
        let err = resolve_suggestion(&d, &s.id, true).unwrap_err().to_string();
        assert!(err.contains("renamed or deleted"), "{err}");
        // Rejecting still clears it away.
        assert!(resolve_suggestion(&d, &s.id, false).unwrap().is_none());
        assert!(!d.join("gradient.md").read_to_string_ok().contains("steeply"));
    }

    #[test]
    fn duplicate_titles_get_their_own_files_in_a_stable_order() {
        let d = tmp();
        // Written out of order on purpose: the listing must not follow the disk.
        write_note(&d, "slope-b.md", "---\ntitle: Slope\n---\nB").unwrap();
        write_note(&d, "slope-a.md", "---\ntitle: slope\n---\nA").unwrap();
        create_note(&d, "Slope", None, "C").unwrap();
        create_note(&d, "SLOPE", None, "D").unwrap();
        let paths: Vec<String> = list_notes(&d).unwrap().into_iter().map(|n| n.path).collect();
        assert_eq!(paths, vec!["slope-2.md", "slope-a.md", "slope-b.md", "slope.md"]);
    }

    trait ReadOk {
        fn read_to_string_ok(&self) -> String;
    }
    impl ReadOk for PathBuf {
        fn read_to_string_ok(&self) -> String {
            std::fs::read_to_string(self).unwrap_or_default()
        }
    }
}
