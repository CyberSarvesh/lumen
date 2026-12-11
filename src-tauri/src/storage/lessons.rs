//! Saved lessons: one file each under `sessions/lessons/`, holding the tutor's
//! conversation and the screen's copy of it, and a note of which one is open.

use anyhow::{anyhow, Result};
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct SavedLesson {
    pub session_id: String,
    pub started_at: String,
    #[serde(default)]
    pub conversation: Vec<crate::agent::ChatMessage>,
    #[serde(default)]
    pub title: String,
    /// What the lesson page showed, as the frontend wrote it.
    #[serde(default)]
    pub screen: Value,
}

#[derive(Debug, serde::Serialize)]
pub struct LessonSummary {
    pub session_id: String,
    pub title: String,
    pub started_at: String,
}

/// One store of lessons, rooted at a `sessions/` folder.
pub struct Lessons {
    dir: PathBuf,
}

impl Lessons {
    pub fn at(sessions: impl AsRef<Path>) -> Self {
        Self { dir: sessions.as_ref().to_path_buf() }
    }

    fn file(&self, id: &str) -> Result<PathBuf> {
        // Ids come from the frontend; only ever a file of our own.
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err(anyhow!("Not a lesson id: '{}'", id));
        }
        Ok(self.dir.join("lessons").join(format!("{id}.json")))
    }

    pub fn load(&self, id: &str) -> Option<SavedLesson> {
        let raw = std::fs::read_to_string(self.file(id).ok()?).ok()?;
        serde_json::from_str(&raw).ok()
    }

    pub fn save(&self, lesson: &SavedLesson) -> Result<()> {
        let path = self.file(&lesson.session_id)?;
        std::fs::create_dir_all(self.dir.join("lessons"))?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_string(lesson)?)?;
        std::fs::rename(&tmp, path)?;
        Ok(())
    }

    /// Newest first.
    pub fn list(&self) -> Vec<LessonSummary> {
        let mut out: Vec<LessonSummary> = std::fs::read_dir(self.dir.join("lessons"))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                let l = self.load(name.strip_suffix(".json")?)?;
                Some(LessonSummary { session_id: l.session_id, title: l.title, started_at: l.started_at })
            })
            .collect();
        out.sort_by(|a, b| b.started_at.cmp(&a.started_at));
        out
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        std::fs::remove_file(self.file(id)?)?;
        Ok(())
    }

    pub fn set_open(&self, id: &str) {
        let _ = std::fs::create_dir_all(&self.dir);
        let _ = std::fs::write(self.dir.join("open-lesson.txt"), id);
    }

    /// The lesson that was open last. A `current-lesson.json` from before
    /// lessons were kept apart becomes the first of them.
    pub fn open_id(&self) -> Option<String> {
        let old = self.dir.join("current-lesson.json");
        if let Some(l) = std::fs::read_to_string(&old)
            .ok()
            .and_then(|raw| serde_json::from_str::<SavedLesson>(&raw).ok())
        {
            if self.save(&l).is_ok() {
                self.set_open(&l.session_id);
                let _ = std::fs::remove_file(old);
            }
        }
        let id = std::fs::read_to_string(self.dir.join("open-lesson.txt")).ok()?;
        Some(id.trim().to_string()).filter(|id| !id.is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lessons_are_kept_apart_and_the_old_one_moves_over() {
        let dir = std::env::temp_dir().join(format!("lumen-lessons-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(
            dir.join("current-lesson.json"),
            r#"{"session_id":"sess-old","started_at":"2026-01-01","conversation":[]}"#,
        )
        .unwrap();
        let lessons = Lessons::at(&dir);
        assert_eq!(lessons.open_id().as_deref(), Some("sess-old"));
        lessons
            .save(&SavedLesson { session_id: "sess-new".into(), started_at: "2026-02-01".into(), ..Default::default() })
            .unwrap();
        let ids: Vec<_> = lessons.list().into_iter().map(|l| l.session_id).collect();
        assert_eq!(ids, ["sess-new", "sess-old"]);
        lessons.delete("sess-old").unwrap();
        assert_eq!(lessons.list().len(), 1);
        assert!(lessons.delete("../x").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
