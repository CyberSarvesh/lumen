//! Study files: how well someone knows the ideas they chose, to compare with a friend.
//!
//! Plain JSON (`<name>.study.json`), passed from person to person like a map
//! pack, but the opposite of one: a pack never holds scores, and this is mostly
//! scores. So it is a format of its own, made on a screen of its own. It leaves
//! out descriptions (they can hold a line of a note), answers, misconceptions,
//! notes and dates of study. Reading one changes nothing on the map, nothing of
//! it is kept, and none of it is given to the tutor.

use crate::graph::map_pack::{check, tidy, PackIdea, MOST_BYTES, MOST_IDEAS, NAME};
use crate::graph::outline::key;
use crate::graph::packs::SUBJECTS;
use crate::graph::types::ConceptNode;
use crate::graph::GraphStore;
use anyhow::{anyhow, bail, ensure, Result};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// The format this version of Lumen reads and writes.
const FORMAT: u64 = 1;
/// The most characters in a person's name.
const WHO: usize = 40;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StudyIdea {
    pub name: String,
    pub subject: String,
    /// How brightly it is lit on that person's map, 0 to 1.
    pub lit: f64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rests_on: Vec<String>,
    /// Its id, when it is on this map too. Worked out here, never read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_map: Option<String>,
}

/// A study file made safe to show.
#[derive(Debug, Clone, Serialize)]
pub struct Study {
    pub name: String,
    /// The day it was made, as YYYY-MM-DD, or empty.
    pub made: String,
    pub ideas: Vec<StudyIdea>,
    /// What was wrong in the file and left out, in plain words.
    pub problems: Vec<String>,
}

#[derive(Serialize)]
struct StudyFile<'a> {
    lumen_study: u64,
    name: &'a str,
    made: String,
    ideas: &'a [StudyIdea],
}

/// Two decimals, always down: 0.648 must not light an idea that is dark on its owner's map.
fn down(mastery: f64) -> f64 {
    ((mastery.clamp(0.0, 1.0) * 100.0 + 1e-6).floor()) / 100.0
}

/// Read a friend's study file and match it to this map by name. Changes nothing.
pub fn read(text: &str, known: &[ConceptNode]) -> Result<Study> {
    ensure!(text.len() <= MOST_BYTES, "This file is too big to be a study file.");
    let file: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
        .map_err(|e| anyhow!("This isn't a study file Lumen can read. The problem is on line {}: {e}", e.line()))?;
    ensure!(file.get("lumen_pack").is_none(), "This is a map pack, not a study file. Open it with Add a map pack.");
    match file.get("lumen_study").and_then(|v| v.as_u64()) {
        Some(FORMAT) => {}
        Some(v) if v > FORMAT => bail!("This study file was made by a newer version of Lumen. Update Lumen to open it."),
        _ => bail!("This isn't a study file. Ask your friend to make one in Lumen, under Study together."),
    }
    let word = |k: &str, most| tidy(file.get(k).and_then(|v| v.as_str()).unwrap_or(""), most);
    let name = word("name", WHO);
    ensure!(!name.is_empty(), "This study file doesn't say whose it is.");
    let made = chrono::NaiveDate::parse_from_str(&word("made", 10), "%Y-%m-%d").map(|d| d.to_string()).unwrap_or_default();
    let listed = file.get("ideas").and_then(|v| v.as_array()).ok_or_else(|| anyhow!("This study file has no list of ideas."))?;
    ensure!(listed.len() <= MOST_IDEAS, "This study file has {} ideas. The most Lumen takes is {MOST_IDEAS}.", listed.len());

    let mut problems = Vec::new();
    let mut lit: HashMap<String, f64> = HashMap::new();
    let mut ideas = Vec::new();
    for (n, v) in listed.iter().enumerate() {
        let of = v.get("name").and_then(|v| v.as_str()).map(|s| tidy(s, NAME)).unwrap_or_default();
        let shown = if of.is_empty() { format!("Idea {}", n + 1) } else { of.clone() };
        // Not known is not the same as dark, so a missing value is never read as 0.
        let Some(value) = v.get("lit").and_then(|v| v.as_f64()).filter(|v| (0.0..=1.0).contains(v)) else {
            problems.push(format!("{shown} doesn't say how well it is known, so it was left out."));
            continue;
        };
        let subject = v.get("subject").and_then(|v| v.as_str()).unwrap_or("").to_string();
        if !SUBJECTS.contains(&subject.as_str()) {
            problems.push(format!("{shown} has no subject that Lumen knows, so it was left out."));
            continue;
        }
        let rests_on = v.get("rests_on").and_then(|v| v.as_array()).into_iter().flatten().filter_map(|r| r.as_str().map(String::from)).collect();
        lit.entry(key(&of)).or_insert(value);
        ideas.push(PackIdea { name: of, subject, rests_on, ..Default::default() });
    }
    let (kept, more) = check(ideas, &[]);
    problems.extend(more);
    ensure!(!kept.is_empty(), "This study file has no ideas in it.");
    let map: HashMap<String, &ConceptNode> = known.iter().map(|c| (key(&tidy(&c.name, NAME)), c)).collect();
    let ideas = kept
        .into_iter()
        .map(|i| StudyIdea { lit: lit[&key(&i.name)], on_map: map.get(&key(&i.name)).map(|c| c.id.clone()), name: i.name, subject: i.subject, rests_on: i.rests_on })
        .collect();
    Ok(Study { name, made, ideas, problems })
}

impl GraphStore {
    /// Write the chosen ideas as a study file. Only what is named here leaves
    /// the map. Also returns what had to be left out.
    pub fn write_study(&self, name: &str, chosen: &[String]) -> Result<(String, Vec<String>)> {
        let name = tidy(name, WHO);
        ensure!(!name.is_empty(), "Say whose file it is.");
        ensure!(!chosen.is_empty(), "Choose at least one idea.");
        ensure!(chosen.len() <= MOST_IDEAS, "A study file can hold {MOST_IDEAS} ideas at most.");
        let graph = self.get_full_graph(None)?;
        let picked: HashSet<&str> = chosen.iter().map(String::as_str).collect();
        let names: HashMap<&str, &str> = graph.concepts.iter().map(|c| (c.id.as_str(), c.name.as_str())).collect();
        if let Some(gone) = chosen.iter().find(|id| !names.contains_key(id.as_str())) {
            bail!("{gone} is no longer on your map.");
        }
        let mut lit: HashMap<String, f64> = HashMap::new();
        let mut ideas = Vec::new();
        for c in graph.concepts.iter().filter(|c| picked.contains(c.id.as_str())) {
            let rests_on = graph
                .edges
                .iter()
                .filter(|e| e.edge_type == "PREREQUISITE_OF" && e.target == c.id && picked.contains(e.source.as_str()))
                .map(|e| names[e.source.as_str()].to_string())
                .collect();
            lit.entry(key(&tidy(&c.name, NAME))).or_insert(down(c.mastery));
            ideas.push(PackIdea { name: c.name.clone(), subject: c.subject.clone(), rests_on, ..Default::default() });
        }
        let (kept, problems) = check(ideas, &[]);
        let ideas: Vec<StudyIdea> = kept
            .into_iter()
            .map(|i| StudyIdea { lit: lit[&key(&i.name)], on_map: None, name: i.name, subject: i.subject, rests_on: i.rests_on })
            .collect();
        let made = chrono::Local::now().format("%Y-%m-%d").to_string();
        let file = StudyFile { lumen_study: FORMAT, name: &name, made, ideas: &ideas };
        Ok((serde_json::to_string_pretty(&file)? + "\n", problems))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.add_concept("slope", "Slope", "maths", "PRIVATE line of a note", 0.648, 0.8).unwrap();
        s.add_concept("limit", "Limit", "maths", "l", 0.29, 0.8).unwrap();
        s.add_concept("secret", "Unchosen Idea", "maths", "Hidden", 0.4, 0.5).unwrap();
        s.add_edge("slope", "PREREQUISITE_OF", "limit").unwrap();
        s.add_edge("secret", "PREREQUISITE_OF", "limit").unwrap();
        s
    }
    fn known(s: &GraphStore) -> Vec<ConceptNode> {
        s.get_full_graph(None).unwrap().concepts
    }
    fn file(ideas: &str) -> String {
        format!(r#"{{"lumen_study":1,"name":"Asha","made":"2026-12-26","ideas":{ideas}}}"#)
    }

    #[test]
    fn only_what_was_chosen_goes_out() {
        let s = store();
        s.record_misconception("slope", "PRIVATE mix-up").unwrap();
        s.log_check("slope", "PRIVATE question", "mcq", "PRIVATE answer", true, None).unwrap();
        s.save_session_summary("s1", "2026-12-25", "PRIVATE lesson", &["slope".into()]).unwrap();
        let (text, problems) = s.write_study("  Asha ", &["slope".into(), "limit".into()]).unwrap();
        assert_eq!(problems, Vec::<String>::new());
        for word in ["PRIVATE", "Unchosen", "about", "on_map", "review", "2026-12-25"] {
            assert!(!text.contains(word), "{word} is in {text}");
        }
        let v: serde_json::Value = serde_json::from_str(&text).unwrap();
        let mut top: Vec<_> = v.as_object().unwrap().keys().cloned().collect();
        top.sort();
        assert_eq!(top, ["ideas", "lumen_study", "made", "name"]);
    }

    #[test]
    fn a_file_comes_back_matched_and_changes_nothing() {
        let a = store();
        let (text, _) = a.write_study("Asha", &["slope".into(), "limit".into()]).unwrap();
        let b = GraphStore::open_memory().unwrap();
        b.add_concept("grad", "SLOPE", "maths", "mine", 0.9, 0.5).unwrap();
        let before = serde_json::to_string(&b.get_full_graph(None).unwrap()).unwrap();
        let got = read(&text, &known(&b)).unwrap();
        assert_eq!((got.name.as_str(), got.made.len(), got.problems.len()), ("Asha", 10, 0));
        let find = |n: &str| got.ideas.iter().find(|i| i.name == n).unwrap();
        assert_eq!((find("Slope").lit, find("Slope").on_map.as_deref()), (0.64, Some("grad")));
        assert_eq!((find("Limit").lit, find("Limit").on_map.as_deref()), (0.29, None));
        assert_eq!(find("Limit").rests_on, ["Slope"]);
        assert_eq!(serde_json::to_string(&b.get_full_graph(None).unwrap()).unwrap(), before);
    }

    #[test]
    fn a_missing_level_is_never_read_as_dark() {
        let got = read(
            &file(
                r#"[{"name":"Force","subject":"physics","lit":0.7,"on_map":"slope","rests_on":["Mass"]},
                    {"name":"force","subject":"physics","lit":0.1},{"name":"Mass","subject":"physics"},
                    {"name":"Heat","subject":"physics","lit":"high"},{"name":"Work","subject":"physics","lit":7},
                    {"name":"Soup","subject":"cooking","lit":0.5},{"subject":"maths","lit":0.5}]"#,
            ),
            &[],
        )
        .unwrap();
        assert_eq!(got.ideas, [StudyIdea { name: "Force".into(), subject: "physics".into(), lit: 0.7, rests_on: vec![], on_map: None }]);
        for said in ["twice", "Mass doesn't say", "Heat doesn't say", "Work doesn't say", "Soup has no subject", "proper name", "Mass, which isn't"] {
            assert!(got.problems.iter().any(|p| p.contains(said)), "{said}: {:?}", got.problems);
        }
        assert!(got.problems.iter().all(|p| !p.contains("pack")), "{:?}", got.problems);
    }

    #[test]
    fn the_wrong_file_says_where_it_belongs() {
        let err = |t: &str| read(t, &[]).unwrap_err().to_string();
        assert!(err(r#"{"lumen_pack":1,"title":"T","ideas":[]}"#).contains("Add a map pack"));
        assert!(err("{}").contains("isn't a study file"));
        assert!(err("not json").contains("line 1"));
        assert!(err(r#"{"lumen_study":2}"#).contains("newer version"));
        assert!(err(&file("[]")).contains("no ideas"));
        assert!(err(r#"{"lumen_study":1,"ideas":[]}"#).contains("whose"));
        assert!(crate::graph::map_pack::read(&file("[]"), &[]).unwrap_err().to_string().contains("Study together"));
    }
}
