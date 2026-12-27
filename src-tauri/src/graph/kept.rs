//! The map there was before "Start over", kept beside the store in case it was
//! a mistake. One is kept: the last map that held something of the learner's.
//!
//! Bringing it back swaps the two files, which can only be done while neither
//! is open. So it is asked for with a marker, and done as Lumen starts.

use crate::graph::{val_i64, val_str, GraphStore, TracedConn};
use anyhow::{anyhow, Result};
use relate::Value;
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const KEPT: &str = "before-start-over.rl";
const MARKER: &str = "bring-back-map";

#[derive(Debug, Serialize, PartialEq)]
pub struct KeptMap {
    /// When it was put aside, in seconds since 1970.
    pub at: u64,
}

/// Every node and tie of one store, written into an empty one. Through the
/// database, not the file: Windows locks the file while Lumen has it open.
fn copy_graph(from: &GraphStore, to: &GraphStore) -> Result<()> {
    // `Copying` and `_k` say which node is which while ties are drawn, then go.
    to.query("CREATE INDEX copying FOR (n:Copying) ON (n._k)")?;
    to.with_transaction(|conn| {
        for row in from.query("MATCH (n) RETURN id(n), labels(n), properties(n)")?.rows {
            let Value::List(labels) = &row[1] else { return Err(anyhow!("A node without labels")) };
            let labels: String = labels.iter().map(|l| format!(":`{}`", val_str(l).replace('`', ""))).collect();
            let p = BTreeMap::from([("k".to_string(), row[0].clone()), ("p".to_string(), row[2].clone())]);
            conn.traced_with_params(&format!("CREATE (n:Copying{labels}) SET n = $p SET n._k = $k"), p)?;
        }
        for row in from.query("MATCH (a)-[r]->(b) RETURN id(a), type(r), id(b), properties(r)")?.rows {
            let kind = val_str(&row[1]).replace('`', "");
            let p = BTreeMap::from([("a".to_string(), row[0].clone()), ("b".to_string(), row[2].clone()), ("p".to_string(), row[3].clone())]);
            conn.traced_with_params(&format!("MATCH (a:Copying {{_k: $a}}), (b:Copying {{_k: $b}}) CREATE (a)-[r:`{kind}`]->(b) SET r = $p"), p)?;
        }
        conn.traced_with_params("MATCH (n:Copying) REMOVE n:Copying, n._k", BTreeMap::new())?;
        Ok(())
    })?;
    to.query("DROP INDEX copying")?;
    Ok(())
}

/// How much is in a store: nodes, and the ties between them.
fn size(s: &GraphStore) -> Result<(i64, i64)> {
    let one = |q: &str| -> Result<i64> { Ok(s.query(q)?.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0)) };
    Ok((one("MATCH (n) RETURN count(n)")?, one("MATCH ()-[r]->() RETURN count(r)")?))
}

fn beside(store: &Path, name: &str) -> PathBuf {
    store.with_file_name(name)
}

impl GraphStore {
    /// Whether the learner has put anything into this map: an answer, a review
    /// or an idea. A map just started, or the sample as it came, has nothing to lose.
    pub fn holds_their_work(&self) -> Result<bool> {
        for q in ["MATCH (p:MasteryPoint) RETURN count(p)", "MATCH (c:Concept {origin: 'learner'}) RETURN count(c)"] {
            if self.query(q)?.rows.first().map(|r| val_i64(&r[0])).unwrap_or(0) > 0 {
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// Keep a copy of this map, if it holds their work. The copy is opened again and
    /// counted before it is trusted, and an older one is only replaced by it.
    pub fn keep_before_erasing(&self) -> Result<()> {
        let path = PathBuf::from(self.store_path_string());
        if !path.is_file() || !self.holds_their_work()? {
            return Ok(());
        }
        let part = beside(&path, "keeping.rl");
        let _ = std::fs::remove_file(&part);
        let good = (|| {
            let copy = Self::open_unseeded(&part)?;
            copy.ready_for_ideas();
            copy_graph(self, &copy)?;
            drop(copy);
            // Opened again, as it would be when it is brought back.
            Ok::<_, anyhow::Error>(size(&Self::open_unseeded(&part)?)? == size(self)?)
        })();
        if !matches!(good, Ok(true)) {
            let _ = std::fs::remove_file(&part);
            let why = good.err().map(|e| format!(" ({e})")).unwrap_or_default();
            return Err(anyhow!("A copy of your map couldn't be kept, so nothing was erased{why}"));
        }
        std::fs::rename(part, beside(&path, KEPT))?;
        Ok(())
    }
}

pub fn kept(store: &Path) -> Option<KeptMap> {
    let at = std::fs::metadata(beside(store, KEPT)).ok()?.modified().ok()?;
    Some(KeptMap { at: at.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs() })
}

/// Ask for the kept map. It comes back the next time Lumen starts.
pub fn ask_for_it(store: &Path) -> Result<()> {
    if kept(store).is_none() {
        return Err(anyhow!("There is no earlier map to bring back"));
    }
    std::fs::write(beside(store, MARKER), "")?;
    Ok(())
}

/// Before the store is opened: swap the two maps, if that was asked for. The
/// one that was open is kept in turn, so this can be undone the same way.
pub fn swap_if_asked(store: &Path) -> Result<()> {
    let marker = beside(store, MARKER);
    if !marker.exists() {
        return Ok(());
    }
    std::fs::remove_file(&marker)?;
    let (kept, aside) = (beside(store, KEPT), beside(store, "swapping.rl"));
    if !kept.is_file() {
        return Ok(());
    }
    if store.is_file() {
        std::fs::rename(store, &aside)?;
    }
    if let Err(e) = std::fs::rename(&kept, store) {
        let _ = std::fs::rename(&aside, store);
        return Err(e.into());
    }
    if aside.is_file() {
        std::fs::rename(aside, kept)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::graph::start::{BLANK, SAMPLE};

    fn temp() -> PathBuf {
        std::env::temp_dir().join(format!("lumen-kept-{}", uuid::Uuid::new_v4())).join("learner.rl")
    }
    fn names(s: &GraphStore) -> Vec<(String, f64)> {
        s.get_full_graph(None).unwrap().concepts.into_iter().map(|c| (c.id, c.mastery)).collect()
    }

    #[test]
    fn a_copy_holds_everything_the_map_did() {
        let file = temp();
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            s.start_learner(SAMPLE).unwrap();
            s.update_mastery("slope", 0.05, "answered").unwrap();
            s.keep_before_erasing().unwrap();
            let all = |s: &GraphStore, q: &str| {
                let mut rows: Vec<String> = s.query(q).unwrap().rows.iter().map(|r| format!("{r:?}")).collect();
                rows.sort();
                rows
            };
            let copy = GraphStore::open_unseeded(beside(&file, KEPT)).unwrap();
            for q in [
                "MATCH (n) RETURN labels(n), properties(n)",
                "MATCH (a)-[r]->(b) RETURN labels(a), properties(a), type(r), properties(r), properties(b)",
            ] {
                assert!(all(&s, q).len() > 80, "only {} rows: {q}", all(&s, q).len());
                assert!(all(&s, q) == all(&copy, q), "the copy differs: {q}");
            }
            // The rules came along too: the same idea can't be there twice.
            assert!(copy.query("CREATE (:Concept {id: 'slope'})").is_err());
        }
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }

    #[test]
    fn a_map_erased_by_mistake_comes_back_whole_and_can_be_put_away_again() {
        let file = temp();
        let before;
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            s.start_learner(BLANK).unwrap();
            s.add_concept("slope", "Slope", "maths", "Rise over run.", 0.42, 0.5).unwrap();
            s.add_concept("limit", "Limit", "maths", "Getting close.", 0.71, 0.5).unwrap();
            before = names(&s);
            s.keep_before_erasing().unwrap();
            s.start_learner(BLANK).unwrap();
            assert!(names(&s).is_empty() && kept(&file).is_some());
            // The empty map must not take the kept one's place.
            s.keep_before_erasing().unwrap();
            ask_for_it(&file).unwrap();
        }
        swap_if_asked(&file).unwrap();
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert_eq!(names(&s), before);
            assert_eq!(s.start_state().unwrap(), BLANK);
        }
        // Not asked for again: nothing moves.
        swap_if_asked(&file).unwrap();
        assert_eq!(names(&GraphStore::open_for_app(&file).unwrap()), before);
        ask_for_it(&file).unwrap();
        swap_if_asked(&file).unwrap();
        assert!(names(&GraphStore::open_for_app(&file).unwrap()).is_empty());
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }

    #[test]
    fn the_sample_as_it_came_is_nobodys_work() {
        let file = temp();
        {
            let s = GraphStore::open_for_app(&file).unwrap();
            assert!(!s.holds_their_work().unwrap());
            s.start_learner(SAMPLE).unwrap();
            assert!(!s.holds_their_work().unwrap());
            s.keep_before_erasing().unwrap();
            assert!(kept(&file).is_none() && ask_for_it(&file).is_err());
            s.update_mastery("slope", 0.05, "answered").unwrap();
            assert!(s.holds_their_work().unwrap());
        }
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }
}
