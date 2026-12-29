//! "Find my starting sky": a new map holding every sample idea, dark, then lit
//! by what a few answers showed.

use super::start::{BLANK, SAMPLE};
use super::tools::tx_update_mastery;
use super::GraphStore;
use anyhow::{anyhow, Result};
use serde::Deserialize;

/// A few answers are a first guess, not proof, so nothing starts as mastered.
const BRIGHTEST: f64 = 0.75;
const DARK: f64 = 0.05;

#[derive(Debug, Clone, Deserialize)]
pub struct Placed {
    pub id: String,
    pub mastery: f64,
    /// What it was worked out from, in plain words.
    pub evidence: String,
}

impl GraphStore {
    /// Every sample idea and link, with nothing learned and nothing of the sample learner's.
    pub fn start_dark(&self) -> Result<()> {
        self.start_learner(SAMPLE)?;
        self.query("MATCH (n) WHERE NOT n:Concept DETACH DELETE n")?;
        self.query(&format!(
            "MATCH (c:Concept) SET c.mastery = {DARK}, c.confidence = 0.1, c.next_review = ''
             REMOVE c.learned, c.stability, c.fades_from, c.last_evidence"
        ))?;
        self.query(&format!("CREATE (:Learner {{start: '{BLANK}'}})"))?;
        self.fade();
        Ok(())
    }

    /// Light the ideas the answers spoke for, all or none.
    pub fn place(&self, levels: &[Placed]) -> Result<()> {
        self.with_transaction(|conn| {
            for l in levels {
                let to = l.mastery.clamp(0.0, BRIGHTEST);
                tx_update_mastery(conn, &l.id, to - DARK, &l.evidence, "placement").map_err(|e| anyhow!("{}: {e}", l.id))?;
            }
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_placed_map_holds_the_ideas_and_nothing_of_the_sample_learner() {
        let s = GraphStore::open_memory().unwrap();
        s.start_dark().unwrap();
        let g = s.get_full_graph(None).unwrap();
        assert_eq!(g.concepts.len(), 100);
        assert!(g.edges.len() > 100);
        assert!(g.misconceptions.is_empty() && g.sessions.is_empty());
        assert!(g.concepts.iter().all(|c| c.mastery <= 0.051 && !c.due_for_review && !c.learner_added));
        assert_eq!(s.start_state().unwrap(), BLANK);
        assert!(!s.holds_their_work().unwrap());
    }

    #[test]
    fn answers_light_ideas_but_never_all_the_way() {
        let s = GraphStore::open_memory().unwrap();
        s.start_dark().unwrap();
        let level = |id: &str, mastery| Placed { id: id.into(), mastery, evidence: "You got it right".into() };
        s.place(&[level("slope", 0.66), level("derivative", 1.0)]).unwrap();
        let m = |id: &str| s.get_concept_detail(id).unwrap().concept;
        assert!((m("slope").mastery - 0.66).abs() < 0.01);
        assert!((m("derivative").mastery - BRIGHTEST).abs() < 0.01);
        assert!(!m("slope").due_for_review);
        assert_eq!(s.mastery_history(Some("slope")).unwrap()[0].source, "placement");
        assert!(s.holds_their_work().unwrap());

        assert!(s.place(&[level("limit", 0.6), level("no-such-idea", 0.6)]).is_err());
        assert!(m("limit").mastery < 0.1, "all or none");
    }
}
