//! Subject packs: a subject's ideas and their ties, in `data/packs/<subject>.cypher`.
//!
//! The seed holds maths, physics and AI. Every other subject comes as a pack,
//! applied whenever the graph has no idea in that subject yet: right after a
//! seed or reset, and once on an existing store when the app starts, so a
//! learner's map gains a new subject without losing anything they've done.
//!
//! AI is in the seed, and grew afterwards: `ai.cypher` is added idea by idea.

use crate::graph::{split_cypher, v_str, val_i64, val_str, GraphStore};
use anyhow::{anyhow, Result};
use chrono::{Duration, Utc};
use std::collections::{BTreeMap, BTreeSet};

/// Every subject Lumen teaches, in the order the app lists them.
/// Keep in step with `src/lib/subjects.ts`.
pub const SUBJECTS: &[&str] = &["maths", "physics", "chemistry", "biology", "ai"];

/// The packs built into the app. A new file in `data/packs` needs a line here.
const PACKS: &[(&str, &str)] = &[
    ("chemistry", include_str!("../../../data/packs/chemistry.cypher")),
    // After chemistry: some of its ties start there.
    ("biology", include_str!("../../../data/packs/biology.cypher")),
];

/// More ideas for a subject the seed already has.
const MORE_AI: &str = include_str!("../../../data/packs/ai.cypher");

/// A pack with its dates filled in: seen today, due in two weeks.
fn dated(pack: &str) -> String {
    let day = |d: i64| (Utc::now() + Duration::days(d)).format("%Y-%m-%d").to_string();
    pack.replace("{TODAY}", &day(0)).replace("{NEXT}", &day(14))
}

/// Every `'...'` that follows `key: ` in a pack's statement.
fn quoted<'a>(stmt: &'a str, key: &str) -> Vec<&'a str> {
    let open = format!("{key}: '");
    stmt.split(open.as_str()).skip(1).filter_map(|rest| rest.split('\'').next()).collect()
}

impl GraphStore {
    /// Apply every built-in pack whose subject has no idea in the graph yet.
    /// Each pack goes in one transaction, so it lands whole or not at all.
    /// Returns the subjects added.
    pub fn add_missing_subjects(&self) -> Result<Vec<String>> {
        let mut added = Vec::new();
        for (subject, pack) in PACKS {
            let subject = subject.to_string();
            let mut p = BTreeMap::new();
            p.insert("s".to_string(), v_str(&subject));
            let have = self.query_params("MATCH (c:Concept {subject: $s}) RETURN count(c)", p)?;
            if have.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) > 0 {
                continue;
            }
            let script = dated(pack);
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
        if !self.add_more_ai()?.is_empty() {
            added.push("ai".to_string());
        }
        Ok(added)
    }

    /// Add the AI ideas this map doesn't have, and their links, all or none.
    /// One the learner already added by the same name stays theirs, and is
    /// linked in its place. Returns the ids added.
    pub fn add_more_ai(&self) -> Result<BTreeSet<String>> {
        let here = self.query("MATCH (c:Concept) RETURN c.id, toLower(c.name)")?;
        let ids: BTreeSet<String> = here.rows.iter().map(|r| val_str(&r[0])).collect();
        let by_name: BTreeMap<String, String> = here.rows.iter().map(|r| (val_str(&r[1]), val_str(&r[0]))).collect();

        let mut new = BTreeSet::new();
        let mut theirs = BTreeMap::new();
        let mut run = Vec::new();
        for stmt in split_cypher(&dated(MORE_AI)) {
            if stmt.starts_with("CREATE") {
                let (Some(id), Some(name)) = (quoted(&stmt, "id").first().copied(), quoted(&stmt, "name").first().copied()) else {
                    return Err(anyhow!("An idea in the AI pack has no id or name:\n{stmt}"));
                };
                if ids.contains(id) {
                    continue;
                }
                if let Some(own) = by_name.get(&name.to_lowercase()) {
                    theirs.insert(id.to_string(), own.clone());
                    continue;
                }
                new.insert(id.to_string());
                run.push(stmt);
            } else {
                // A link between two ideas that were both here already is not ours to add.
                let ends: Vec<String> = quoted(&stmt, "id").iter().map(|s| s.to_string()).collect();
                if ends.iter().any(|e| new.contains(e)) {
                    run.push(ends.iter().filter_map(|e| Some((e, theirs.get(e)?))).fold(stmt, |s, (from, to)| {
                        s.replace(&format!("id: '{from}'"), &format!("id: '{to}'"))
                    }));
                }
            }
        }
        if !new.is_empty() {
            self.with_transaction(|conn| {
                for stmt in &run {
                    conn.query(stmt).map_err(|e| anyhow!("The AI pack failed:\n{stmt}\nError: {e}"))?;
                }
                Ok(())
            })?;
        }
        Ok(new)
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
        assert_eq!(s.add_missing_subjects().unwrap(), vec!["chemistry", "biology", "ai"]);
        let g = s.get_full_graph(None).unwrap();
        let chem: Vec<_> = g.concepts.iter().filter(|c| c.subject == "chemistry").collect();
        assert_eq!(chem.len(), 15);
        assert_eq!(g.concepts.len(), before + 52);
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
        assert_eq!(s.get_full_graph(None).unwrap().concepts.len(), before + 52);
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
    fn ai_grows_without_touching_what_was_learned() {
        let s = seeded();
        s.update_mastery("gradient-descent", 0.4, "explained it").unwrap();
        let was = s.get_full_graph(None).unwrap();
        // Two of the new ideas are here already, one of them under another id.
        s.add_concept("tokens", "Tokens", "ai", "Mine", 0.6, 0.5).unwrap();
        s.add_concept("llm", "language model", "ai", "Mine too", 0.7, 0.5).unwrap();
        let new = s.add_more_ai().unwrap();
        assert_eq!(new.len(), 20);
        assert!(s.add_more_ai().unwrap().is_empty());

        let g = s.get_full_graph(None).unwrap();
        assert_eq!(g.concepts.len(), was.concepts.len() + 22);
        for c in &was.concepts {
            assert!((g.concepts.iter().find(|x| x.id == c.id).unwrap().mastery - c.mastery).abs() < 1e-9, "{}", c.id);
        }
        // Theirs are linked in place of the ones they stand for.
        let tied = |from: &str, to: &str| g.edges.iter().any(|e| e.source == from && e.target == to);
        assert!(tied("tokens", "embeddings") && tied("llm", "hallucination") && tied("probability", "classification"));
        assert!(!tied("tokens", "llm"), "both theirs: linking them is up to the learner");
        assert!(g.concepts.iter().find(|c| c.id == "tokens").unwrap().learner_added);
        // Paths to the ideas that were here are as they were.
        let prereqs = |g: &crate::graph::types::FullGraphResponse| {
            let old: BTreeSet<&str> = was.concepts.iter().map(|c| c.id.as_str()).collect();
            g.edges.iter().filter(|e| e.edge_type == "PREREQUISITE_OF" && old.contains(e.target.as_str())).count()
        };
        assert_eq!(prereqs(&g), prereqs(&was));
        assert!(new.iter().all(|id| g.edges.iter().any(|e| &e.source == id || &e.target == id)));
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
