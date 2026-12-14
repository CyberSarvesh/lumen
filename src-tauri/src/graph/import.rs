//! Turning a folder of the learner's notes into ideas on their map. First a
//! plan they can look over (`plan_import`), then only what they approve.
//! No model is involved: each note is a possible idea, and a `[[link]]`
//! between two notes is a tie between their ideas.

use crate::graph::GraphStore;
use crate::storage::import::{in_vault, Copied, Scan, SourceNote};
use crate::storage::vault;
use anyhow::Result;
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NoteStatus {
    /// Not seen before: can come in as a new idea.
    New,
    /// Its title is an idea already on the map: the note would be about that.
    OnMap,
    /// Brought in by an earlier import.
    Imported,
    /// Lumen already has a note of its own by this title.
    TitleTaken,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlanNote {
    pub rel: String,
    pub title: String,
    pub words: usize,
    pub status: NoteStatus,
    /// The idea it is already about, when `status` is `OnMap`.
    pub concept_id: Option<String>,
    /// A guess from its tags and folders; the learner can change it.
    pub subject: Option<String>,
    /// How many other notes in the folder, or ideas on the map, it links to.
    pub links: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportPlan {
    pub folder: String,
    pub notes: Vec<PlanNote>,
    pub too_large: usize,
    pub truncated: bool,
}

/// Words that place a note in one of Lumen's subjects.
const SUBJECT_WORDS: &[(&str, &[&str])] = &[
    (
        "maths",
        &[
            "math",
            "maths",
            "mathematics",
            "calculus",
            "algebra",
            "geometry",
            "statistics",
            "probability",
            "trigonometry",
        ],
    ),
    (
        "physics",
        &[
            "physics",
            "mechanics",
            "thermodynamics",
            "electromagnetism",
            "optics",
            "quantum",
            "relativity",
        ],
    ),
    (
        "chemistry",
        &[
            "chemistry",
            "chem",
            "organic",
            "inorganic",
            "biochemistry",
            "stoichiometry",
        ],
    ),
    (
        "ai",
        &[
            "ai",
            "ml",
            "machine",
            "learning",
            "neural",
            "llm",
            "transformers",
            "datascience",
        ],
    ),
];

/// The subject a note's tags, or else its folders, name.
fn guess_subject(note: &SourceNote) -> Option<&'static str> {
    let folders = note.rel.rsplit_once('/').map_or("", |(f, _)| f);
    for source in [note.tags.join(" "), folders.to_string()] {
        let lower = source.to_lowercase();
        let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).collect();
        if let Some((subject, _)) = SUBJECT_WORDS
            .iter()
            .find(|(_, keys)| keys.iter().any(|k| words.contains(k)))
        {
            return Some(subject);
        }
    }
    None
}

impl GraphStore {
    /// What importing this folder would mean. Changes nothing.
    pub fn plan_import(&self, scan: &Scan, vault_dir: &Path) -> Result<ImportPlan> {
        let ideas = self.get_full_graph(None)?.concepts;
        let existing = vault::list_notes(vault_dir)?;
        let notes = scan
            .notes
            .iter()
            .map(|n| {
                let idea = ideas.iter().find(|c| c.name.eq_ignore_ascii_case(&n.title));
                let status = match in_vault(&existing, &scan.folder, n) {
                    Some(Copied::Already(_)) => NoteStatus::Imported,
                    Some(_) => NoteStatus::TitleTaken,
                    None if idea.is_some() => NoteStatus::OnMap,
                    None => NoteStatus::New,
                };
                let links = n
                    .links
                    .iter()
                    .filter(|l| !l.eq_ignore_ascii_case(&n.title))
                    .filter(|l| {
                        scan.notes.iter().any(|o| o.title.eq_ignore_ascii_case(l))
                            || ideas.iter().any(|c| c.name.eq_ignore_ascii_case(l))
                    })
                    .count();
                PlanNote {
                    rel: n.rel.clone(),
                    title: n.title.clone(),
                    words: n.raw.split_whitespace().count(),
                    status,
                    concept_id: idea.map(|c| c.id.clone()),
                    subject: idea
                        .map(|c| c.subject.clone())
                        .or_else(|| guess_subject(n).map(str::to_string)),
                    links,
                }
            })
            .collect();
        Ok(ImportPlan {
            folder: scan
                .folder
                .to_string_lossy()
                .trim_start_matches(r"\\?\")
                .to_string(),
            notes,
            too_large: scan.too_large,
            truncated: scan.truncated,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::import::{scan, tests::folder};

    #[test]
    fn plans_new_notes_known_ideas_and_guessed_subjects() {
        let store = GraphStore::open_memory().unwrap();
        store
            .add_concept("derivative", "Derivative", "maths", "Slope.", 0.6, 0.8)
            .unwrap();
        let src = folder(&[
            (
                "Calculus/Chain Rule.md",
                "Builds on [[Derivative]] and [[Nothing]].",
            ),
            ("Derivative.md", "mine"),
            ("Recipes/Soup.md", "onions"),
            ("Spring.md", "---\ntags: [physics/waves]\n---\nboing"),
        ]);
        let vault_dir = folder(&[]);
        let plan = store
            .plan_import(&scan(&src, &vault_dir.join("no")).unwrap(), &vault_dir)
            .unwrap();
        let by = |t: &str| plan.notes.iter().find(|n| n.title == t).unwrap();
        assert_eq!(
            (
                by("Chain Rule").status,
                by("Chain Rule").subject.as_deref(),
                by("Chain Rule").links
            ),
            (NoteStatus::New, Some("maths"), 1)
        );
        assert_eq!(
            (
                by("Derivative").status,
                by("Derivative").concept_id.as_deref()
            ),
            (NoteStatus::OnMap, Some("derivative"))
        );
        assert_eq!(by("Soup").subject, None);
        assert_eq!(by("Spring").subject.as_deref(), Some("physics"));
        assert!(
            !vault_dir.join("soup.md").exists(),
            "planning copies nothing"
        );
        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }
}
