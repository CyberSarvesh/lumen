//! A mix-up is Lumen's guess about what someone believes. They can ask what it
//! came from, and say it isn't so.

use crate::graph::{v_str, val_str, GraphStore};
use anyhow::{anyhow, Result};
use serde::Serialize;
use std::collections::BTreeMap;

/// The most of someone's own words kept beside a mix-up.
const MOST_WORDS: usize = 300;

/// What a mix-up was recorded from.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Reason {
    /// The question that was asked. Empty when they simply said it.
    pub asked: String,
    /// Their own words. Empty for one recorded before Lumen kept them.
    pub said: String,
    pub at: String,
    /// The other AI app it was said in, if it was one.
    pub via: String,
}

fn same(a: &str, b: &str) -> bool {
    let plain = |s: &str| s.chars().filter(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
    plain(a) == plain(b)
}

/// The learner's words out of what the window sends the tutor: an answer to a
/// card comes wrapped in what the Assessor made of it.
fn their_words(message: &str) -> String {
    // A question asked in a ready-made lesson comes with what the lesson had said (src/lib/written).
    let m = message.rsplit_once("[Ready-made lesson] My question:").map_or(message, |(_, q)| q).trim();
    let words = match m.strip_prefix("My answer to the check on") {
        None => m.to_string(),
        Some(rest) => {
            let answer = rest.split_once(": \"").and_then(|(_, r)| r.split_once("\" (")).map(|(a, _)| a).unwrap_or("");
            let because = m.split_once("My reasoning: \"").map(|(_, r)| r.trim_end_matches('"')).unwrap_or("");
            [answer, because].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join(". ")
        }
    };
    match words.char_indices().nth(MOST_WORDS) {
        Some((i, _)) => format!("{}…", words[..i].trim_end()),
        None => words,
    }
}

impl GraphStore {
    /// How many mix-ups there have ever been: compare with `keep_their_words`.
    pub fn mix_up_ids(&self) -> Result<Vec<String>> {
        Ok(self.query("MATCH (m:Misconception) RETURN m.id")?.rows.iter().map(|r| val_str(&r[0])).collect())
    }

    /// Beside each mix-up that wasn't there `before` this message, keep what the
    /// learner had just said. From the message itself, not the model's account of it.
    pub fn keep_their_words(&self, before: &[String], message: &str) -> Result<()> {
        let words = their_words(message);
        for id in self.mix_up_ids()?.into_iter().filter(|id| !before.contains(id)) {
            let p = BTreeMap::from([("id".to_string(), v_str(&id)), ("said".to_string(), v_str(&words))]);
            self.query_params("MATCH (m:Misconception {id: $id}) SET m.said = $said", p)?;
        }
        Ok(())
    }

    pub fn mix_up_reason(&self, id: &str) -> Result<Reason> {
        let p = BTreeMap::from([("id".to_string(), v_str(id))]);
        let found = self.query_params(
            "MATCH (m:Misconception {id: $id})
             OPTIONAL MATCH (k:Check)-[:REVEALED]->(m)
             RETURN coalesce(k.prompt, ''), coalesce(k.answer_given, m.said, ''), coalesce(k.at, m.first_seen, ''), coalesce(k.via, '')
             LIMIT 1",
            p,
        )?;
        let row = found.rows.first().ok_or_else(|| anyhow!("That mix-up isn't on your map any more"))?;
        Ok(Reason { asked: val_str(&row[0]), said: val_str(&row[1]), at: val_str(&row[2]), via: val_str(&row[3]) })
    }

    /// The learner says they don't think this. It leaves the map, and is
    /// remembered so the tutor doesn't put it back on the same grounds.
    /// `false` puts it back.
    pub fn dispute_mix_up(&self, id: &str, disputed: bool) -> Result<()> {
        let p = BTreeMap::from([("id".to_string(), v_str(id))]);
        let set = if disputed { "true" } else { "false" };
        let done = self.query_params(&format!("MATCH (m:Misconception {{id: $id}}) SET m.resolved = {set}, m.disputed = {set} RETURN m.id"), p)?;
        if done.rows.is_empty() {
            return Err(anyhow!("That mix-up isn't on your map any more"));
        }
        Ok(())
    }

    /// Mix-ups the learner has said aren't theirs, as (idea, statement).
    pub fn disputed_mix_ups(&self) -> Result<Vec<(String, String)>> {
        let r = self.query("MATCH (c:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {disputed: true}) RETURN c.id, m.statement ORDER BY m.first_seen DESC")?;
        Ok(r.rows.iter().map(|r| (val_str(&r[0]), val_str(&r[1]))).collect())
    }

    pub fn is_disputed(&self, concept: &str, statement: &str) -> bool {
        self.disputed_mix_ups().unwrap_or_default().iter().any(|(c, s)| c == concept && same(s, statement))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::graph::start::SAMPLE;

    #[test]
    fn a_mix_up_can_be_asked_about_taken_off_and_put_back() {
        let s = GraphStore::open_memory().unwrap();
        s.start_learner(SAMPLE).unwrap();
        let open = |s: &GraphStore| s.get_startup_recall().unwrap().unresolved_misconceptions.len();
        assert_eq!(open(&s), 2);

        // From a question: what was asked, and what they answered.
        let why = s.mix_up_reason("misc-deriv-value").unwrap();
        assert!(why.asked.contains("derivative") && why.said.contains('4'), "{why:?}");

        let mastery = |s: &GraphStore| s.get_concept_detail("derivative").unwrap().concept.mastery;
        let before = mastery(&s);
        s.dispute_mix_up("misc-deriv-value", true).unwrap();
        assert_eq!(open(&s), 1);
        assert_eq!(s.get_concept_detail("derivative").unwrap().concept.unresolved_misconception_count, 0);
        assert_eq!(mastery(&s), before, "saying so is not an answer");
        let (_, statement) = s.disputed_mix_ups().unwrap().remove(0);
        assert!(s.is_disputed("derivative", &statement.to_uppercase()) && !s.is_disputed("slope", &statement));

        s.dispute_mix_up("misc-deriv-value", false).unwrap();
        assert_eq!((open(&s), s.disputed_mix_ups().unwrap().len()), (2, 0));
        assert!(s.dispute_mix_up("nope", true).is_err() && s.mix_up_reason("nope").is_err());
    }

    #[test]
    fn what_was_said_is_kept_beside_only_the_new_ones() {
        let s = GraphStore::open_memory().unwrap();
        s.add_concept("force", "Force", "physics", "", 0.3, 0.5).unwrap();
        let old = s.record_misconception("force", "An old one").unwrap();
        let before = s.mix_up_ids().unwrap();
        s.keep_their_words(&before, "nothing new").unwrap();
        assert_eq!(s.mix_up_reason(&old.id).unwrap().said, "");

        let new = s.record_misconception("force", "Moving needs a force").unwrap();
        s.keep_their_words(&before, "  it would stop without a push ").unwrap();
        let why = s.mix_up_reason(&new.id).unwrap();
        assert_eq!((why.asked.as_str(), why.said.as_str()), ("", "it would stop without a push"));
        assert_eq!(s.mix_up_reason(&old.id).unwrap().said, "");
    }

    #[test]
    fn an_answer_to_a_card_is_unwrapped() {
        let card = r#"My answer to the check on `force`: "It would stop" (Assessor marked incorrect and already updated mastery to 30%, with no mix-up recorded). I was 70% sure. My reasoning: "nothing is pushing it""#;
        assert_eq!(their_words(card), "It would stop. nothing is pushing it");
        assert_eq!(their_words("[Ready-made lesson] I am taking \"Slope\".\nJust shown: x\n[Ready-made lesson] My question:\nis it the height?"), "is it the height?");
        assert_eq!(their_words(&"é".repeat(400)).chars().count(), MOST_WORDS + 1);
    }
}
