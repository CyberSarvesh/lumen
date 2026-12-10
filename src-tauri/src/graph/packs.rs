//! Subject packs: a subject's ideas and their ties, in `data/packs/<subject>.cypher`.
//!
//! The seed holds maths, physics and AI. Every other subject comes as a pack,
//! applied whenever the graph has no idea in that subject yet: right after a
//! seed or reset, and once on an existing store when the app starts, so a
//! learner's map gains a new subject without losing anything they've done.

use crate::graph::{split_cypher, v_str, val_i64, GraphStore};
use anyhow::{anyhow, Context, Result};
use chrono::{Duration, Utc};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// Every subject Lumen teaches, in the order the app lists them.
/// Keep in step with `src/lib/subjects.ts`.
pub const SUBJECTS: &[&str] = &["maths", "physics", "chemistry", "ai"];

impl GraphStore {
    pub fn resolve_packs_dir() -> PathBuf {
        Self::find_repo_root().join("data").join("packs")
    }

    /// Apply every pack in `dir` whose subject has no idea in the graph yet.
    /// Each pack goes in one transaction, so it lands whole or not at all.
    /// Returns the subjects added.
    pub fn apply_subject_packs_from(&self, dir: &Path) -> Result<Vec<String>> {
        let mut files: Vec<PathBuf> = match std::fs::read_dir(dir) {
            Ok(entries) => entries
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().is_some_and(|x| x == "cypher"))
                .collect(),
            Err(_) => return Ok(Vec::new()),
        };
        files.sort();
        let today = Utc::now().format("%Y-%m-%d").to_string();
        let next = (Utc::now() + Duration::days(14)).format("%Y-%m-%d").to_string();
        let mut added = Vec::new();
        for file in files {
            let Some(subject) = file.file_stem().map(|s| s.to_string_lossy().to_string()) else {
                continue;
            };
            let mut p = BTreeMap::new();
            p.insert("s".to_string(), v_str(&subject));
            let have = self.query_params("MATCH (c:Concept {subject: $s}) RETURN count(c)", p)?;
            if have.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) > 0 {
                continue;
            }
            let script = std::fs::read_to_string(&file)
                .with_context(|| format!("Reading subject pack {}", file.display()))?
                .replace("{TODAY}", &today)
                .replace("{NEXT}", &next);
            let statements = split_cypher(&script);
            self.with_transaction(|conn| {
                for stmt in &statements {
                    conn.query(stmt)
                        .map_err(|e| anyhow!("Pack '{}' statement failed:\n{}\nError: {}", subject, stmt, e))?;
                }
                Ok(())
            })?;
            added.push(subject);
        }
        Ok(added)
    }

    /// Apply the packs in `data/packs`. Best effort at startup: a pack that
    /// fails is logged and the app opens with the subjects it has.
    pub fn apply_subject_packs(&self) -> Vec<String> {
        match self.apply_subject_packs_from(&Self::resolve_packs_dir()) {
            Ok(added) => {
                if !added.is_empty() {
                    eprintln!("[lumen] added subject packs: {}", added.join(", "));
                }
                added
            }
            Err(e) => {
                eprintln!("[lumen] could not apply subject packs: {e}");
                Vec::new()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seeded() -> GraphStore {
        let store = GraphStore::open_memory().unwrap();
        let cypher = std::fs::read_to_string(GraphStore::resolve_seed_cypher_path()).unwrap();
        store.execute_cypher_script(&cypher).unwrap();
        store
    }

    #[test]
    fn chemistry_arrives_once_tied_into_maths_and_physics() {
        let s = seeded();
        let before = s.get_full_graph(None).unwrap().concepts.len();
        assert_eq!(s.apply_subject_packs_from(&GraphStore::resolve_packs_dir()).unwrap(), vec!["chemistry"]);
        let g = s.get_full_graph(None).unwrap();
        let chem: Vec<_> = g.concepts.iter().filter(|c| c.subject == "chemistry").collect();
        assert_eq!(chem.len(), 15);
        assert_eq!(g.concepts.len(), before + 15);
        // Dates were filled in, and nothing arrives already due.
        let today = Utc::now().format("%Y-%m-%d").to_string();
        assert!(chem.iter().all(|c| c.next_review.as_str() > today.as_str()));
        // Bridges: a rate is a derivative, pH a logarithm.
        let rests = |id: &str| -> Vec<String> {
            g.edges
                .iter()
                .filter(|e| e.target == id && e.edge_type == "PREREQUISITE_OF")
                .map(|e| e.source.clone())
                .collect()
        };
        assert!(rests("reaction-rate").contains(&"derivative".to_string()));
        assert!(rests("acids-and-bases").contains(&"logarithm".to_string()));
        assert!(rests("enthalpy").contains(&"conservation-of-energy".to_string()));
        // A second pass adds nothing.
        assert!(s.apply_subject_packs_from(&GraphStore::resolve_packs_dir()).unwrap().is_empty());
        assert_eq!(s.get_full_graph(None).unwrap().concepts.len(), before + 15);
    }

    #[test]
    fn every_seeded_and_packed_subject_is_known() {
        let s = seeded();
        s.apply_subject_packs_from(&GraphStore::resolve_packs_dir()).unwrap();
        for c in s.get_full_graph(None).unwrap().concepts {
            assert!(SUBJECTS.contains(&c.subject.as_str()), "{} has unknown subject {}", c.id, c.subject);
        }
    }
}
