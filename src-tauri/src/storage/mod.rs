pub mod vault;

use crate::graph::GraphStore;
use anyhow::Result;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentActionLogEntry {
    pub timestamp: String,
    pub agent: String, // "tutor" | "assessor"
    pub kind: String,  // "tool_call" | "tool_result" | "user_message" | "assistant_message" | "interaction"
    pub name: String,
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotebookPage {
    pub filename: String,
    pub title: String,
    pub content: String,
    pub updated_at: String,
}

pub fn notebooks_dir() -> PathBuf {
    GraphStore::find_repo_root().join("notebooks")
}

pub fn sessions_dir() -> PathBuf {
    GraphStore::find_repo_root().join("sessions")
}

/// The lesson in progress, so closing Lumen doesn't lose it: its session id,
/// when it started, and the tutor's conversation so far.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct CurrentLesson {
    pub session_id: String,
    pub started_at: String,
    #[serde(default)]
    pub conversation: Vec<crate::agent::ChatMessage>,
}

fn current_lesson_path() -> PathBuf {
    sessions_dir().join("current-lesson.json")
}

pub fn load_current_lesson() -> Option<CurrentLesson> {
    let raw = std::fs::read_to_string(current_lesson_path()).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn save_current_lesson(lesson: &CurrentLesson) -> Result<()> {
    let dir = sessions_dir();
    std::fs::create_dir_all(&dir)?;
    let tmp = dir.join("current-lesson.json.tmp");
    std::fs::write(&tmp, serde_json::to_string(lesson)?)?;
    std::fs::rename(&tmp, current_lesson_path())?;
    Ok(())
}

pub fn clear_current_lesson() {
    let _ = std::fs::remove_file(current_lesson_path());
}

/// Append an agent action log entry to `sessions/<session_id>.json`.
pub fn append_session_log(session_id: &str, entry: AgentActionLogEntry) -> Result<()> {
    let dir = sessions_dir();
    std::fs::create_dir_all(&dir)?;
    let path = dir.join(format!("{}.json", session_id));

    let mut entries: Vec<AgentActionLogEntry> = if path.exists() {
        let raw = std::fs::read_to_string(&path).unwrap_or_default();
        serde_json::from_str(&raw).unwrap_or_default()
    } else {
        Vec::new()
    };
    entries.push(entry);
    std::fs::write(&path, serde_json::to_string_pretty(&entries)?)?;
    Ok(())
}

/// Write a markdown + KaTeX session summary page to `notebooks/`.
pub fn write_notebook_page(
    session_id: &str,
    title: &str,
    concepts: &[String],
    markdown_body: &str,
) -> Result<NotebookPage> {
    let dir = notebooks_dir();
    std::fs::create_dir_all(&dir)?;
    let slug: String = title
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .chars()
        .take(40)
        .collect();
    let filename = format!("{}-{}.md", session_id, if slug.is_empty() { "summary" } else { &slug });
    let date = Utc::now().format("%Y-%m-%d").to_string();
    let concept_tags = concepts
        .iter()
        .map(|c| format!("`{}`", c))
        .collect::<Vec<_>>()
        .join(", ");

    let full_md = format!(
        "# {}\n\n- **Session ID:** `{}`\n- **Date:** {}\n- **Concepts covered:** {}\n\n{}\n",
        title, session_id, date, concept_tags, markdown_body.trim()
    );
    let path = dir.join(&filename);
    std::fs::write(&path, &full_md)?;

    Ok(NotebookPage {
        filename,
        title: title.to_string(),
        content: full_md,
        updated_at: Utc::now().to_rfc3339(),
    })
}

/// List all markdown notebook pages in `notebooks/`.
pub fn list_notebook_pages() -> Result<Vec<NotebookPage>> {
    let dir = notebooks_dir();
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut pages = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("md") {
            let filename = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("note.md")
                .to_string();
            let content = std::fs::read_to_string(&path).unwrap_or_default();
            let title = content
                .lines()
                .find(|l| l.starts_with("# "))
                .map(|l| l.trim_start_matches("# ").trim().to_string())
                .unwrap_or_else(|| filename.clone());
            let updated_at = entry
                .metadata()
                .and_then(|m| m.modified())
                .ok()
                .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339())
                .unwrap_or_default();
            pages.push(NotebookPage {
                filename,
                title,
                content,
                updated_at,
            });
        }
    }
    pages.sort_by(|a, b| b.filename.cmp(&a.filename));
    Ok(pages)
}
