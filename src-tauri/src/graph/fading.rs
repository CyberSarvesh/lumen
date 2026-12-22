//! Forgetting. An idea dims a little each day it isn't used, and each time it is
//! recalled it dims more slowly from then on.
//!
//! A concept keeps three facts beside its `mastery`:
//! - `learned`: mastery right after the last answer;
//! - `stability`: how many days until recall falls to 90%;
//! - `fades_from`: the day it was last answered (or first seen by this code).
//!
//! `mastery` itself is what is left today. It is worked out from those three each
//! time, never from its own last value, so running this twice changes nothing,
//! and every query that asks about mastery sees the faded value.

use crate::graph::{v_str, val_f64, val_str, GraphStore};
use anyhow::{anyhow, Result};
use chrono::{Duration, NaiveDate, Utc};
use relate::{QueryResult, Value};
use std::collections::BTreeMap;

const MIN_STABILITY: f64 = 2.0;
const MAX_STABILITY: f64 = 365.0;
const DAY: &str = "%Y-%m-%d";

/// The share still recalled after `days`: 90% at `stability`, then a long tail.
pub fn recall(days: f64, stability: f64) -> f64 {
    1.0 / (1.0 + days.max(0.0) / (9.0 * stability.max(MIN_STABILITY)))
}

/// How long an idea holds before it has been recalled over time.
pub fn first_stability(mastery: f64) -> f64 {
    if mastery >= 0.8 {
        14.0
    } else if mastery >= 0.6 {
        7.0
    } else {
        MIN_STABILITY
    }
}

pub fn today() -> NaiveDate {
    Utc::now().date_naive()
}

/// What an idea's memory looks like on a given day.
#[derive(Debug, Clone, PartialEq)]
pub struct Memory {
    pub learned: f64,
    pub stability: f64,
    pub from: NaiveDate,
}

impl Memory {
    /// Read from `mastery, learned, stability, fades_from`. An idea without the
    /// last three starts fading on `day`, from the mastery it has: nobody's map
    /// drops for the time before Lumen kept track.
    fn read(row: &[Value], day: NaiveDate) -> (Self, bool) {
        let known = NaiveDate::parse_from_str(&val_str(&row[3]), DAY).ok();
        match known {
            Some(from) if !matches!(row[1], Value::Null) => {
                (Self { learned: val_f64(&row[1]), stability: val_f64(&row[2]), from }, true)
            }
            _ => {
                let m = val_f64(&row[0]);
                (Self { learned: m, stability: first_stability(m), from: day }, false)
            }
        }
    }

    fn days(&self, day: NaiveDate) -> f64 {
        (day - self.from).num_days().max(0) as f64
    }

    pub fn left(&self, day: NaiveDate) -> f64 {
        self.learned * recall(self.days(day), self.stability)
    }

    /// The memory after an answer worth `delta`.
    ///
    /// A right answer (`delta > 0`) shows the idea was still there, so it comes
    /// back to where it was and gains on top. Waiting longer before recalling it
    /// makes it hold longer; answering again the same day does not. A wrong or
    /// shaky answer starts from what is left, and the idea fades sooner.
    pub fn after(&self, delta: f64, day: NaiveDate) -> Self {
        if delta == 0.0 {
            return self.clone();
        }
        let (learned, stability) = if delta > 0.0 {
            let learned = (self.learned + delta).clamp(0.0, 1.0);
            let gain = (12.0 * (1.0 - recall(self.days(day), self.stability))).min(2.5);
            (learned, (self.stability * (1.0 + gain)).max(first_stability(learned)))
        } else {
            let loss = 0.6 * (-delta / 0.08).min(1.0);
            ((self.left(day) + delta).clamp(0.0, 1.0), self.stability * (1.0 - loss))
        };
        Self { learned, stability: stability.clamp(MIN_STABILITY, MAX_STABILITY), from: day }
    }

    /// The day recall reaches 90%.
    pub fn next_review(&self) -> String {
        (self.from + Duration::days(self.stability.round() as i64)).format(DAY).to_string()
    }

    /// Add this memory to a query's parameters, for `SET_MEMORY`.
    pub fn params(&self, p: &mut BTreeMap<String, Value>, day: NaiveDate) {
        p.insert("mastery".into(), Value::Float(self.left(day)));
        p.insert("learned".into(), Value::Float(self.learned));
        p.insert("stability".into(), Value::Float(self.stability));
        p.insert("fades_from".into(), v_str(&self.from.format(DAY).to_string()));
    }
}

pub const SET_MEMORY: &str =
    "c.mastery = $mastery, c.learned = $learned, c.stability = $stability, c.fades_from = $fades_from";

pub fn read_memory(conn: &mut relate::Connection, concept_id: &str, day: NaiveDate) -> Result<Memory> {
    let mut p = BTreeMap::new();
    p.insert("id".to_string(), v_str(concept_id));
    let res = conn
        .query_with_params(
            "MATCH (c:Concept {id: $id}) RETURN c.mastery, c.learned, c.stability, c.fades_from",
            p,
        )
        .map_err(|e| anyhow!("{}", e))?;
    let row = res.rows.first().ok_or_else(|| anyhow!("Concept '{}' not found", concept_id))?;
    Ok(Memory::read(row, day).0)
}

const ALL_MEMORIES: &str =
    "MATCH (c:Concept) RETURN c.mastery, c.learned, c.stability, c.fades_from, c.id";

/// Ideas whose stored mastery is out of date on `day`, or that have no memory yet.
fn faded(res: &QueryResult, day: NaiveDate) -> Vec<(String, Memory, bool)> {
    res.rows
        .iter()
        .filter_map(|row| {
            let (memory, known) = Memory::read(row, day);
            let moved = (memory.left(day) - val_f64(&row[0])).abs() > 1e-6;
            (!known || moved).then(|| (val_str(&row[4]), memory, known))
        })
        .collect()
}

impl GraphStore {
    /// Bring every idea's mastery up to `day`. Returns how many changed.
    pub fn fade_to(&self, day: NaiveDate) -> Result<usize> {
        // Most calls find nothing to do, and need no write transaction.
        if faded(&self.query(ALL_MEMORIES)?, day).is_empty() {
            return Ok(0);
        }
        // Read again inside the transaction, so an answer saved in between is kept.
        self.with_transaction(|conn| {
            let res = conn.query(ALL_MEMORIES).map_err(|e| anyhow!("{}", e))?;
            let stale = faded(&res, day);
            for (id, memory, known) in &stale {
                let mut p = BTreeMap::new();
                p.insert("id".to_string(), v_str(id));
                // An idea already being tracked keeps its memory: only an answer changes that.
                let set = if *known {
                    p.insert("mastery".to_string(), Value::Float(memory.left(day)));
                    "c.mastery = $mastery"
                } else {
                    memory.params(&mut p, day);
                    SET_MEMORY
                };
                conn.query_with_params(&format!("MATCH (c:Concept {{id: $id}}) SET {set}"), p)
                    .map_err(|e| anyhow!("{}", e))?;
            }
            Ok(stale.len())
        })
    }

    /// Bring the map up to today. If that fails, it opens as it was left.
    pub fn fade(&self) {
        if let Err(e) = self.fade_to(today()) {
            eprintln!("[lumen] could not work out what has faded: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(n: i64) -> NaiveDate {
        today() + Duration::days(n)
    }

    fn sample() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.execute_cypher_script(crate::graph::SEED_CYPHER).unwrap();
        s
    }

    fn mastery(s: &GraphStore, id: &str) -> f64 {
        s.get_concept_detail(id).unwrap().concept.mastery
    }

    /// Pretend the last answer on an idea was `days` ago.
    fn last_answered(s: &GraphStore, id: &str, days: i64) {
        s.query(&format!(
            "MATCH (c:Concept {{id: '{id}'}}) SET c.fades_from = '{}'",
            day(-days).format(DAY)
        ))
        .unwrap();
        s.fade();
    }

    #[test]
    fn recall_is_ninety_percent_at_its_stability_and_never_reaches_zero() {
        assert_eq!(recall(0.0, 7.0), 1.0);
        assert!((recall(7.0, 7.0) - 0.9).abs() < 1e-9);
        assert!(recall(3650.0, 7.0) > 0.0);
        assert_eq!(recall(-3.0, 7.0), 1.0, "a clock set back never brightens an idea");
    }

    #[test]
    fn nothing_drops_the_first_time_but_everything_fades_from_then() {
        let s = sample();
        let before = mastery(&s, "slope");
        assert!(s.fade_to(day(0)).unwrap() > 0);
        assert_eq!(mastery(&s, "slope"), before);
        assert_eq!(s.fade_to(day(0)).unwrap(), 0, "running it again writes nothing");

        s.fade_to(day(30)).unwrap();
        let month = mastery(&s, "slope");
        assert!(month < before - 0.05);
        s.fade_to(day(30)).unwrap();
        assert_eq!(mastery(&s, "slope"), month);
        s.fade_to(day(60)).unwrap();
        assert!(mastery(&s, "slope") < month);
        // Fading is not something the learner did.
        assert!(s.get_concept_detail("slope").unwrap().history.is_empty());
    }

    #[test]
    fn recalling_a_faded_idea_brings_it_back_and_it_then_fades_slower() {
        let s = sample();
        s.fade();
        let before = mastery(&s, "slope");
        last_answered(&s, "slope", 20);
        let faded = mastery(&s, "slope");
        assert!(faded < before);

        let c = s.update_mastery("slope", 0.05, "right").unwrap();
        assert!((c.mastery - (before + 0.05)).abs() < 1e-6);
        assert!(c.stability > 14.0);
        assert!(!c.due_for_review);
        // The record shows the whole step, from what was left.
        let step = s.get_concept_detail("slope").unwrap().history.pop().unwrap();
        assert!((step.mastery - step.delta - faded).abs() < 1e-6);
    }

    #[test]
    fn answering_twice_in_a_day_does_not_make_it_last_longer() {
        let s = sample();
        s.fade();
        let first = s.update_mastery("slope", 0.01, "right").unwrap().stability;
        assert_eq!(s.update_mastery("slope", 0.01, "right").unwrap().stability, first);
    }

    #[test]
    fn a_wrong_answer_starts_from_what_is_left_and_fades_sooner() {
        let s = sample();
        s.fade();
        last_answered(&s, "slope", 20);
        let faded = s.get_concept_detail("slope").unwrap().concept;
        let c = s.update_mastery("slope", -0.08, "wrong").unwrap();
        assert!((c.mastery - (faded.mastery - 0.08)).abs() < 1e-6);
        assert!(c.stability < faded.stability);
    }

    #[test]
    fn an_answer_that_says_nothing_leaves_the_fading_alone() {
        let s = sample();
        s.fade();
        last_answered(&s, "slope", 20);
        let faded = s.get_concept_detail("slope").unwrap().concept;
        let c = s.update_mastery("slope", 0.0, "ungraded").unwrap();
        assert!((c.mastery - faded.mastery).abs() < 1e-6);
        assert_eq!(c.learned, faded.learned);
    }

    #[test]
    fn an_answer_saved_while_the_map_fades_is_kept() {
        let s = std::sync::Arc::new(sample());
        s.fade();
        let answers = {
            let s = s.clone();
            std::thread::spawn(move || {
                for _ in 0..40 {
                    // Nonstop fading can use up the retries: that answer was refused, not lost.
                    while s.update_mastery("slope", 0.002, "right").is_err() {}
                }
            })
        };
        for n in 1..=40 {
            let _ = s.fade_to(day(n));
        }
        answers.join().unwrap();
        s.fade();
        // 40 answers of 0.002 on top of where it began.
        assert!((mastery(&s, "slope") - 0.90).abs() < 1e-6, "{}", mastery(&s, "slope"));
    }
}
