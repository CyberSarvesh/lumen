//! Subject packs: a subject's ideas and their ties, in `data/packs/<subject>.cypher`.
//!
//! The seed holds maths, physics and AI. Every other subject comes as a pack,
//! applied whenever the graph has no idea in that subject yet: right after a
//! seed or reset, and once on an existing store when the app starts, so a
//! learner's map gains a new subject without losing anything they've done.

use crate::graph::{split_cypher, v_str, val_i64, GraphStore};
use anyhow::{anyhow, Result};
use chrono::{Duration, Utc};
use std::collections::BTreeMap;

/// Every subject Lumen teaches, in the order the app lists them.
/// Keep in step with `src/lib/subjects.ts`.
pub const SUBJECTS: &[&str] = &["maths", "physics", "chemistry", "biology", "ai"];

/// The packs built into the app. A new file in `data/packs` needs a line here.
const PACKS: &[(&str, &str)] = &[
    ("chemistry", include_str!("../../../data/packs/chemistry.cypher")),
    // After chemistry: some of its ties start there.
    ("biology", include_str!("../../../data/packs/biology.cypher")),
];

impl GraphStore {
    /// Apply every built-in pack whose subject has no idea in the graph yet.
    /// Each pack goes in one transaction, so it lands whole or not at all.
    /// Returns the subjects added.
    pub fn add_missing_subjects(&self) -> Result<Vec<String>> {
        let today = Utc::now().format("%Y-%m-%d").to_string();
        let next = (Utc::now() + Duration::days(14)).format("%Y-%m-%d").to_string();
        let mut added = Vec::new();
        for (subject, pack) in PACKS {
            let subject = subject.to_string();
            let mut p = BTreeMap::new();
            p.insert("s".to_string(), v_str(&subject));
            let have = self.query_params("MATCH (c:Concept {subject: $s}) RETURN count(c)", p)?;
            if have.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) > 0 {
                continue;
            }
            let script = pack.replace("{TODAY}", &today).replace("{NEXT}", &next);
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

    /// Apply the packs. Best effort at startup: a pack that
    /// fails is logged and the app opens with the subjects it has.
    pub fn apply_subject_packs(&self) -> Vec<String> {
        match self.add_missing_subjects() {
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
        store.execute_cypher_script(crate::graph::SEED_CYPHER).unwrap();
        store
    }

    #[test]
    fn chemistry_arrives_once_tied_into_maths_and_physics() {
        let s = seeded();
        let before = s.get_full_graph(None).unwrap().concepts.len();
        assert_eq!(s.add_missing_subjects().unwrap(), vec!["chemistry", "biology"]);
        let g = s.get_full_graph(None).unwrap();
        let chem: Vec<_> = g.concepts.iter().filter(|c| c.subject == "chemistry").collect();
        assert_eq!(chem.len(), 15);
        assert_eq!(g.concepts.len(), before + 30);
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
        assert!(s.add_missing_subjects().unwrap().is_empty());
        assert_eq!(s.get_full_graph(None).unwrap().concepts.len(), before + 30);
    }

    #[test]
    fn biology_is_tied_into_the_other_subjects() {
        let s = seeded();
        s.add_missing_subjects().unwrap();
        let g = s.get_full_graph(None).unwrap();
        let bio: Vec<_> = g.concepts.iter().filter(|c| c.subject == "biology").collect();
        assert_eq!(bio.len(), 15);
        let tied = |from: &str, to: &str| g.edges.iter().any(|e| e.source == from && e.target == to);
        assert!(tied("concentration", "diffusion"));
        assert!(tied("reaction-rate", "enzymes"));
        assert!(tied("probability", "mendelian-genetics"));
        assert!(tied("derivative", "population-growth"));
        assert!(tied("neuron", "perceptron"));
        // Nothing arrives on its own, away from the rest of biology.
        assert!(bio.iter().all(|c| g.edges.iter().any(|e| e.source == c.id || e.target == c.id)));
    }

    #[test]
    fn every_seeded_and_packed_subject_is_known() {
        let s = seeded();
        s.add_missing_subjects().unwrap();
        for c in s.get_full_graph(None).unwrap().concepts {
            assert!(SUBJECTS.contains(&c.subject.as_str()), "{} has unknown subject {}", c.id, c.subject);
        }
    }
}
