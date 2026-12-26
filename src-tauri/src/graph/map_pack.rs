//! Map packs: part of a map in a file, to give to someone else.
//!
//! A pack is plain JSON (`<name>.lumen.json`) that a person can read, write by
//! hand and review. It names ideas, says what each one is and how they link.
//! It never holds scores, answers or misconceptions. Ideas are known by name,
//! because ids mean nothing on another map.
//!
//! Not to be confused with `graph::packs`, the subjects built into the app.
//! The packs people have shared are in `map-packs/` at the top of the repository.

use crate::graph::import::{free_id, NewIdea, Tie};
use crate::graph::outline::{key, reaches, Added};
use crate::graph::packs::SUBJECTS;
use crate::graph::types::ConceptNode;
use crate::graph::{v_str, val_i64, val_str, GraphStore, TracedConn};
use anyhow::{anyhow, bail, ensure, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

/// The format this version of Lumen reads and writes.
const FORMAT: u64 = 1;
pub(super) const MOST_IDEAS: usize = 300;
pub(super) const MOST_BYTES: usize = 1024 * 1024;
pub(super) const NAME: usize = 80;
const ABOUT: usize = 300;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct PackIdea {
    #[serde(default)]
    pub name: String,
    /// Empty when it isn't one of Lumen's subjects: the learner chooses.
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub about: String,
    /// What to understand first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rests_on: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub part_of: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub applies_to: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub related_to: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub contrasts_with: Vec<String>,
    /// Its id, when it is on the map already. Worked out here, never read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_map: Option<String>,
}

const IDEA_WORDS: &[&str] = &["name", "subject", "about", "rests_on", "part_of", "applies_to", "related_to", "contrasts_with"];
const PACK_WORDS: &[&str] = &["lumen_pack", "title", "by", "about", "ideas"];

/// The links an idea lists, as (relationship, how it reads).
const KINDS: &[(&str, &str)] = &[
    (RESTS_ON, "rests on"),
    ("PART_OF", "is part of"),
    ("APPLIES_TO", "applies to"),
    ("RELATED_TO", "is related to"),
    ("CONTRASTS_WITH", "contrasts with"),
];
const RESTS_ON: &str = "PREREQUISITE_OF";

impl PackIdea {
    fn links(&mut self, kind: &str) -> &mut Vec<String> {
        match kind {
            RESTS_ON => &mut self.rests_on,
            "PART_OF" => &mut self.part_of,
            "APPLIES_TO" => &mut self.applies_to,
            "CONTRASTS_WITH" => &mut self.contrasts_with,
            _ => &mut self.related_to,
        }
    }
}

/// A pack made safe to show.
#[derive(Debug, Clone, Serialize)]
pub struct Pack {
    pub title: String,
    pub by: String,
    pub about: String,
    pub ideas: Vec<PackIdea>,
    /// What was wrong in the file and left out or changed, in plain words.
    pub problems: Vec<String>,
}

#[derive(Serialize)]
struct PackFile<'a> {
    lumen_pack: u64,
    title: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    by: &'a str,
    about: &'a str,
    ideas: &'a [PackIdea],
}

/// An idea to put in a pack, with the description as the learner left it.
#[derive(Debug, Clone, Deserialize)]
pub struct Chosen {
    pub id: String,
    pub about: String,
}

/// A pack that has been added to this map.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AddedPack {
    pub title: String,
    pub ideas: usize,
}

/// One line of visible text: no line breaks, no control characters, and none
/// of the marks that can hide text or show it in another order.
pub(super) fn tidy(s: &str, most: usize) -> String {
    let seen: String = s
        .chars()
        .filter(|c| c.is_whitespace() || !c.is_control())
        .filter(|c| !matches!(*c, '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}' | '\u{e0000}'..='\u{e007f}'))
        .collect();
    seen.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(most).collect()
}

/// Read a pack file against the ideas already on the map. Adds nothing.
pub fn read(text: &str, known: &[ConceptNode]) -> Result<Pack> {
    ensure!(text.len() <= MOST_BYTES, "This file is too big to be a map pack.");
    let file: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
        .map_err(|e| anyhow!("This isn't a map pack Lumen can read. The problem is on line {}: {e}", e.line()))?;
    ensure!(file.get("lumen_study").is_none(), "This is a friend's study file, not a map pack. Open it with Study together.");
    match file.get("lumen_pack").and_then(|v| v.as_u64()) {
        Some(FORMAT) => {}
        Some(v) if v > FORMAT => bail!("This pack was made for a newer version of Lumen. Update Lumen to open it."),
        _ => bail!("This file isn't a map pack: it has no \"lumen_pack\": {FORMAT} at the top."),
    }
    let word = |k: &str, most| tidy(file.get(k).and_then(|v| v.as_str()).unwrap_or(""), most);
    let (title, by, about) = (word("title", NAME), word("by", NAME), word("about", 600));
    ensure!(!title.is_empty(), "This pack has no title.");
    let listed = file.get("ideas").and_then(|v| v.as_array()).ok_or_else(|| anyhow!("This pack has no list of ideas."))?;
    ensure!(listed.len() <= MOST_IDEAS, "This pack has {} ideas. The most Lumen takes in one pack is {MOST_IDEAS}.", listed.len());

    let mut problems = Vec::new();
    let mut unknown = |of: &str, v: &serde_json::Value, words: &[&str]| {
        for k in v.as_object().into_iter().flat_map(|o| o.keys()).filter(|k| !words.contains(&k.as_str())) {
            problems.push(format!("{of}: \"{}\" isn't something a pack can say, so it was ignored.", tidy(k, 40)));
        }
    };
    unknown("The pack", &file, PACK_WORDS);
    let mut ideas = Vec::new();
    for (n, v) in listed.iter().enumerate() {
        let of = v.get("name").and_then(|v| v.as_str()).map(|s| tidy(s, NAME)).unwrap_or(format!("Idea {}", n + 1));
        unknown(&of, v, IDEA_WORDS);
        ideas.push(serde_json::from_value(v.clone()).map_err(|e| anyhow!("{of} isn't written the way a pack needs: {e}"))?);
    }
    let (ideas, more) = check(ideas, known);
    problems.extend(more);
    ensure!(!ideas.is_empty(), "This pack has no ideas in it.");
    Ok(Pack { title, by, about, ideas, problems })
}

/// Keep what makes sense, and say what didn't. Ideas already on the map are
/// matched by name and stay as they are: nothing new goes underneath them.
pub(super) fn check(ideas: Vec<PackIdea>, known: &[ConceptNode]) -> (Vec<PackIdea>, Vec<String>) {
    let mut problems = Vec::new();
    let map: HashMap<String, &ConceptNode> = known.iter().map(|c| (key(&c.name), c)).collect();
    let mut names: HashMap<String, String> = map.iter().map(|(k, c)| (k.clone(), c.name.clone())).collect();
    let mut here = HashSet::new();
    let mut kept: Vec<PackIdea> = Vec::new();
    for mut i in ideas {
        let name = tidy(&i.name, NAME);
        if name.chars().filter(|c| c.is_alphanumeric()).count() < 2 {
            problems.push("An idea without a proper name was left out.".into());
            continue;
        }
        if !here.insert(key(&name)) {
            problems.push(format!("{name} is in the file twice. Only the first is kept."));
            continue;
        }
        if tidy(&i.name, NAME + 1) != name {
            problems.push(format!("The name \"{name}\" was cut to {NAME} characters."));
        }
        let about = tidy(&i.about, ABOUT);
        if tidy(&i.about, ABOUT + 1) != about {
            problems.push(format!("What it says about {name} was cut to {ABOUT} characters."));
        }
        i.about = about;
        i.name = name;
        i.on_map = None;
        if let Some(c) = map.get(&key(&i.name)) {
            i.on_map = Some(c.id.clone());
            i.name = c.name.clone();
            i.subject = c.subject.clone();
        } else if !SUBJECTS.contains(&i.subject.as_str()) {
            problems.push(format!("{} has no subject that Lumen knows.", i.name));
            i.subject.clear();
        }
        names.entry(key(&i.name)).or_insert_with(|| i.name.clone());
        kept.push(i);
    }

    let new: HashSet<String> = kept.iter().filter(|i| i.on_map.is_none()).map(|i| key(&i.name)).collect();
    let mut after: HashMap<String, Vec<String>> = HashMap::new();
    let mut made: HashSet<(&str, String, String)> = HashSet::new();
    for i in &mut kept {
        let me = key(&i.name);
        for (kind, reads) in KINDS {
            for wanted in std::mem::take(i.links(kind)) {
                let wanted = tidy(&wanted, NAME);
                let to = key(&wanted);
                let Some(name) = names.get(&to).cloned() else {
                    problems.push(format!("{} {reads} {wanted}, which isn't in the file or on your map. That link is left out.", i.name));
                    continue;
                };
                // A link needs a new idea in it, and nothing goes under an old one.
                if !(new.contains(&me) || (*kind != RESTS_ON && new.contains(&to))) {
                    continue;
                }
                if to == me || (*kind == RESTS_ON && reaches(&after, &to, &me)) {
                    problems.push(format!("{} {reads} {name}, which goes round in a circle. That link is left out.", i.name));
                    continue;
                }
                // "Related" and "contrasts" read the same both ways.
                let both_ways = matches!(*kind, "RELATED_TO" | "CONTRASTS_WITH");
                if (both_ways && made.contains(&(*kind, to.clone(), me.clone()))) || !made.insert((*kind, me.clone(), to.clone())) {
                    continue;
                }
                if *kind == RESTS_ON {
                    after.entry(me.clone()).or_default().push(to);
                }
                i.links(kind).push(name);
            }
        }
    }
    (kept, problems)
}

impl GraphStore {
    /// Add the ideas the learner kept from a pack, all or none. They start dark.
    pub fn add_pack(&self, title: &str, ideas: Vec<PackIdea>) -> Result<Added> {
        let title = tidy(title, NAME);
        ensure!(!title.is_empty(), "This pack has no title.");
        ensure!(ideas.len() <= MOST_IDEAS, "The most Lumen takes in one pack is {MOST_IDEAS} ideas.");
        let known = self.get_full_graph(None)?.concepts;
        let mut ids: HashMap<String, String> = known.iter().map(|c| (key(&c.name), c.id.clone())).collect();
        let mut taken: HashSet<String> = known.iter().map(|c| c.id.clone()).collect();
        let (mut ideas, _) = check(ideas, &known);
        let mut leaning: HashMap<String, usize> = HashMap::new();
        for r in ideas.iter().flat_map(|i| &i.rests_on) {
            *leaning.entry(key(r)).or_default() += 1;
        }
        let mut new = Vec::new();
        for i in ideas.iter().filter(|i| i.on_map.is_none()) {
            ensure!(!i.subject.is_empty(), "Choose a subject for {}.", i.name);
            let id = free_id(&i.name, &taken);
            taken.insert(id.clone());
            ids.insert(key(&i.name), id.clone());
            // What more ideas rest on matters more, and is suggested sooner.
            let holds = leaning.get(&key(&i.name)).copied().unwrap_or(0) as f64;
            new.push(NewIdea {
                id,
                name: i.name.clone(),
                subject: i.subject.clone(),
                description: if i.about.is_empty() { format!("{}, from the pack {title}.", i.name) } else { i.about.clone() },
                importance: 0.5 + (0.1 * holds).min(0.4),
                pack: Some(title.clone()),
            });
        }
        ensure!(!new.is_empty(), "There is nothing new to add.");
        let mut ties = Vec::new();
        for i in &mut ideas {
            let me = ids[&key(&i.name)].clone();
            for (kind, _) in KINDS {
                for other in i.links(kind).iter() {
                    let other = ids[&key(other)].clone();
                    // "Rests on" points from the foundation to what stands on it.
                    let (from, to) = if *kind == RESTS_ON { (other, me.clone()) } else { (me.clone(), other) };
                    ties.push(Tie { from, kind, to });
                }
            }
        }
        self.write_ideas(&new, "", &ties)?;
        Ok(Added { ideas: new.into_iter().map(|i| i.id).collect(), links: ties.len() })
    }

    /// Write the chosen ideas as a pack file, foundations first. Only what is
    /// named here leaves the map: names, subjects, descriptions, and the links
    /// between the chosen ideas. Also returns what had to be cut or left out.
    pub fn write_pack(&self, title: &str, by: &str, about: &str, chosen: &[Chosen]) -> Result<(String, Vec<String>)> {
        let title = tidy(title, NAME);
        ensure!(!title.is_empty(), "Give the pack a title.");
        ensure!(!chosen.is_empty(), "Choose at least one idea.");
        ensure!(chosen.len() <= MOST_IDEAS, "A pack can hold {MOST_IDEAS} ideas at most.");
        let graph = self.get_full_graph(None)?;
        let names: HashMap<&str, &str> = graph.concepts.iter().map(|c| (c.id.as_str(), c.name.as_str())).collect();
        let picked: HashSet<&str> = chosen.iter().map(|c| c.id.as_str()).collect();
        let mut ideas = Vec::new();
        for want in chosen {
            let c = graph.concepts.iter().find(|c| c.id == want.id).ok_or_else(|| anyhow!("{} is no longer on your map.", want.id))?;
            let mut idea = PackIdea { name: c.name.clone(), subject: c.subject.clone(), about: want.about.clone(), ..Default::default() };
            for e in &graph.edges {
                let other = match (e.edge_type.as_str(), e.source == c.id, e.target == c.id) {
                    (RESTS_ON, _, true) => &e.source,
                    (RESTS_ON, ..) => continue,
                    (_, true, _) => &e.target,
                    _ => continue,
                };
                if picked.contains(other.as_str()) {
                    idea.links(&e.edge_type).push(names[other.as_str()].to_string());
                }
            }
            ideas.push(idea);
        }
        let (mut left, problems) = check(ideas, &[]);
        let mut ordered: Vec<PackIdea> = Vec::new();
        let mut placed = HashSet::new();
        while !left.is_empty() {
            let (ready, rest): (Vec<_>, Vec<_>) = left.into_iter().partition(|i| i.rests_on.iter().all(|r| placed.contains(&key(r))));
            // `check` leaves no circles, so each round places something.
            ensure!(!ready.is_empty(), "The links between these ideas go round in a circle.");
            placed.extend(ready.iter().map(|i| key(&i.name)));
            ordered.extend(ready);
            left = rest;
        }
        let file = PackFile { lumen_pack: FORMAT, title: &title, by: &tidy(by, NAME), about: &tidy(about, 600), ideas: &ordered };
        Ok((serde_json::to_string_pretty(&file)? + "\n", problems))
    }

    /// The packs with ideas still on the map.
    pub fn added_packs(&self) -> Result<Vec<AddedPack>> {
        let res = self.query("MATCH (c:Concept) WHERE c.pack IS NOT NULL RETURN c.pack, count(c) ORDER BY c.pack")?;
        Ok(res.rows.iter().map(|r| AddedPack { title: val_str(&r[0]), ideas: val_i64(&r[1]).max(0) as usize }).collect())
    }

    /// Take a pack's ideas back off the map, except any the learner has used: one
    /// with an answer, a mix-up, a lesson or a note, or one that an idea staying
    /// on the map rests on. Returns how many went and how many stayed.
    pub fn remove_pack(&self, title: &str) -> Result<(usize, usize)> {
        self.with_transaction(|conn| {
            let p = BTreeMap::from([("pack".to_string(), v_str(title))]);
            let mut ids = |q: &str| -> Result<Vec<String>> {
                let res = conn.traced_with_params(q, p.clone()).map_err(|e| anyhow!("{e}"))?;
                Ok(res.rows.iter().map(|r| val_str(&r[0])).collect())
            };
            let all = ids("MATCH (c:Concept {pack: $pack}) RETURN c.id")?;
            // Instruments are tied to ideas by the app, not by the learner.
            let used = ids(
                "MATCH (c:Concept {pack: $pack})--(x) WHERE NOT x:Concept AND NOT x:Component RETURN DISTINCT c.id",
            )?;
            let mut stay: HashSet<String> = used.into_iter().collect();
            let rests = conn
                .traced_with_params("MATCH (a:Concept {pack: $pack})-[:PREREQUISITE_OF]->(b:Concept) RETURN a.id, b.id", p.clone())
                .map_err(|e| anyhow!("{e}"))?;
            let ours: HashSet<&String> = all.iter().collect();
            loop {
                let before = stay.len();
                for r in &rests.rows {
                    let (under, over) = (val_str(&r[0]), val_str(&r[1]));
                    if stay.contains(&over) || !ours.contains(&over) {
                        stay.insert(under);
                    }
                }
                if stay.len() == before {
                    break;
                }
            }
            for id in all.iter().filter(|id| !stay.contains(*id)) {
                conn.traced_with_params(
                    "MATCH (c:Concept {id: $id}) DETACH DELETE c",
                    BTreeMap::from([("id".to_string(), v_str(id))]),
                )
                .map_err(|e| anyhow!("{e}"))?;
            }
            Ok((all.len() - stay.len(), stay.len()))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.add_concept("slope", "Slope", "maths", "Rise over run", 0.7, 0.8).unwrap();
        s
    }
    fn known(s: &GraphStore) -> Vec<ConceptNode> {
        s.get_full_graph(None).unwrap().concepts
    }
    fn pack(ideas: &str) -> String {
        format!(r#"{{"lumen_pack":1,"title":"Mechanics","about":"x","ideas":{ideas}}}"#)
    }
    fn whole(s: &GraphStore, title: &str) -> String {
        let chosen: Vec<Chosen> = known(s).into_iter().map(|c| Chosen { id: c.id, about: c.description }).collect();
        s.write_pack(title, "", "about it", &chosen).unwrap().0
    }

    #[test]
    fn a_pack_goes_out_and_comes_back_the_same() {
        let s = GraphStore::open_memory().unwrap();
        s.execute_cypher_script(crate::graph::SEED_CYPHER).unwrap();
        s.add_missing_subjects().unwrap();
        let text = whole(&s, "Everything");
        let other = GraphStore::open_memory().unwrap();
        let got = read(&text, &[]).unwrap();
        assert_eq!(got.problems, Vec::<String>::new());
        other.add_pack(&got.title, got.ideas).unwrap();
        assert_eq!(whole(&other, "Everything").len(), text.len());
        let (a, b) = (s.get_full_graph(None).unwrap(), other.get_full_graph(None).unwrap());
        assert_eq!((a.concepts.len(), a.edges.len()), (b.concepts.len(), b.edges.len()));
        assert!(b.concepts.iter().all(|c| c.mastery < 0.1 && !c.due_for_review && c.next_review.is_empty() && c.learner_added));
        // Once is enough.
        let again = read(&text, &known(&other)).unwrap();
        assert!(again.ideas.iter().all(|i| i.on_map.is_some()));
        assert!(other.add_pack(&again.title, again.ideas).is_err());
    }

    /// Every pack people have shared must open cleanly on an empty map.
    #[test]
    fn the_shared_packs_are_sound() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../map-packs");
        let mut titles = HashSet::new();
        for file in std::fs::read_dir(dir).unwrap().map(|f| f.unwrap().path()) {
            let name = file.file_name().unwrap().to_string_lossy().to_string();
            if name == "README.md" {
                continue;
            }
            assert!(name.ends_with(".lumen.json"), "{name}: a pack's file name ends in .lumen.json");
            let pack = read(&std::fs::read_to_string(&file).unwrap(), &[]).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert!(pack.problems.is_empty(), "{name}:\n{}", pack.problems.join("\n"));
            assert!(!pack.about.is_empty(), "{name}: say who the pack is for in \"about\"");
            for i in &pack.ideas {
                assert!(!i.about.is_empty(), "{name}: {} has no \"about\"", i.name);
            }
            assert!(titles.insert(key(&pack.title)), "{name}: another pack is already called {}", pack.title);
            GraphStore::open_memory().unwrap().add_pack(&pack.title, pack.ideas).unwrap();
        }
        assert!(titles.len() >= 2);
    }

    #[test]
    fn nothing_about_the_learner_goes_out() {
        let s = store();
        s.add_concept("secret", "Unchosen Idea", "maths", "Hidden", 0.4, 0.5).unwrap();
        s.add_edge("secret", "PREREQUISITE_OF", "slope").unwrap();
        s.update_mastery("slope", 0.1, "PRIVATE evidence").unwrap();
        s.record_misconception("slope", "PRIVATE mix-up").unwrap();
        s.log_check("slope", "PRIVATE question", "mcq", "PRIVATE answer", true, None).unwrap();
        s.save_session_summary("s1", "2026-12-25", "PRIVATE lesson", &["slope".into()]).unwrap();
        let (text, _) = s.write_pack("T", "", "", &[Chosen { id: "slope".into(), about: "My own words".into() }]).unwrap();
        for word in ["PRIVATE", "Unchosen", "Rise over run", "mastery", "0.", "\"by\"", "2026"] {
            assert!(!text.contains(word), "{word} is in {text}");
        }
        assert!(text.contains("My own words"));
    }

    #[test]
    fn what_a_pack_cannot_hold_is_said_when_it_is_made() {
        let s = store();
        s.add_concept("long", "Long", "maths", &"x".repeat(350), 0.1, 0.5).unwrap();
        s.add_edge("slope", "PREREQUISITE_OF", "long").unwrap();
        s.add_edge("long", "PREREQUISITE_OF", "slope").unwrap();
        let chosen: Vec<Chosen> = known(&s).into_iter().map(|c| Chosen { id: c.id, about: c.description }).collect();
        let (text, problems) = s.write_pack("T", "", "", &chosen).unwrap();
        assert_eq!(problems.len(), 2, "{problems:?}");
        assert!(problems.iter().any(|p| p.contains("circle")) && problems.iter().any(|p| p.contains("Long was cut to 300")));
        let back = read(&text, &[]).unwrap();
        assert_eq!((back.ideas.len(), back.problems.len()), (2, 0));
    }

    #[test]
    fn progress_on_the_map_is_left_alone() {
        let s = store();
        let text = pack(
            r#"[{"name":"Velocity","subject":"physics","about":"v","rests_on":["slope"]},
                {"name":"SLOPE","subject":"physics","about":"changed","rests_on":["Velocity"],"related_to":["Velocity"]}]"#,
        );
        let got = read(&text, &known(&s)).unwrap();
        assert_eq!(got.problems, Vec::<String>::new());
        let added = s.add_pack(&got.title, got.ideas).unwrap();
        assert_eq!((added.ideas, added.links), (vec!["velocity".to_string()], 2));
        let slope = known(&s).into_iter().find(|c| c.id == "slope").unwrap();
        assert_eq!((slope.mastery, slope.description.as_str(), slope.subject.as_str()), (0.7, "Rise over run", "maths"));
        assert!(s.learning_path("slope").unwrap().steps.is_empty(), "nothing new went under it");
    }

    #[test]
    fn mistakes_are_said_not_hidden() {
        let got = read(
            &pack(
                r#"[{"name":"Force","subject":"cooking","about":"f","rests_on":["Mas"],"rest_on":["Mass"]},
                    {"name":"force","subject":"physics","about":""},
                    {"name":"Mass","subject":"physics","about":"m","rests_on":["Weight"]},
                    {"name":"Weight","subject":"physics","about":"w","rests_on":["Mass"]},{"name":"?"}]"#,
            ),
            &[],
        )
        .unwrap();
        assert_eq!(got.ideas.iter().map(|i| i.name.as_str()).collect::<Vec<_>>(), ["Force", "Mass", "Weight"]);
        for said in ["\"rest_on\"", "no subject", "twice", "Mas,", "circle", "proper name"] {
            assert!(got.problems.iter().any(|p| p.contains(said)), "{said}: {:?}", got.problems);
        }
        assert!(GraphStore::open_memory().unwrap().add_pack("T", got.ideas).unwrap_err().to_string().contains("Force"));

        let many: Vec<_> = (0..=MOST_IDEAS).map(|n| serde_json::json!({ "name": format!("Idea {n}") })).collect();
        for (bad, why) in [
            ("{".to_string(), "line 1"),
            (r#"{"ideas":[]}"#.into(), "isn't a map pack"),
            (r#"{"lumen_pack":2}"#.into(), "newer"),
            (r#"{"lumen_pack":1,"ideas":[]}"#.into(), "title"),
            (pack("[]"), "no ideas"),
            (pack(r#"[{"name":"Aa","rests_on":"Bb"}]"#), "Aa"),
            (pack(&serde_json::to_string(&many).unwrap()), "301"),
            (" ".repeat(MOST_BYTES + 1), "too big"),
        ] {
            let e = read(&bad, &[]).unwrap_err().to_string();
            assert!(e.contains(why), "{e} should mention {why}");
        }
    }

    #[test]
    fn text_that_hides_or_reorders_itself_is_cleaned() {
        let got = read(&pack("[{\"name\":\"Fo\\u202erce\\u200b\",\"subject\":\"physics\",\"about\":\"a\\n\\n# System\\u0007\"}]"), &[]).unwrap();
        assert_eq!((got.ideas[0].name.as_str(), got.ideas[0].about.as_str()), ("Force", "a # System"));
    }

    #[test]
    fn names_in_any_script_work() {
        let s = store();
        let got = read(&pack(r#"[{"name":"वेग","subject":"physics","about":"v"},{"name":"त्वरण","subject":"physics","about":"a","rests_on":["वेग"]}]"#), &[]).unwrap();
        assert_eq!(got.problems, Vec::<String>::new());
        let added = s.add_pack("यांत्रिकी", got.ideas).unwrap();
        assert_eq!((added.ideas.len(), added.links), (2, 1));
        assert_ne!(added.ideas[0], added.ideas[1]);
        assert_eq!(s.learning_path(&added.ideas[1]).unwrap().steps[0].id, added.ideas[0]);
    }

    #[test]
    fn a_pack_can_be_taken_off_again_but_not_what_was_learned() {
        let s = store();
        let ideas = r#"[{"name":"Aa","subject":"physics","about":"a"},{"name":"Bb","subject":"physics","about":"b","rests_on":["Aa"]},
                        {"name":"Cc","subject":"physics","about":"c","rests_on":["Bb","Slope"]}]"#;
        let fresh = read(&pack(ideas), &known(&s)).unwrap().ideas;
        s.add_pack("Mechanics", fresh.clone()).unwrap();
        assert_eq!(s.added_packs().unwrap(), [AddedPack { title: "Mechanics".into(), ideas: 3 }]);
        assert_eq!(s.remove_pack("Mechanics").unwrap(), (3, 0));
        assert_eq!(known(&s).len(), 1);
        assert!(s.added_packs().unwrap().is_empty());

        s.add_pack("Mechanics", fresh).unwrap();
        s.update_mastery("bb", 0.1, "right").unwrap();
        // Bb was learned and rests on Aa, so both stay.
        assert_eq!(s.remove_pack("Mechanics").unwrap(), (1, 2));
        assert_eq!(s.learning_path("bb").unwrap().steps[0].id, "aa");
    }
}
