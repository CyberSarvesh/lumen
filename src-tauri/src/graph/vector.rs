//! Vector search over the concept graph (an experiment on `try/vector-search`).
//!
//! Each `Concept` may carry an `embedding`. A Relate vector index makes the
//! nearest ideas by meaning one call away, and the graph says which of those
//! the learner's map already links: the ones it does not are hidden bridges.

use crate::graph::{val_f64, val_str, GraphStore};
use anyhow::{anyhow, Result};
use relate::Value;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const VECTOR_INDEX: &str = "concept_embeddings";

/// Embeddings of the sample ideas, made once by `lumen-cli embed`, so similar-idea
/// search works with no key and no network.
pub const EMBEDDINGS_JSON: &str = include_str!("../../../data/embeddings.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimilarIdea {
    pub id: String,
    pub name: String,
    pub subject: String,
    /// Relate's rebounded cosine similarity, 0 to 1.
    pub score: f64,
    /// Whether the map already ties the two ideas together directly.
    pub linked: bool,
    /// Links between the two ideas on the map, or none if not joined within four.
    pub hops: Option<i64>,
}

fn vec_value(v: &[f32]) -> Value {
    Value::List(std::sync::Arc::new(v.iter().map(|x| Value::Float(*x as f64)).collect()))
}

impl GraphStore {
    /// Create the vector index for `dims`-long embeddings if it is not there.
    pub fn ensure_vector_index(&self, dims: usize) -> Result<()> {
        let have = self.query("SHOW INDEXES")?;
        if have.rows.iter().any(|r| r.iter().any(|c| val_str(c) == VECTOR_INDEX)) {
            return Ok(());
        }
        self.query(&format!(
            "CREATE VECTOR INDEX {VECTOR_INDEX} FOR (c:Concept) ON (c.embedding) \
             OPTIONS {{indexConfig: {{`vector.dimensions`: {dims}, `vector.similarity_function`: 'cosine'}}}}"
        ))?;
        Ok(())
    }

    /// Store an embedding on a concept. Returns false if there is no such concept.
    pub fn set_embedding(&self, concept_id: &str, embedding: &[f32]) -> Result<bool> {
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), Value::String(concept_id.into()));
        p.insert("e".to_string(), vec_value(embedding));
        let r = self.query_params("MATCH (c:Concept {id: $id}) SET c.embedding = $e RETURN c.id", p)?;
        Ok(!r.rows.is_empty())
    }

    /// How many concepts have an embedding.
    pub fn embedded_count(&self) -> Result<usize> {
        let r = self.query("MATCH (c:Concept) WHERE c.embedding IS NOT NULL RETURN count(c)")?;
        Ok(r.rows.first().map(|row| crate::graph::val_i64(&row[0]).max(0) as usize).unwrap_or(0))
    }

    /// `(id, text to embed)` for every concept, in a stable order.
    pub fn concept_texts(&self) -> Result<Vec<(String, String)>> {
        let r = self.query("MATCH (c:Concept) RETURN c.id, c.name, c.subject, c.description ORDER BY c.id")?;
        Ok(r.rows
            .iter()
            .map(|row| {
                (
                    val_str(&row[0]),
                    format!("{} ({}): {}", val_str(&row[1]), val_str(&row[2]), val_str(&row[3])),
                )
            })
            .collect())
    }

    /// Give every concept in `json` that has none its embedding, and make sure the index exists.
    /// Returns how many were set. Concepts the learner added later simply have none.
    pub fn apply_embeddings_json(&self, json: &str) -> Result<usize> {
        let doc: serde_json::Value = serde_json::from_str(json)?;
        let dims = doc.get("dims").and_then(|d| d.as_u64()).unwrap_or(0) as usize;
        let Some(vectors) = doc.get("vectors").and_then(|v| v.as_object()) else { return Ok(0) };
        if dims == 0 || vectors.is_empty() {
            return Ok(0);
        }
        self.ensure_vector_index(dims)?;
        let missing = self.query("MATCH (c:Concept) WHERE c.embedding IS NULL RETURN c.id")?;
        let mut set = 0;
        for row in &missing.rows {
            let id = val_str(&row[0]);
            let Some(v) = vectors.get(&id).and_then(|v| v.as_array()) else { continue };
            let v: Vec<f32> = v.iter().filter_map(|x| x.as_f64().map(|f| f as f32)).collect();
            if v.len() == dims && self.set_embedding(&id, &v)? {
                set += 1;
            }
        }
        Ok(set)
    }

    /// The `k` ideas closest in meaning to `concept_id`. With `other_subjects_only`, ideas from the
    /// same subject are left out, which is where the surprising connections are. Each hit says how
    /// many links away it is on the map (`hops`, none if not joined within four), so ideas the map
    /// does not already tie together stand out.
    pub fn similar_ideas(&self, concept_id: &str, k: usize, other_subjects_only: bool) -> Result<Vec<SimilarIdea>> {
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), Value::String(concept_id.into()));
        let me = self.query_params("MATCH (c:Concept {id: $id}) RETURN c.embedding", p.clone())?;
        let Some(row) = me.rows.first() else {
            return Err(anyhow!("Concept '{}' not found", concept_id));
        };
        if !matches!(row[0], Value::List(_)) {
            return Err(anyhow!("Concept '{}' has no embedding yet", concept_id));
        }
        // Ask the index for a wide pool, then filter: the pool is small and the search is exact.
        p.insert("pool".to_string(), Value::Int(40));
        p.insert("q".to_string(), row[0].clone());
        p.insert("same".to_string(), Value::Bool(!other_subjects_only));
        p.insert("k".to_string(), Value::Int(k as i64));
        let res = self.query_params(
            &format!(
                "MATCH (c:Concept {{id: $id}}) \
                 CALL db.index.vector.queryNodes('{VECTOR_INDEX}', $pool, $q) YIELD node, score \
                 WHERE node.id <> $id AND ($same OR node.subject <> c.subject) \
                 WITH c, node, score ORDER BY score DESC LIMIT $k \
                 OPTIONAL MATCH p = shortestPath((c)-[*..4]-(node)) \
                 RETURN node.id, node.name, node.subject, score, length(p) AS hops \
                 ORDER BY score DESC"
            ),
            p,
        )?;
        Ok(res
            .rows
            .iter()
            .map(|r| {
                let hops = match &r[4] {
                    Value::Int(n) => Some(*n),
                    _ => None,
                };
                SimilarIdea {
                    id: val_str(&r[0]),
                    name: val_str(&r[1]),
                    subject: val_str(&r[2]),
                    score: val_f64(&r[3]),
                    linked: hops == Some(1),
                    hops,
                }
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.execute_cypher_script(crate::graph::SEED_CYPHER).unwrap();
        s
    }

    #[test]
    fn nearest_ideas_by_meaning_say_which_are_already_linked() {
        let s = store();
        s.ensure_vector_index(3).unwrap();
        s.ensure_vector_index(3).unwrap(); // idempotent
        // Slope-like ideas point one way, the rest another.
        for (id, v) in [
            ("derivative", [1.0, 0.0, 0.0]),
            ("tangent-line", [0.95, 0.05, 0.0]),
            ("velocity", [0.9, 0.1, 0.0]),
            ("gradient-descent", [0.2, 0.9, 0.0]),
            ("optimization", [0.0, 1.0, 0.0]),
        ] {
            assert!(s.set_embedding(id, &v).unwrap(), "{id}");
        }
        assert!(!s.set_embedding("no-such-idea", &[1.0, 0.0, 0.0]).unwrap());
        assert_eq!(s.embedded_count().unwrap(), 5);

        let near = s.similar_ideas("derivative", 2, false).unwrap();
        let ids: Vec<&str> = near.iter().map(|n| n.id.as_str()).collect();
        assert_eq!(ids, ["tangent-line", "velocity"], "{near:?}");
        assert!(near[0].score >= near[1].score && near[0].score > 0.99);
        // Derivative and Tangent Line are tied in the seed graph; check the flag against the graph itself.
        let linked_in_graph = s
            .query("MATCH (a:Concept {id:'derivative'})-[r]-(b:Concept {id:'tangent-line'}) RETURN count(r)")
            .unwrap();
        assert_eq!(near[0].linked, crate::graph::val_i64(&linked_in_graph.rows[0][0]) > 0);

        assert!(s.similar_ideas("derivative", 2, false).unwrap().iter().all(|n| n.id != "derivative"));
        // Other subjects only: Velocity (physics) stays, Tangent Line (maths) goes.
        let other = s.similar_ideas("derivative", 5, true).unwrap();
        assert!(other.iter().all(|n| n.subject != "maths"), "{other:?}");
        assert_eq!(other[0].id, "velocity");
        assert!(other[0].hops.is_some());
        assert!(s.similar_ideas("limit", 2, false).is_err(), "no embedding yet is an error, not an empty answer");
    }
}
