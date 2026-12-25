//! Turning a folder of the learner's notes into ideas on their map. First a
//! plan they can look over (`plan_import`), then only what they approve.
//! No model is involved: each note is a possible idea, and a `[[link]]`
//! between two notes is a tie between their ideas.

use crate::graph::packs::SUBJECTS;
use crate::graph::types::ConceptNode;
use crate::graph::{v_str, GraphStore, TracedConn};
use crate::storage::import::{copy_into, in_vault, Copied, Scan, SourceNote};
use crate::storage::vault;
use anyhow::{anyhow, Result};
use chrono::{Duration, Utc};
use relate::Value;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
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

/// One note the learner chose to bring in.
#[derive(Debug, Clone, Deserialize)]
pub struct Pick {
    pub rel: String,
    /// The subject of its idea; `None` brings the note in without one.
    pub subject: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ImportResult {
    /// Notes copied into Lumen's vault.
    pub notes: usize,
    /// New ideas on the map, by id.
    pub ideas: Vec<String>,
    /// New ties between ideas.
    pub ties: usize,
    /// Titles left out because Lumen has its own note by that name.
    pub skipped: Vec<String>,
}

pub(super) struct NewIdea {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub description: String,
    pub importance: f64,
    /// The map pack it came in, if it did.
    pub pack: Option<String>,
}

/// A link to make, by id. The kind is written into the query, so it is one of
/// Lumen's own words and never text from a file.
pub(super) struct Tie {
    pub from: String,
    pub kind: &'static str,
    pub to: String,
}

/// The note's first line of prose, to say what the idea is.
fn describe(note: &SourceNote) -> String {
    let parsed = vault::parse_note("note.md", &note.raw, String::new());
    let line = parsed
        .body
        .lines()
        .map(str::trim)
        .find(|l| l.chars().next().is_some_and(char::is_alphabetic));
    match line {
        Some(l) => {
            let plain = l
                .replace("[[", "")
                .replace("]]", "")
                .replace(['*', '`'], "");
            let mut short: String = plain.chars().take(160).collect();
            if short.len() < plain.len() {
                short.push('…');
            }
            short
        }
        None => format!("From your note {}.", note.title),
    }
}

/// An id no idea has yet, made from the name.
pub(super) fn free_id(name: &str, taken: &HashSet<String>) -> String {
    let base = vault::slugify(name);
    (1..)
        .map(|i| {
            if i == 1 {
                base.clone()
            } else {
                format!("{base}-{i}")
            }
        })
        .find(|id| !taken.contains(id))
        .unwrap_or(base)
}

/// Whether the vault note names an idea that is no longer on the map.
fn lost_idea(existing: &[vault::VaultNote], path: &str, ideas: &[ConceptNode]) -> bool {
    existing
        .iter()
        .find(|v| v.path == path)
        .and_then(|v| v.concept.as_deref())
        .is_some_and(|c| !ideas.iter().any(|i| i.id == c))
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
        "biology",
        &[
            "biology",
            "bio",
            "genetics",
            "anatomy",
            "physiology",
            "ecology",
            "botany",
            "zoology",
            "neuroscience",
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
        // Every name a link can land on, gathered once.
        let names: HashSet<String> = scan
            .notes
            .iter()
            .map(|n| n.title.to_lowercase())
            .chain(ideas.iter().map(|c| c.name.to_lowercase()))
            .collect();
        let notes = scan
            .notes
            .iter()
            .map(|n| {
                let idea = ideas.iter().find(|c| c.name.eq_ignore_ascii_case(&n.title));
                let status = match in_vault(&existing, &scan.folder, n) {
                    // Its idea has gone (a fresh start keeps the notes), so it
                    // can be brought back.
                    Some(Copied::Already(path))
                        if idea.is_none() && lost_idea(&existing, &path, &ideas) =>
                    {
                        NoteStatus::New
                    }
                    Some(Copied::Already(_)) => NoteStatus::Imported,
                    Some(_) => NoteStatus::TitleTaken,
                    None if idea.is_some() => NoteStatus::OnMap,
                    None => NoteStatus::New,
                };
                let links = n
                    .links
                    .iter()
                    .filter(|l| !l.eq_ignore_ascii_case(&n.title))
                    .filter(|l| names.contains(&l.to_lowercase()))
                    .count();
                PlanNote {
                    rel: n.rel.clone(),
                    title: n.title.clone(),
                    words: vault::parse_note("note.md", &n.raw, String::new())
                        .body
                        .split_whitespace()
                        .count(),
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

    /// Bring in the chosen notes: copy each into the vault, give the new ones an
    /// idea on the map (faint: writing about something isn't knowing it), and
    /// tie ideas whose notes link to each other. Ties are only added where at
    /// least one end is new, so the map's existing shape is left alone.
    pub fn apply_import(
        &self,
        scan: &Scan,
        vault_dir: &Path,
        picks: &[Pick],
    ) -> Result<ImportResult> {
        if let Some(s) = picks
            .iter()
            .filter_map(|p| p.subject.as_deref())
            .find(|s| !SUBJECTS.contains(s))
        {
            return Err(anyhow!("Unknown subject '{}'", s));
        }
        let graph = self.get_full_graph(None)?;
        let mut taken: HashSet<String> = graph.concepts.iter().map(|c| c.id.clone()).collect();
        let mut by_name: HashMap<String, String> = graph
            .concepts
            .iter()
            .map(|c| (c.name.to_lowercase(), c.id.clone()))
            .collect();

        let on_map: HashSet<String> = taken.clone();
        let mut existing = vault::list_notes(vault_dir)?;
        let mut result = ImportResult::default();
        let mut ideas: Vec<NewIdea> = Vec::new();
        let mut brought: Vec<(&SourceNote, String)> = Vec::new();
        for pick in picks {
            let Some(note) = scan.notes.iter().find(|n| n.rel == pick.rel) else {
                continue;
            };
            let name = note.title.to_lowercase();
            // What an earlier copy says it is about, if that idea is still here.
            let tied = match in_vault(&existing, &scan.folder, note) {
                Some(Copied::Already(path)) => existing
                    .iter()
                    .find(|v| v.path == path)
                    .and_then(|v| v.concept.clone())
                    .filter(|c| on_map.contains(c)),
                _ => None,
            };
            let known = tied.clone().or_else(|| by_name.get(&name).cloned());
            let fresh = match (&known, &pick.subject) {
                (None, Some(subject)) => Some(NewIdea {
                    id: free_id(&note.title, &taken),
                    name: note.title.clone(),
                    subject: subject.clone(),
                    description: describe(note),
                    importance: 0.5,
                    pack: None,
                }),
                _ => None,
            };
            let concept = known.or_else(|| fresh.as_ref().map(|i| i.id.clone()));
            match copy_into(
                vault_dir,
                &mut existing,
                &scan.folder,
                note,
                concept.as_deref(),
            )? {
                Copied::New(_) => result.notes += 1,
                // Brought in before without an idea, or with one that has since
                // gone: it can have one now.
                Copied::Already(path) => {
                    if let (None, Some(c)) = (&tied, concept.as_deref()) {
                        vault::set_concept(vault_dir, &path, c)?;
                    }
                }
                Copied::TitleTaken(_) => {
                    result.skipped.push(note.title.clone());
                    continue;
                }
            }
            if let Some(idea) = fresh {
                taken.insert(idea.id.clone());
                by_name.insert(name, idea.id.clone());
                result.ideas.push(idea.id.clone());
                ideas.push(idea);
            }
            if let Some(c) = concept {
                brought.push((note, c));
            }
        }

        let new: HashSet<&str> = result.ideas.iter().map(String::as_str).collect();
        let mut ties: Vec<(String, String)> = Vec::new();
        for (note, from) in &brought {
            for link in &note.links {
                let Some(to) = by_name.get(&link.to_lowercase()) else {
                    continue;
                };
                let known = ties
                    .iter()
                    .any(|(a, b)| (a == from && b == to) || (a == to && b == from));
                if to != from
                    && !known
                    && (new.contains(from.as_str()) || new.contains(to.as_str()))
                {
                    ties.push((from.clone(), to.clone()));
                }
            }
        }
        result.ties = ties.len();
        // Every tie has a new idea at one end, so none can exist already.
        let ties: Vec<Tie> = ties.into_iter().map(|(from, to)| Tie { from, kind: "RELATED_TO", to }).collect();
        let soon = (Utc::now() + Duration::days(3)).format("%Y-%m-%d").to_string();
        self.write_ideas(&ideas, &soon, &ties)?;
        Ok(result)
    }

    /// Add the ideas and ties in one transaction: all of them, or none.
    /// `first_review` is the day they first come up for review; empty for ideas
    /// nobody has studied yet, which have nothing to fade.
    pub(super) fn write_ideas(&self, ideas: &[NewIdea], first_review: &str, ties: &[Tie]) -> Result<()> {
        let today = Utc::now().format("%Y-%m-%d").to_string();
        self.with_transaction(|conn| {
            for i in ideas {
                let p = BTreeMap::from([
                    ("id".to_string(), v_str(&i.id)),
                    ("name".to_string(), v_str(&i.name)),
                    ("subject".to_string(), v_str(&i.subject)),
                    ("description".to_string(), v_str(&i.description)),
                    ("importance".to_string(), Value::Float(i.importance)),
                    ("pack".to_string(), i.pack.as_deref().map(v_str).unwrap_or(Value::Null)),
                    ("mastery".to_string(), Value::Float(0.05)),
                    ("confidence".to_string(), Value::Float(0.1)),
                    ("today".to_string(), v_str(&today)),
                    ("next".to_string(), v_str(first_review)),
                ]);
                conn.traced_with_params(
                    "CREATE (c:Concept {id: $id, name: $name, subject: $subject, description: $description,
                        mastery: $mastery, confidence: $confidence, importance: $importance,
                        last_reviewed: $today, next_review: $next, origin: 'learner', pack: $pack})",
                    p,
                )?;
            }
            for Tie { from, kind, to } in ties {
                let p = BTreeMap::from([("a".to_string(), v_str(from)), ("b".to_string(), v_str(to))]);
                conn.traced_with_params(
                    &format!("MATCH (a:Concept {{id: $a}}), (b:Concept {{id: $b}}) CREATE (a)-[:{kind}]->(b)"),
                    p,
                )?;
            }
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::import::{scan, tests::folder};

    #[test]
    fn brings_in_only_what_was_chosen_and_ties_linked_notes() {
        let store = GraphStore::open_memory().unwrap();
        store
            .add_concept("derivative", "Derivative", "maths", "Slope.", 0.6, 0.8)
            .unwrap();
        let src = folder(&[
            ("Chain Rule.md", "# Chain\nHow to differentiate **composed** things, using the [[Derivative]] and [[Spring]]."),
            ("Derivative.md", "mine"),
            ("Spring.md", "boing"),
            ("Soup.md", "onions, not [[Chain Rule]]"),
            ("Left Out.md", "x"),
        ]);
        let vault_dir = folder(&[]);
        let found = scan(&src, &vault_dir.join("no")).unwrap();
        let pick = |rel: &str, subject: Option<&str>| Pick {
            rel: rel.into(),
            subject: subject.map(str::to_string),
        };
        let picks = [
            pick("Chain Rule.md", Some("maths")),
            pick("Derivative.md", Some("maths")),
            pick("Spring.md", Some("physics")),
            pick("Soup.md", None),
        ];
        let done = store.apply_import(&found, &vault_dir, &picks).unwrap();
        assert_eq!((done.notes, done.ties), (4, 2));
        assert_eq!(done.ideas, ["chain-rule", "spring"]);

        let graph = store.get_full_graph(None).unwrap();
        let chain = graph
            .concepts
            .iter()
            .find(|c| c.id == "chain-rule")
            .unwrap();
        assert!(chain.mastery < 0.1 && chain.learner_added);
        assert!(
            chain
                .description
                .starts_with("How to differentiate composed things"),
            "{}",
            chain.description
        );
        // The idea already there keeps what was learned, and its note is about it.
        assert_eq!(
            graph
                .concepts
                .iter()
                .find(|c| c.id == "derivative")
                .unwrap()
                .mastery,
            0.6
        );
        assert_eq!(
            vault::read_note(&vault_dir, "derivative.md")
                .unwrap()
                .concept
                .as_deref(),
            Some("derivative")
        );
        assert_eq!(
            vault::read_note(&vault_dir, "soup.md").unwrap().concept,
            None
        );
        assert!(!vault_dir.join("left-out.md").exists());

        // A second run adds nothing; a note left without an idea can gain one.
        let again = store
            .apply_import(
                &found,
                &vault_dir,
                &[
                    pick("Spring.md", Some("physics")),
                    pick("Soup.md", Some("chemistry")),
                ],
            )
            .unwrap();
        assert_eq!((again.notes, again.ideas.len()), (0, 1));
        assert_eq!(
            vault::read_note(&vault_dir, "soup.md")
                .unwrap()
                .concept
                .as_deref(),
            Some("soup")
        );
        assert!(store
            .apply_import(&found, &vault_dir, &[pick("Soup.md", Some("cooking"))])
            .is_err());
        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }

    #[test]
    fn after_a_fresh_start_the_notes_can_bring_their_ideas_back() {
        let src = folder(&[
            ("Spring.md", "---\ntags: [physics]\n---\nTwo words"),
            ("Jobs.md", "x"),
        ]);
        let vault_dir = folder(&[]);
        let found = scan(&src, &vault_dir.join("no")).unwrap();
        let picks = [
            Pick {
                rel: "Spring.md".into(),
                subject: Some("physics".into()),
            },
            Pick {
                rel: "Jobs.md".into(),
                subject: None,
            },
        ];
        GraphStore::open_memory()
            .unwrap()
            .apply_import(&found, &vault_dir, &picks)
            .unwrap();

        // A new, empty map over the same vault.
        let plan = GraphStore::open_memory()
            .unwrap()
            .plan_import(&found, &vault_dir)
            .unwrap();
        let by = |t: &str| plan.notes.iter().find(|n| n.title == t).unwrap();
        assert_eq!(
            (by("Spring").status, by("Spring").words),
            (NoteStatus::New, 2)
        );
        assert_eq!(by("Jobs").status, NoteStatus::Imported);

        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }

    /// `cargo test -- --ignored --nocapture large_vault`
    #[test]
    #[ignore = "times a large import"]
    fn large_vault() {
        let files: Vec<(String, String)> = (0..1500)
            .map(|i| {
                (
                    format!("Note {i}.md"),
                    format!(
                        "---\ntags: [maths]\n---\nSee [[Note {}]] and [[Note {}]].",
                        (i + 1) % 1500,
                        (i * 7) % 1500
                    ),
                )
            })
            .collect();
        let refs: Vec<(&str, &str)> = files
            .iter()
            .map(|(a, b)| (a.as_str(), b.as_str()))
            .collect();
        let src = folder(&refs);
        let vault_dir = folder(&[]);
        let store = GraphStore::open_memory().unwrap();
        // As the app's own stores have it.
        store
            .query_params(
                "CREATE CONSTRAINT concept_id_unique FOR (c:Concept) REQUIRE c.id IS UNIQUE",
                BTreeMap::new(),
            )
            .unwrap();
        let mut t = std::time::Instant::now();
        let mut lap = |what: &str| {
            println!("{what}: {:.1?}", t.elapsed());
            t = std::time::Instant::now();
        };
        let found = scan(&src, &vault_dir.join("no")).unwrap();
        lap("scan");
        let plan = store.plan_import(&found, &vault_dir).unwrap();
        lap("plan");
        let picks: Vec<Pick> = plan
            .notes
            .iter()
            .map(|n| Pick {
                rel: n.rel.clone(),
                subject: n.subject.clone(),
            })
            .collect();
        let done = store.apply_import(&found, &vault_dir, &picks).unwrap();
        lap("apply");
        store.mirror_vault(&vault_dir);
        lap("mirror");
        store.plan_import(&found, &vault_dir).unwrap();
        lap("plan again");
        assert_eq!((done.notes, done.ideas.len()), (1500, 1500));
        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }

    #[test]
    fn a_note_follows_its_idea_when_the_new_id_differs() {
        let src = folder(&[("Spring.md", "boing")]);
        let vault_dir = folder(&[]);
        let found = scan(&src, &vault_dir.join("no")).unwrap();
        let picks = [Pick {
            rel: "Spring.md".into(),
            subject: Some("physics".into()),
        }];
        let first = GraphStore::open_memory().unwrap();
        first
            .add_concept("spring", "Water spring", "physics", "A source.", 0.5, 0.5)
            .unwrap();
        assert_eq!(
            first
                .apply_import(&found, &vault_dir, &picks)
                .unwrap()
                .ideas,
            ["spring-2"]
        );

        // On a new, empty map the id is free again, and the note moves to it.
        let done = GraphStore::open_memory()
            .unwrap()
            .apply_import(&found, &vault_dir, &picks)
            .unwrap();
        assert_eq!(done.ideas, ["spring"]);
        let note = vault::read_note(&vault_dir, "spring.md").unwrap();
        assert_eq!(note.concept.as_deref(), Some("spring"));
        assert_eq!(note.body.trim(), "boing");
        std::fs::remove_dir_all(src).unwrap();
        std::fs::remove_dir_all(vault_dir).unwrap();
    }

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
