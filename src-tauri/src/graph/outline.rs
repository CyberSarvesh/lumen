//! Ideas proposed from a document: made safe to show, then added to the map
//! once the learner has kept the ones they want.

use crate::graph::import::{free_id, NewIdea, Tie};
use crate::graph::packs::SUBJECTS;
use crate::graph::types::ConceptNode;
use crate::graph::GraphStore;
use anyhow::{ensure, Result};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// More than this at once is a list, not a map.
pub const MOST_IDEAS: usize = 30;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Idea {
    pub name: String,
    /// Empty when none of Lumen's subjects fits: the learner chooses.
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub about: String,
    /// Names of the ideas to understand first, here or on the map.
    #[serde(default)]
    pub rests_on: Vec<String>,
    /// Its id, when it is on the map already.
    #[serde(default)]
    pub on_map: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Proposal {
    pub ideas: Vec<Idea>,
    /// The model stopped partway, so there may be more to it.
    pub cut: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Added {
    pub ideas: Vec<String>,
    pub links: usize,
}

fn tidy(s: &str, most: usize) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(most).collect()
}

pub(super) fn key(name: &str) -> String {
    name.trim().to_lowercase()
}

/// Whether `to` can be reached from `from` along `after` (idea -> what it rests on).
pub(super) fn reaches(after: &HashMap<String, Vec<String>>, from: &str, to: &str) -> bool {
    let mut seen = HashSet::new();
    let mut queue = vec![from.to_string()];
    while let Some(at) = queue.pop() {
        if at == to {
            return true;
        }
        if seen.insert(at.clone()) {
            queue.extend(after.get(&at).into_iter().flatten().cloned());
        }
    }
    false
}

/// Keep what makes sense: named ideas, once each, resting only on ideas that
/// exist, never in a circle. Ideas already on the map are matched to it, and
/// gain nothing: only a new idea rests on anything new.
pub fn clean(ideas: Vec<Idea>, known: &[ConceptNode]) -> Vec<Idea> {
    let map: HashMap<String, &ConceptNode> = known.iter().map(|c| (key(&c.name), c)).collect();
    let mut seen = HashSet::new();
    let mut kept: Vec<Idea> = ideas
        .into_iter()
        .map(|i| Idea { name: tidy(&i.name, 80), about: tidy(&i.about, 300), ..i })
        .filter(|i| i.name.chars().filter(|c| c.is_alphanumeric()).count() >= 2 && seen.insert(key(&i.name)))
        .take(MOST_IDEAS)
        .collect();
    let mut names: HashMap<String, String> = map.iter().map(|(k, c)| (k.clone(), c.name.clone())).collect();
    for i in &mut kept {
        i.on_map = None;
        if let Some(c) = map.get(&key(&i.name)) {
            i.on_map = Some(c.id.clone());
            i.name = c.name.clone();
            i.subject = c.subject.clone();
        }
        if !SUBJECTS.contains(&i.subject.as_str()) {
            i.subject = String::new();
        }
        names.entry(key(&i.name)).or_insert_with(|| i.name.clone());
    }
    let mut after: HashMap<String, Vec<String>> = HashMap::new();
    for i in &mut kept {
        let me = key(&i.name);
        for wanted in std::mem::take(&mut i.rests_on) {
            let k = key(&tidy(&wanted, 80));
            let Some(name) = names.get(&k).filter(|_| i.on_map.is_none()) else { continue };
            if !i.rests_on.contains(name) && !reaches(&after, &k, &me) {
                i.rests_on.push(name.clone());
                after.entry(me.clone()).or_default().push(k);
            }
        }
    }
    kept
}

impl GraphStore {
    /// Add the ideas the learner kept, all or none. They start dark: being on a
    /// syllabus isn't being understood.
    pub fn add_outline(&self, ideas: Vec<Idea>) -> Result<Added> {
        let known = self.get_full_graph(None)?.concepts;
        let mut ids: HashMap<String, String> = known.iter().map(|c| (key(&c.name), c.id.clone())).collect();
        let mut taken: HashSet<String> = known.iter().map(|c| c.id.clone()).collect();
        let fresh: Vec<Idea> = clean(ideas, &known).into_iter().filter(|i| i.on_map.is_none()).collect();
        ensure!(!fresh.is_empty(), "There is nothing new to add.");
        let mut new = Vec::new();
        for i in &fresh {
            ensure!(!i.subject.is_empty(), "Choose a subject for {}.", i.name);
            let id = free_id(&i.name, &taken);
            taken.insert(id.clone());
            ids.insert(key(&i.name), id.clone());
            let description = if i.about.is_empty() { format!("{}, from a document you added.", i.name) } else { i.about.clone() };
            new.push(NewIdea { id, name: i.name.clone(), subject: i.subject.clone(), description, importance: 0.5, pack: None });
        }
        let links: Vec<Tie> = fresh
            .iter()
            .flat_map(|i| i.rests_on.iter().map(|r| Tie { from: ids[&key(r)].clone(), kind: "PREREQUISITE_OF", to: ids[&key(&i.name)].clone() }))
            .collect();
        self.write_ideas(&new, "", &links)?;
        Ok(Added { ideas: new.into_iter().map(|i| i.id).collect(), links: links.len() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn idea(name: &str, rests_on: &[&str]) -> Idea {
        Idea { name: name.into(), subject: "maths".into(), about: "x".into(), rests_on: rests_on.iter().map(|s| s.to_string()).collect(), on_map: None }
    }

    fn store() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.add_concept("slope", "Slope", "maths", "Rise over run", 0.7, 0.8).unwrap();
        s
    }

    #[test]
    fn a_proposal_is_made_safe_to_show() {
        let known = store().get_full_graph(None).unwrap().concepts;
        let mut odd = idea("  Chain\n Rule ", &["derivative", "DERIVATIVE", "Chain Rule", "Nowhere"]);
        odd.subject = "cooking".into();
        let got = clean(vec![idea("slope", &["Derivative"]), idea("Derivative", &["slope", "chain rule"]), odd, idea("derivative", &[]), idea("?", &[])], &known);
        assert_eq!(got.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["Slope", "Derivative", "Chain Rule"]);
        // On the map: matched, and its own links are left alone.
        assert_eq!((got[0].on_map.as_deref(), got[0].rests_on.len()), (Some("slope"), 0));
        // Derivative and Chain Rule each claimed the other: the first stands.
        assert_eq!(got[1].rests_on, ["Slope", "Chain Rule"]);
        assert!(got[2].rests_on.is_empty() && got[2].subject.is_empty());
        let many = (0..99).map(|i| idea(&format!("Idea {i}"), &[])).collect();
        assert_eq!(clean(many, &[]).len(), MOST_IDEAS);
    }

    #[test]
    fn what_is_kept_is_added_dark_and_linked() {
        let s = store();
        // "Limit" was unticked, so the link to it goes too.
        let added = s.add_outline(vec![idea("Derivative", &["Slope", "Limit"]), idea("Chain Rule", &["Derivative"])]).unwrap();
        assert_eq!(added, Added { ideas: vec!["derivative".into(), "chain-rule".into()], links: 2 });
        let path = s.learning_path("chain-rule").unwrap();
        assert!(path.steps.iter().any(|p| p.id == "derivative" && p.mastery < 0.1));
        let map = s.get_full_graph(None).unwrap();
        let derivative = map.concepts.iter().find(|c| c.id == "derivative").unwrap();
        assert!(derivative.learner_added);
        assert_eq!(derivative.next_review, "", "never studied, so never due");
        assert_eq!(map.concepts.iter().find(|c| c.id == "slope").unwrap().mastery, 0.7);
        assert!(s.add_outline(vec![idea("Derivative", &[])]).is_err(), "already there");

        let mut none = idea("Limit", &[]);
        none.subject.clear();
        assert!(s.add_outline(vec![idea("Integral", &[]), none]).unwrap_err().to_string().contains("Limit"));
        assert_eq!(s.get_full_graph(None).unwrap().concepts.len(), 3, "all or none");
    }
}
