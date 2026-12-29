//! How a learner began: with an empty map the tutor grows with them, or with the
//! sample learner. The choice is a `Learner` node in the graph.

use super::vector::EMBEDDINGS_JSON;
use crate::graph::{v_str, val_i64, val_str, GraphStore, SEED_CYPHER};
use anyhow::{anyhow, Result};
use std::collections::BTreeMap;
use std::path::Path;

/// A new store that hasn't been asked yet.
pub const PENDING: &str = "pending";
/// An empty map.
pub const BLANK: &str = "blank";
/// The seeded sample learner.
pub const SAMPLE: &str = "sample";

fn is_rule(line: &str) -> bool {
    line.trim().starts_with("CREATE CONSTRAINT")
}

impl GraphStore {
    /// Open the app's store without writing a learner into it. Stores that
    /// already hold ideas keep getting new subject packs, unless they began blank.
    pub fn open_for_app(path: impl AsRef<Path>) -> Result<Self> {
        let store = Self::open_unseeded(path)?;
        match store.start_state()?.as_str() {
            PENDING => {}
            BLANK => store.grow_placed_map(),
            _ => {
                store.apply_subject_packs();
                store.apply_sample_embeddings();
            }
        }
        store.fade();
        Ok(store)
    }

    /// "Find my starting sky" makes a map of the sample's ideas, which should
    /// grow with it. The new ones arrive dark. A map begun empty is left alone.
    fn grow_placed_map(&self) {
        let grow = || -> Result<()> {
            let ours = self.query(
                "MATCH (c:Concept) WHERE c.id IN ['function', 'velocity', 'atom', 'cell', 'gradient-descent']
                 AND coalesce(c.origin, '') <> 'learner' RETURN count(c)",
            )?;
            if ours.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) < 5 {
                return Ok(());
            }
            let new = self.add_more_ai()?;
            for id in &new {
                let mut p = BTreeMap::new();
                p.insert("id".to_string(), v_str(id));
                self.query_params(
                    "MATCH (c:Concept {id: $id}) SET c.mastery = 0.05, c.confidence = 0.1, c.next_review = ''",
                    p,
                )?;
            }
            if !new.is_empty() {
                self.apply_sample_embeddings();
            }
            Ok(())
        };
        if let Err(e) = grow() {
            eprintln!("[lumen] could not add the new ideas: {e}");
        }
    }

    /// Vectors are an extra: if they cannot be applied the map still works.
    fn apply_sample_embeddings(&self) {
        if let Err(e) = self.apply_embeddings_json(EMBEDDINGS_JSON) {
            eprintln!("[lumen] could not apply idea embeddings: {e}");
        }
    }

    /// `pending`, `blank` or `sample`. A store from before the choice existed
    /// has ideas and no marker, and counts as the sample.
    pub fn start_state(&self) -> Result<String> {
        let marker = self.query("MATCH (l:Learner) RETURN l.start")?;
        if let Some(row) = marker.rows.first() {
            return Ok(val_str(&row[0]));
        }
        let ideas = self.query("MATCH (c:Concept) RETURN count(c)")?;
        let any = ideas.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) > 0;
        Ok(if any { SAMPLE } else { PENDING }.to_string())
    }

    /// The rules every map has, such as one idea per id.
    pub(super) fn ready_for_ideas(&self) {
        for rule in SEED_CYPHER.lines().filter(|l| is_rule(l)) {
            // Already there on a store that has started before.
            let _ = self.query(rule.trim().trim_end_matches(';'));
        }
    }

    /// Begin again as `kind`, erasing whatever the graph held.
    pub fn start_learner(&self, kind: &str) -> Result<()> {
        if kind != BLANK && kind != SAMPLE {
            return Err(anyhow!("Unknown start '{}'", kind));
        }
        self.query("MATCH (n) DETACH DELETE n")?;
        self.ready_for_ideas();
        if kind == SAMPLE {
            let data: Vec<&str> = SEED_CYPHER.lines().filter(|l| !is_rule(l)).collect();
            self.execute_cypher_script(&data.join("\n"))?;
            self.add_missing_subjects()?;
            self.apply_sample_embeddings();
        }
        let mut p = BTreeMap::new();
        p.insert("k".to_string(), v_str(kind));
        self.query_params("CREATE (:Learner {start: $k})", p)?;
        self.fade();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(s: &GraphStore) -> usize {
        s.get_full_graph(None).unwrap().concepts.len()
    }

    #[test]
    fn a_blank_start_stays_blank_after_reopening() {
        let dir = std::env::temp_dir().join(format!("lumen-start-{}", uuid::Uuid::new_v4()));
        let file = dir.join("learner.rl");
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert_eq!(s.start_state().unwrap(), PENDING);
            assert_eq!(count(&s), 0);
            s.start_learner(BLANK).unwrap();
        }
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert_eq!(s.start_state().unwrap(), BLANK);
            assert_eq!(count(&s), 0, "no subject pack may arrive uninvited");
            s.start_learner(SAMPLE).unwrap();
            assert_eq!(count(&s), 100);
            s.start_learner(BLANK).unwrap();
            assert_eq!(count(&s), 0);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_sample_can_be_searched_by_meaning_however_it_was_loaded() {
        let dir = std::env::temp_dir().join(format!("lumen-start-{}", uuid::Uuid::new_v4()));
        let file = dir.join("learner.rl");
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            s.start_learner(SAMPLE).unwrap();
            assert!(!s.similar_ideas("chain-rule", 5, true).unwrap().is_empty());
        }
        {
            // A sample store saved before this had no vectors: opening it adds them.
            let s = GraphStore::open_for_app(&file).unwrap();
            s.query("MATCH (c:Concept) REMOVE c.embedding").unwrap();
        }
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert!(!s.similar_ideas("chain-rule", 5, true).unwrap().is_empty());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_map_that_was_found_grows_dark_and_keeps_its_light() {
        let dir = std::env::temp_dir().join(format!("lumen-start-{}", uuid::Uuid::new_v4()));
        let file = dir.join("learner.rl");
        {
            // As an earlier version left it: placed, without the newer AI ideas.
            let s = GraphStore::open_for_app(&file).unwrap();
            s.start_dark().unwrap();
            s.query("MATCH (c:Concept) WHERE c.id IN ['language-model', 'tokens', 'hallucination'] DETACH DELETE c").unwrap();
            s.update_mastery("slope", 0.6, "got it right").unwrap();
            assert_eq!(count(&s), 97);
        }
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert_eq!(count(&s), 100);
            let m = |id: &str| s.get_concept_detail(id).unwrap().concept;
            assert!(m("language-model").mastery < 0.06 && !m("language-model").due_for_review);
            assert!(m("slope").mastery > 0.6);
            assert_eq!(s.start_state().unwrap(), BLANK);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_store_from_before_the_choice_counts_as_started() {
        let s = GraphStore::open_memory().unwrap();
        s.execute_cypher_script(SEED_CYPHER).unwrap();
        assert_eq!(s.start_state().unwrap(), SAMPLE);
    }

    #[test]
    fn adding_an_idea_again_leaves_what_was_learned() {
        let s = GraphStore::open_memory().unwrap();
        s.start_learner(BLANK).unwrap();
        s.add_concept("limits", "Limits", "maths", "Approach", 0.05, 0.5).unwrap();
        s.update_mastery("limits", 0.5, "explained it").unwrap();
        let again = s.add_concept("limits", "Limits", "maths", "Other words", 0.05, 0.5).unwrap();
        assert!(again.mastery > 0.5, "{}", again.mastery);
        let same_name = s.add_concept("limit-2", "limits", "maths", "x", 0.05, 0.5).unwrap();
        assert_eq!(same_name.id, "limits");
        assert_eq!(count(&s), 1);
        assert!(again.learner_added);
    }
}
