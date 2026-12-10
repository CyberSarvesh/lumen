//! The vault in the graph. Notes stay markdown files (the learner edits them,
//! and Lumen's suggestions apply to them), and Relate holds a live mirror of
//! their structure, next to the learner's ideas:
//!
//! - `(:Note {path, title, key, updated_at, unresolved})`, one per file;
//!   `key` is the lower-cased title, `unresolved` the [[links]] that name
//!   neither a note nor an idea.
//! - `(:Note)-[:ABOUT]->(:Concept)`: the idea a note is about (its `concept`).
//! - `(:Note)-[:LINKS_TO]->(:Note)`: a [[link]] naming another note.
//! - `(:Note)-[:MENTIONS]->(:Concept)`: a [[link]] naming an idea on the map.
//!
//! With that, "which notes point at this one" is a graph question: a note
//! links here, or mentions the idea this note is about.

use crate::graph::{v_list, v_str, val_str, val_str_list, GraphStore};
use crate::storage::vault::VaultNote;
use anyhow::{anyhow, Result};
use relate::Value;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

fn key(s: &str) -> String {
    s.trim().to_lowercase()
}

/// One end of a tie between notes, for the Neighbourhood and Backlinks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NoteRef {
    pub title: String,
    /// The note's file, or None for a link nothing on disk answers to yet.
    pub path: Option<String>,
}

/// How a note ties to the rest of the vault, read from the graph.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct NoteTies {
    /// What it links to: notes, the notes about ideas it mentions, and links
    /// that name nothing yet. Sorted by title.
    pub out: Vec<NoteRef>,
    /// Notes that link to it, or mention the idea it is about. Sorted by title.
    pub back: Vec<NoteRef>,
}

/// What `sync_notes` did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NoteSync {
    pub changed: bool,
    pub notes: usize,
    pub links_to: usize,
    pub mentions: usize,
}

fn run(conn: &mut relate::Connection, cypher: &str, p: BTreeMap<String, Value>) -> Result<relate::QueryResult> {
    conn.query_with_params(cypher, p).map_err(|e| anyhow!("{}", e))
}

fn params(pairs: &[(&str, Value)]) -> BTreeMap<String, Value> {
    pairs.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
}

impl GraphStore {
    /// Read the vault folder and mirror it. Best effort: the files are the
    /// source of truth, so a failed mirror is logged and never fails a write.
    pub fn mirror_vault(&self, dir: &std::path::Path) {
        match crate::storage::vault::list_notes(dir).and_then(|notes| self.sync_notes(&notes)) {
            Ok(_) => {}
            Err(e) => eprintln!("[lumen] could not mirror the vault into Relate: {e}"),
        }
    }

    /// Mirror the vault into the graph: replace every `Note` and its ties in one
    /// transaction. Skipped when nothing that shapes the mirror changed (the
    /// notes' paths, titles, ideas, links and times, and the map's idea names),
    /// so it is cheap to call whenever the vault is read.
    pub fn sync_notes(&self, notes: &[VaultNote]) -> Result<NoteSync> {
        let ideas = self.query("MATCH (c:Concept) RETURN c.id, c.name ORDER BY c.id")?;
        let ideas: Vec<(String, String)> = ideas.rows.iter().map(|r| (val_str(&r[0]), val_str(&r[1]))).collect();

        let mut sorted: Vec<&VaultNote> = notes.iter().collect();
        sorted.sort_by(|a, b| a.path.cmp(&b.path));
        let mut print = String::new();
        for n in &sorted {
            print.push_str(&format!(
                "{}\u{1}{}\u{1}{}\u{1}{}\u{1}{}\u{2}",
                n.path,
                n.title,
                n.concept.as_deref().unwrap_or(""),
                n.links.join("\u{3}"),
                n.updated_at
            ));
        }
        for (id, name) in &ideas {
            print.push_str(&format!("{id}\u{1}{name}\u{2}"));
        }
        let fingerprint = format!("{:016x}", fnv1a(print.as_bytes()));
        let stored = self.query("MATCH (i:NoteIndex) RETURN i.fingerprint")?;
        if stored.rows.first().map(|r| val_str(&r[0])) == Some(fingerprint.clone()) {
            return Ok(NoteSync { changed: false, notes: notes.len(), links_to: 0, mentions: 0 });
        }

        // Resolve every [[link]] here, once: a note by title first, an idea by name.
        // Duplicate titles resolve to the first file in path order, like the vault list.
        let mut note_by_key: HashMap<String, &str> = HashMap::new();
        for n in &sorted {
            note_by_key.entry(key(&n.title)).or_insert(n.path.as_str());
        }
        let idea_ids: HashMap<&str, ()> = ideas.iter().map(|(id, _)| (id.as_str(), ())).collect();
        let idea_by_name: HashMap<String, &str> = ideas.iter().map(|(id, name)| (key(name), id.as_str())).collect();

        self.with_transaction(|conn| {
            run(conn, "MATCH (n:Note) DETACH DELETE n", BTreeMap::new())?;
            run(conn, "MATCH (i:NoteIndex) DETACH DELETE i", BTreeMap::new())?;
            let (mut links_to, mut mentions) = (0, 0);
            let mut plans = Vec::new();
            for n in &sorted {
                let mut targets = Vec::new();
                let mut ideas_named = Vec::new();
                let mut unresolved = Vec::new();
                for l in &n.links {
                    let k = key(l);
                    if k.is_empty() || k == key(&n.title) {
                        continue;
                    }
                    let to_note = note_by_key.get(&k).copied().filter(|p| *p != n.path);
                    let to_idea = idea_by_name.get(&k).copied();
                    if let Some(p) = to_note {
                        if !targets.contains(&p) {
                            targets.push(p);
                        }
                    }
                    if let Some(id) = to_idea {
                        if !ideas_named.contains(&id) {
                            ideas_named.push(id);
                        }
                    }
                    if to_note.is_none() && to_idea.is_none() && !unresolved.contains(&l.trim().to_string()) {
                        unresolved.push(l.trim().to_string());
                    }
                }
                run(
                    conn,
                    "CREATE (:Note {path: $path, title: $title, key: $key, updated_at: $at, unresolved: $unresolved})",
                    params(&[
                        ("path", v_str(&n.path)),
                        ("title", v_str(&n.title)),
                        ("key", v_str(&key(&n.title))),
                        ("at", v_str(&n.updated_at)),
                        ("unresolved", v_list(unresolved.iter().map(|u| v_str(u)).collect())),
                    ]),
                )?;
                plans.push((n, targets, ideas_named));
            }
            for (n, targets, ideas_named) in &plans {
                if let Some(c) = n.concept.as_deref().filter(|c| idea_ids.contains_key(c)) {
                    run(
                        conn,
                        "MATCH (n:Note {path: $path}), (c:Concept {id: $id}) CREATE (n)-[:ABOUT]->(c)",
                        params(&[("path", v_str(&n.path)), ("id", v_str(c))]),
                    )?;
                }
                for t in targets {
                    run(
                        conn,
                        "MATCH (a:Note {path: $from}), (b:Note {path: $to}) CREATE (a)-[:LINKS_TO]->(b)",
                        params(&[("from", v_str(&n.path)), ("to", v_str(t))]),
                    )?;
                    links_to += 1;
                }
                for id in ideas_named {
                    run(
                        conn,
                        "MATCH (n:Note {path: $path}), (c:Concept {id: $id}) CREATE (n)-[:MENTIONS]->(c)",
                        params(&[("path", v_str(&n.path)), ("id", v_str(id))]),
                    )?;
                    mentions += 1;
                }
            }
            run(
                conn,
                "CREATE (:NoteIndex {fingerprint: $f})",
                params(&[("f", v_str(&fingerprint))]),
            )?;
            Ok(NoteSync { changed: true, notes: sorted.len(), links_to, mentions })
        })
    }

    /// How a note ties to the rest of the vault. Out: the notes it links to,
    /// the notes about the ideas it mentions, and links nothing answers to yet.
    /// Back: notes that link to it, or mention the idea it is about.
    pub fn note_ties(&self, path: &str) -> Result<NoteTies> {
        let p = params(&[("path", v_str(path))]);
        let me = self.query_params("MATCH (me:Note {path: $path}) RETURN me.title, me.unresolved", p.clone())?;
        let row = me.rows.first().ok_or_else(|| anyhow!("No note '{}' in the graph", path))?;
        let unresolved = val_str_list(&row[1]);

        let out = self.query_params(
            "MATCH (me:Note {path: $path})-[:LINKS_TO]->(o:Note)
             RETURN o.title, o.path
             UNION
             MATCH (me:Note {path: $path})-[:MENTIONS]->(:Concept)<-[:ABOUT]-(o:Note)
             WHERE o.path <> $path
             RETURN o.title, o.path",
            p.clone(),
        )?;
        // An idea it mentions that has no note yet still shows, as a note to write.
        let bare = self.query_params(
            "MATCH (me:Note {path: $path})-[:MENTIONS]->(c:Concept)
             WHERE NOT EXISTS { MATCH (c)<-[:ABOUT]-(:Note) }
               AND NOT EXISTS { MATCH (x:Note) WHERE x.key = toLower(c.name) }
             RETURN c.name",
            p.clone(),
        )?;
        let back = self.query_params(
            "MATCH (o:Note)-[:LINKS_TO]->(me:Note {path: $path})
             RETURN o.title, o.path
             UNION
             MATCH (me:Note {path: $path})-[:ABOUT]->(:Concept)<-[:MENTIONS]-(o:Note)
             WHERE o.path <> $path
             RETURN o.title, o.path",
            p,
        )?;

        let refs = |rows: &[Vec<Value>]| {
            let mut v: Vec<NoteRef> = rows
                .iter()
                .map(|r| NoteRef { title: val_str(&r[0]), path: Some(val_str(&r[1])) })
                .collect();
            v.dedup_by(|a, b| a.path == b.path);
            v
        };
        let mut out_refs = refs(&out.rows);
        for r in &bare.rows {
            out_refs.push(NoteRef { title: val_str(&r[0]), path: None });
        }
        for u in unresolved {
            out_refs.push(NoteRef { title: u, path: None });
        }
        let mut back_refs = refs(&back.rows);
        for v in [&mut out_refs, &mut back_refs] {
            v.sort_by(|a, b| key(&a.title).cmp(&key(&b.title)).then(a.path.cmp(&b.path)));
            v.dedup_by(|a, b| key(&a.title) == key(&b.title) && a.path == b.path);
        }
        Ok(NoteTies { out: out_refs, back: back_refs })
    }
}

/// FNV-1a: a small, stable hash for the sync fingerprint (not for security).
fn fnv1a(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::vault::parse_note;

    fn store() -> GraphStore {
        let store = GraphStore::open_memory().unwrap();
        let cypher = std::fs::read_to_string(GraphStore::resolve_seed_cypher_path()).unwrap();
        store.execute_cypher_script(&cypher).unwrap();
        store
    }

    fn note(path: &str, title: &str, concept: Option<&str>, body: &str) -> VaultNote {
        let fm = match concept {
            Some(c) => format!("---\ntitle: {title}\nconcept: {c}\n---\n\n"),
            None => format!("---\ntitle: {title}\n---\n\n"),
        };
        parse_note(path, &format!("{fm}{body}\n"), "2026-12-01T00:00:00Z".into())
    }

    fn titles(v: &[NoteRef]) -> Vec<String> {
        v.iter().map(|r| format!("{}{}", r.title, if r.path.is_some() { "" } else { "?" })).collect()
    }

    #[test]
    fn notes_mirror_into_the_graph_and_answer_who_links_where() {
        let s = store();
        let vault = vec![
            // Links an idea by name; the note about it is titled differently.
            note("gd.md", "Gradient Descent", Some("gradient-descent"), "Uses the [[Derivative]] and [[Momentum Tricks]]."),
            note("deriv.md", "Derivatives, my way", Some("derivative"), "Like a [[Slope]] at a point."),
            note("slope.md", "Slope", Some("slope"), "Rise over run. See [[Derivatives, my way]]."),
            note("free.md", "Scratch", None, "Nothing about anything, but [[Slope]]."),
        ];
        let first = s.sync_notes(&vault).unwrap();
        assert!(first.changed);
        assert_eq!(first.notes, 4);
        // Again with nothing changed: skipped.
        assert!(!s.sync_notes(&vault).unwrap().changed);

        let d = s.note_ties("deriv.md").unwrap();
        // Out: Slope by title (a note) and by name (an idea), one tie either way.
        assert_eq!(titles(&d.out), vec!["Slope"]);
        // Back: Slope links it by title; Gradient Descent mentions its idea by name.
        assert_eq!(titles(&d.back), vec!["Gradient Descent", "Slope"]);

        let g = s.note_ties("gd.md").unwrap();
        assert_eq!(titles(&g.out), vec!["Derivatives, my way", "Momentum Tricks?"]);
        assert!(g.back.is_empty());

        let slope = s.note_ties("slope.md").unwrap();
        assert_eq!(titles(&slope.back), vec!["Derivatives, my way", "Scratch"]);

        // The mirror never touches the map's ideas or their edges.
        let g0 = s.get_full_graph(None).unwrap();
        assert!(g0.concepts.iter().all(|c| !c.name.is_empty()));
    }

    #[test]
    fn the_mirror_follows_renames_deletes_and_new_ideas() {
        let s = store();
        let mut vault = vec![
            note("a.md", "Alpha", None, "See [[Beta]] and [[Adam Optimiser]]."),
            note("b.md", "Beta", None, "Back to [[Alpha]]."),
        ];
        s.sync_notes(&vault).unwrap();
        assert_eq!(titles(&s.note_ties("a.md").unwrap().out), vec!["Adam Optimiser?", "Beta"]);

        // Beta renamed (a new file), and Adam Optimiser added to the map.
        vault[1] = note("b2.md", "Beta Two", None, "Back to [[Alpha]].");
        s.add_learner_concept("Adam Optimiser", "ai", "", &[]).unwrap();
        assert!(s.sync_notes(&vault).unwrap().changed);
        let a = s.note_ties("a.md").unwrap();
        // The idea now resolves (a note to write about it), and the old Beta is a dangling link.
        assert_eq!(titles(&a.out), vec!["Adam Optimiser?", "Beta?"]);
        assert_eq!(titles(&a.back), vec!["Beta Two"]);
        assert!(s.note_ties("b.md").is_err());

        // Removing the idea it mentions drops the tie with it.
        s.remove_learner_concept("adam-optimiser").unwrap();
        s.sync_notes(&vault).unwrap();
        assert_eq!(titles(&s.note_ties("a.md").unwrap().out), vec!["Adam Optimiser?", "Beta?"]);
    }
}
