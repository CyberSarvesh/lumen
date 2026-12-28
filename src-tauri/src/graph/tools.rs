use crate::graph::fading::{self, SET_MEMORY};
use crate::graph::types::*;
use crate::graph::{v_list, v_str, val_bool, val_f64, val_i64, val_str, val_str_list, GraphStore, TracedConn};
use anyhow::{anyhow, Result};
use chrono::{Duration, Utc};
use relate::Value;
use std::collections::{BTreeMap, HashSet};
use uuid::Uuid;

fn today_iso() -> String {
    Utc::now().format("%Y-%m-%d").to_string()
}

fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

fn is_due(next_review: &str) -> bool {
    if next_review.is_empty() {
        return false;
    }
    next_review <= today_iso().as_str()
}

impl GraphStore {
    /// Return the complete graph for visualization and sidebar navigation.
    pub fn get_full_graph(&self, subject_filter: Option<&str>) -> Result<FullGraphResponse> {
        let mut params = BTreeMap::new();
        let concept_cypher = if let Some(subj) = subject_filter {
            params.insert("subject".to_string(), v_str(subj));
            "MATCH (c:Concept {subject: $subject})
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             RETURN c.id, c.name, c.subject, c.description, c.mastery, c.confidence,
                    c.importance, c.last_reviewed, c.next_review, count(DISTINCT m) AS m_count, c.origin,
                    coalesce(c.learned, c.mastery), coalesce(c.stability, 0.0)
             ORDER BY c.subject, c.name"
        } else {
            "MATCH (c:Concept)
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             RETURN c.id, c.name, c.subject, c.description, c.mastery, c.confidence,
                    c.importance, c.last_reviewed, c.next_review, count(DISTINCT m) AS m_count, c.origin,
                    coalesce(c.learned, c.mastery), coalesce(c.stability, 0.0)
             ORDER BY c.subject, c.name"
        };

        let c_res = self.query_params(concept_cypher, params)?;
        let mut concept_ids = HashSet::new();
        let mut concepts = Vec::with_capacity(c_res.rows.len());
        for row in &c_res.rows {
            let id = val_str(&row[0]);
            concept_ids.insert(id);
            concepts.push(concept_from_row(row));
        }

        let m_res = self.query(
            "MATCH (c:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception)
             RETURN m.id, c.id, c.name, m.statement, m.first_seen, m.resolved
             ORDER BY m.first_seen DESC",
        )?;
        let mut misconceptions = Vec::new();
        for row in &m_res.rows {
            let cid = val_str(&row[1]);
            if subject_filter.is_some() && !concept_ids.contains(&cid) {
                continue;
            }
            misconceptions.push(MisconceptionNode {
                id: val_str(&row[0]),
                concept_id: cid,
                concept_name: val_str(&row[2]),
                statement: val_str(&row[3]),
                first_seen: val_str(&row[4]),
                resolved: val_bool(&row[5]),
            });
        }

        let e_res = self.query(
            "MATCH (a:Concept)-[r:PREREQUISITE_OF|PART_OF|RELATED_TO|APPLIES_TO|CONTRASTS_WITH]->(b:Concept)
             RETURN a.id, b.id, type(r)",
        )?;
        let mut edges = Vec::new();
        for (idx, row) in e_res.rows.iter().enumerate() {
            let src = val_str(&row[0]);
            let dst = val_str(&row[1]);
            if subject_filter.is_some()
                && (!concept_ids.contains(&src) || !concept_ids.contains(&dst))
            {
                continue;
            }
            let etype = val_str(&row[2]);
            edges.push(GraphEdge {
                id: format!("e-{}-{}-{}-{}", src, etype, dst, idx),
                source: src,
                target: dst,
                edge_type: etype,
            });
        }

        let s_res = self.query(
            "MATCH (s:Session)
             OPTIONAL MATCH (s)-[:COVERED]->(c:Concept)
             RETURN s.id, s.started_at, s.ended_at, s.summary, collect(DISTINCT c.id)
             ORDER BY s.started_at DESC",
        )?;
        let mut sessions = Vec::new();
        for row in &s_res.rows {
            sessions.push(SessionNode {
                id: val_str(&row[0]),
                started_at: val_str(&row[1]),
                ended_at: val_str(&row[2]),
                summary: val_str(&row[3]),
                concepts: val_str_list(&row[4]),
            });
        }

        Ok(FullGraphResponse {
            concepts,
            misconceptions,
            edges,
            sessions,
            store_path: self.store_path_string(),
        })
    }

    /// `get_subgraph(concept_id, depth)` — nodes and edges around a concept.
    pub fn get_subgraph(&self, concept_id: &str, depth: usize) -> Result<SubgraphResponse> {
        let d = depth.clamp(1, 3);
        let mut params = BTreeMap::new();
        params.insert("id".to_string(), v_str(concept_id));

        let cypher = format!(
            "MATCH (center:Concept {{id: $id}})
             OPTIONAL MATCH (center)-[:PREREQUISITE_OF|PART_OF|RELATED_TO|APPLIES_TO|CONTRASTS_WITH*1..{d}]-(n:Concept)
             WITH collect(DISTINCT center) + collect(DISTINCT n) AS all_nodes
             UNWIND all_nodes AS c
             WITH DISTINCT c
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {{resolved: false}})
             RETURN c.id, c.name, c.subject, c.description, c.mastery, c.confidence,
                    c.importance, c.last_reviewed, c.next_review, count(DISTINCT m), c.origin,
                    coalesce(c.learned, c.mastery), coalesce(c.stability, 0.0)"
        );
        let c_res = self.query_params(&cypher, params)?;
        let mut ids = HashSet::new();
        let mut concepts = Vec::new();
        for row in &c_res.rows {
            let id = val_str(&row[0]);
            if id.is_empty() {
                continue;
            }
            ids.insert(id);
            concepts.push(concept_from_row(row));
        }

        if concepts.is_empty() {
            return Err(anyhow!("Concept '{}' not found in Relate store", concept_id));
        }

        let id_list: Vec<Value> = ids.iter().map(|s| v_str(s.as_str())).collect();
        let mut e_params = BTreeMap::new();
        e_params.insert("ids".to_string(), v_list(id_list.clone()));
        let e_res = self.query_params(
            "MATCH (a:Concept)-[r:PREREQUISITE_OF|PART_OF|RELATED_TO|APPLIES_TO|CONTRASTS_WITH]->(b:Concept)
             WHERE a.id IN $ids AND b.id IN $ids
             RETURN a.id, b.id, type(r)",
            e_params,
        )?;
        let mut edges = Vec::new();
        for (idx, row) in e_res.rows.iter().enumerate() {
            let src = val_str(&row[0]);
            let dst = val_str(&row[1]);
            let etype = val_str(&row[2]);
            edges.push(GraphEdge {
                id: format!("sub-{}-{}-{}-{}", src, etype, dst, idx),
                source: src,
                target: dst,
                edge_type: etype,
            });
        }

        let mut m_params = BTreeMap::new();
        m_params.insert("ids".to_string(), v_list(id_list));
        let m_res = self.query_params(
            "MATCH (c:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception)
             WHERE c.id IN $ids
             RETURN m.id, c.id, c.name, m.statement, m.first_seen, m.resolved",
            m_params,
        )?;
        let mut misconceptions = Vec::new();
        for row in &m_res.rows {
            misconceptions.push(MisconceptionNode {
                id: val_str(&row[0]),
                concept_id: val_str(&row[1]),
                concept_name: val_str(&row[2]),
                statement: val_str(&row[3]),
                first_seen: val_str(&row[4]),
                resolved: val_bool(&row[5]),
            });
        }

        Ok(SubgraphResponse {
            center: concept_id.to_string(),
            depth: d,
            concepts,
            misconceptions,
            edges,
        })
    }

    /// `learning_path(target_id)` — ordered unmastered prerequisites on the path to target.
    pub fn learning_path(&self, target_id: &str) -> Result<LearningPathResponse> {
        let mut t_params = BTreeMap::new();
        t_params.insert("target".to_string(), v_str(target_id));
        let t_res = self.query_params(
            "MATCH (t:Concept {id: $target}) RETURN t.id, t.name, t.mastery",
            t_params.clone(),
        )?;
        if t_res.rows.is_empty() {
            return Err(anyhow!("Target concept '{}' not found", target_id));
        }
        let target_name = val_str(&t_res.rows[0][1]);
        let target_mastery = val_f64(&t_res.rows[0][2]);

        let p_res = self.query_params(
            "MATCH path = (c:Concept)-[:PREREQUISITE_OF*1..5]->(t:Concept {id: $target})
             WHERE c.mastery < 0.6
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             RETURN c.id, c.name, c.subject, c.mastery, min(length(path)) AS distance,
                    collect(DISTINCT m.statement) AS misconceptions
             ORDER BY distance DESC, c.mastery ASC",
            t_params,
        )?;

        let mut steps = Vec::new();
        let mut highlighted_node_ids = Vec::new();
        for row in &p_res.rows {
            let id = val_str(&row[0]);
            highlighted_node_ids.push(id.clone());
            steps.push(LearningPathStep {
                id,
                name: val_str(&row[1]),
                subject: val_str(&row[2]),
                mastery: val_f64(&row[3]),
                distance: val_i64(&row[4]),
                unresolved_misconceptions: val_str_list(&row[5]),
            });
        }
        highlighted_node_ids.push(target_id.to_string());

        let id_vals: Vec<Value> = highlighted_node_ids
            .iter()
            .map(|s| v_str(s.as_str()))
            .collect();
        let mut e_params = BTreeMap::new();
        e_params.insert("ids".to_string(), v_list(id_vals));
        let e_res = self.query_params(
            "MATCH (a:Concept)-[:PREREQUISITE_OF]->(b:Concept)
             WHERE a.id IN $ids AND b.id IN $ids
             RETURN a.id, b.id",
            e_params,
        )?;
        let highlighted_edges = e_res
            .rows
            .iter()
            .map(|r| (val_str(&r[0]), val_str(&r[1])))
            .collect();

        Ok(LearningPathResponse {
            target_id: target_id.to_string(),
            target_name,
            target_mastery,
            steps,
            highlighted_node_ids,
            highlighted_edges,
        })
    }

    /// `find_bridges(target_id)` — mastered concepts connected to target for analogies.
    pub fn find_bridges(&self, target_id: &str) -> Result<Vec<BridgeConcept>> {
        let mut params = BTreeMap::new();
        params.insert("target".to_string(), v_str(target_id));
        let res = self.query_params(
            "MATCH (known:Concept)-[r:APPLIES_TO|RELATED_TO|PREREQUISITE_OF]-(new:Concept {id: $target})
             WHERE known.mastery >= 0.7 AND known.id <> $target
             RETURN DISTINCT known.id, known.name, known.subject, known.mastery, type(r)
             ORDER BY known.mastery DESC",
            params,
        )?;
        let mut bridges = Vec::new();
        let mut seen = HashSet::new();
        for row in &res.rows {
            let id = val_str(&row[0]);
            if seen.insert(id.clone()) {
                bridges.push(BridgeConcept {
                    id,
                    name: val_str(&row[1]),
                    subject: val_str(&row[2]),
                    mastery: val_f64(&row[3]),
                    relation: val_str(&row[4]),
                });
            }
        }
        Ok(bridges)
    }

    /// `blocking_misconceptions(target_id?)` — unresolved misconceptions and downstream blocked concepts.
    pub fn blocking_misconceptions(
        &self,
        target_id: Option<&str>,
    ) -> Result<Vec<BlockingMisconception>> {
        let mut params = BTreeMap::new();
        let cypher = if let Some(tid) = target_id {
            params.insert("target".to_string(), v_str(tid));
            "MATCH (root:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             WHERE root.id = $target
                OR EXISTS { MATCH (root)-[:PREREQUISITE_OF*1..5]->(:Concept {id: $target}) }
             OPTIONAL MATCH (root)-[:PREREQUISITE_OF*1..4]->(blocked:Concept)
             RETURN m.id, m.statement, root.id, root.name, collect(DISTINCT blocked.name)"
        } else {
            "MATCH (root:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             OPTIONAL MATCH (root)-[:PREREQUISITE_OF*1..4]->(blocked:Concept)
             RETURN m.id, m.statement, root.id, root.name, collect(DISTINCT blocked.name)"
        };

        let res = self.query_params(cypher, params)?;
        let mut out = Vec::new();
        for row in &res.rows {
            out.push(BlockingMisconception {
                id: val_str(&row[0]),
                statement: val_str(&row[1]),
                root_concept_id: val_str(&row[2]),
                root_concept_name: val_str(&row[3]),
                blocked_concepts: val_str_list(&row[4]),
            });
        }
        Ok(out)
    }

    /// `update_mastery(concept_id, delta, evidence)` — transactional mastery update.
    pub fn update_mastery(
        &self,
        concept_id: &str,
        delta: f64,
        evidence: &str,
    ) -> Result<ConceptNode> {
        self.with_transaction(|conn| Ok(tx_update_mastery(conn, concept_id, delta, evidence, "tutor")?.0))
    }

    /// `record_misconception(concept_id, statement)` — creates or links a Misconception node.
    pub fn record_misconception(
        &self,
        concept_id: &str,
        statement: &str,
    ) -> Result<MisconceptionNode> {
        self.with_transaction(|conn| tx_record_misconception(conn, concept_id, statement))
    }

    /// Assessor write: record the misconception (if any), the Check node and the
    /// mastery update inside ONE Relate transaction, so either all of it commits
    /// or none of it does.
    ///
    /// `correct == None` means the answer could not be graded automatically: the
    /// Check is still logged (with `graded: false`) but mastery is left unchanged
    /// and no misconception is recorded.
    pub fn assess_check(
        &self,
        concept_id: &str,
        prompt: &str,
        kind: &str,
        answer: &str,
        correct: Option<bool>,
        misconception_hint: Option<&str>,
        mastery_delta: f64,
        evidence: &str,
        reflection: &CheckReflection,
    ) -> Result<AssessedCheck> {
        self.with_transaction(|conn| {
            let misconception = match (correct, misconception_hint.map(str::trim)) {
                (Some(false), Some(hint)) if !hint.is_empty() => {
                    Some(tx_record_misconception(conn, concept_id, hint)?)
                }
                _ => None,
            };
            let check = tx_log_check(
                conn,
                concept_id,
                prompt,
                kind,
                answer,
                correct,
                misconception.as_ref().map(|m| m.id.as_str()),
            )?;
            if reflection.confidence.is_some() || reflection.reasoning.is_some() || reflection.via.is_some() {
                let mut p = BTreeMap::new();
                p.insert("id".to_string(), v_str(check.id.as_str()));
                p.insert(
                    "confidence".to_string(),
                    reflection.confidence.map(Value::Float).unwrap_or(Value::Null),
                );
                p.insert(
                    "reasoning".to_string(),
                    reflection.reasoning.as_deref().map(v_str).unwrap_or(Value::Null),
                );
                p.insert("via".to_string(), reflection.via.as_deref().map(v_str).unwrap_or(Value::Null));
                conn.traced_with_params(
                    "MATCH (k:Check {id: $id}) SET k.confidence = $confidence, k.reasoning = $reasoning, k.via = $via",
                    p,
                )
                .map_err(|e| anyhow!("{}", e))?;
            }
            let (concept, change) = if correct.is_some() {
                let source = match kind {
                    "review" => "review",
                    "explain" => "explain",
                    "outside" => "outside",
                    _ => "check",
                };
                tx_update_mastery(conn, concept_id, mastery_delta, evidence, source)?
            } else {
                (tx_read_concept(conn, concept_id)?, 0.0)
            };
            Ok(AssessedCheck {
                check,
                misconception,
                concept,
                change,
            })
        })
    }

    /// `resolve_misconception(misconception_id, evidence)` — marks resolved = true.
    pub fn resolve_misconception(
        &self,
        misconception_id: &str,
        evidence: &str,
    ) -> Result<MisconceptionNode> {
        let mid = misconception_id.to_string();
        let ev = evidence.to_string();
        let now = now_iso();

        self.with_transaction(|conn| {
            let mut p = BTreeMap::new();
            p.insert("mid".to_string(), v_str(mid.as_str()));
            p.insert("evidence".to_string(), v_str(ev.as_str()));
            p.insert("resolved_at".to_string(), v_str(now.as_str()));

            let res = conn
                .traced_with_params(
                    "MATCH (c:Concept)-[:HAS_MISCONCEPTION]->(m:Misconception {id: $mid})
                     SET m.resolved = true,
                         m.resolution_evidence = $evidence,
                         m.resolved_at = $resolved_at
                     RETURN m.id, c.id, c.name, m.statement, m.first_seen, m.resolved",
                    p,
                )
                .map_err(|e| anyhow!("{}", e))?;

            if res.rows.is_empty() {
                return Err(anyhow!("Misconception '{}' not found", mid));
            }
            let row = &res.rows[0];
            Ok(MisconceptionNode {
                id: val_str(&row[0]),
                concept_id: val_str(&row[1]),
                concept_name: val_str(&row[2]),
                statement: val_str(&row[3]),
                first_seen: val_str(&row[4]),
                resolved: val_bool(&row[5]),
            })
        })
    }

    /// `add_concept(...)` — grow the graph when new ideas come up.
    pub fn add_concept(
        &self,
        id: &str,
        name: &str,
        subject: &str,
        description: &str,
        mastery: f64,
        importance: f64,
    ) -> Result<ConceptNode> {
        let today = today_iso();
        let next_rev = (Utc::now() + Duration::days(3))
            .format("%Y-%m-%d")
            .to_string();
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), v_str(id));
        p.insert("name".to_string(), v_str(name));
        p.insert("subject".to_string(), v_str(subject));
        p.insert("description".to_string(), v_str(description));
        p.insert("mastery".to_string(), Value::Float(mastery.clamp(0.0, 1.0)));
        p.insert("confidence".to_string(), Value::Float(0.4));
        p.insert(
            "importance".to_string(),
            Value::Float(importance.clamp(0.1, 1.0)),
        );
        p.insert("last_reviewed".to_string(), v_str(today.as_str()));
        p.insert("next_review".to_string(), v_str(next_rev.as_str()));

        // An idea that is already there (by id or name) is returned untouched:
        // writing over it would throw away what was learned.
        let known = self.get_full_graph(None)?.concepts;
        if let Some(c) = known.into_iter().find(|c| c.id == id || c.name.eq_ignore_ascii_case(name)) {
            return Ok(c);
        }
        self.query_params(
            "CREATE (c:Concept {id: $id, name: $name, subject: $subject,
                 description: $description, mastery: $mastery, confidence: $confidence,
                 importance: $importance, last_reviewed: $last_reviewed,
                 next_review: $next_review, origin: 'learner'})",
            p,
        )?;

        Ok(ConceptNode {
            id: id.to_string(),
            name: name.to_string(),
            subject: subject.to_string(),
            description: description.to_string(),
            mastery: mastery.clamp(0.0, 1.0),
            confidence: 0.4,
            importance: importance.clamp(0.1, 1.0),
            last_reviewed: today,
            due_for_review: is_due(&next_rev),
            next_review: next_rev,
            unresolved_misconception_count: 0,
            learner_added: true,
            learned: mastery.clamp(0.0, 1.0),
            stability: fading::first_stability(mastery),
        })
    }

    /// A learner adds an idea from their notes: a `[[link]]` that isn't on the map
    /// yet. Unlike `add_concept`, this never touches an idea that already exists
    /// (MERGE would reset its mastery): a name already on the map is refused, and
    /// the id is made unique. It starts faint, resting on the ideas chosen.
    pub fn add_learner_concept(
        &self,
        name: &str,
        subject: &str,
        description: &str,
        rests_on: &[String],
    ) -> Result<(ConceptNode, Vec<GraphEdge>)> {
        let name = name.trim();
        if name.chars().filter(|c| c.is_alphanumeric()).count() < 2 {
            return Err(anyhow!("An idea needs a name"));
        }
        if !crate::graph::packs::SUBJECTS.contains(&subject) {
            return Err(anyhow!("Unknown subject '{}'", subject));
        }
        let graph = self.get_full_graph(None)?;
        if let Some(c) = graph.concepts.iter().find(|c| c.name.eq_ignore_ascii_case(name)) {
            return Err(anyhow!("{} is already on your map", c.name));
        }
        for r in rests_on {
            if !graph.concepts.iter().any(|c| &c.id == r) {
                return Err(anyhow!("No idea '{}' on your map to rest on", r));
            }
        }
        let base: String = {
            let mut s = String::new();
            for ch in name.to_lowercase().chars() {
                if ch.is_ascii_alphanumeric() {
                    s.push(ch);
                } else if !s.ends_with('-') && !s.is_empty() {
                    s.push('-');
                }
            }
            let s = s.trim_end_matches('-').to_string();
            if s.is_empty() { "idea".to_string() } else { s }
        };
        let id = (1..1000)
            .map(|i| if i == 1 { base.clone() } else { format!("{base}-{i}") })
            .find(|id| !graph.concepts.iter().any(|c| &c.id == id))
            .ok_or_else(|| anyhow!("Too many ideas named '{}'", name))?;
        let description = if description.trim().is_empty() {
            format!("{name}, added from your notes.")
        } else {
            description.trim().to_string()
        };
        let mut concept = self.add_concept(&id, name, subject, &description, 0.05, 0.5)?;
        // New to you: you can't yet feel sure of it either.
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), v_str(&id));
        // Marked as theirs, so it is theirs to take back off the map.
        self.query_params("MATCH (c:Concept {id: $id}) SET c.confidence = 0.1", p)?;
        concept.confidence = 0.1;
        concept.learner_added = true;
        let mut edges = Vec::new();
        for r in rests_on {
            edges.push(self.add_edge(r, "PREREQUISITE_OF", &id)?);
        }
        Ok((concept, edges))
    }

    /// Take an idea the learner added back off the map, with its history
    /// (checks, mastery points, misconceptions). Seeded ideas are never removed,
    /// and neither is one that other ideas now rest on: that would quietly cut
    /// their path. Returns the removed idea's name.
    pub fn remove_learner_concept(&self, concept_id: &str) -> Result<String> {
        self.with_transaction(|conn| {
            let c = tx_read_concept(conn, concept_id)?;
            if !c.learner_added {
                return Err(anyhow!("Only ideas added as you learn can be removed; {} came with your map", c.name));
            }
            let mut p = BTreeMap::new();
            p.insert("id".to_string(), v_str(concept_id));
            let held = conn
                .traced_with_params(
                    "MATCH (c:Concept {id: $id})-[:PREREQUISITE_OF]->(d:Concept) RETURN d.name ORDER BY d.name",
                    p.clone(),
                )
                .map_err(|e| anyhow!("{}", e))?;
            if !held.rows.is_empty() {
                let names: Vec<String> = held.rows.iter().map(|r| val_str(&r[0])).collect();
                return Err(anyhow!("{} now rests on {}, so it stays", names.join(", "), c.name));
            }
            for q in [
                "MATCH (x:MasteryPoint)-[:OF]->(c:Concept {id: $id}) DETACH DELETE x",
                "MATCH (k:Check)-[:TESTED]->(c:Concept {id: $id}) DETACH DELETE k",
                "MATCH (c:Concept {id: $id})-[:HAS_MISCONCEPTION]->(m:Misconception) DETACH DELETE m",
                "MATCH (c:Concept {id: $id}) DETACH DELETE c",
            ] {
                conn.traced_with_params(q, p.clone()).map_err(|e| anyhow!("{}", e))?;
            }
            Ok(c.name.clone())
        })
    }

    /// `add_edge(from, edge_type, to)` — connect two concepts.
    pub fn add_edge(&self, from: &str, edge_type: &str, to: &str) -> Result<GraphEdge> {
        let allowed = [
            "PREREQUISITE_OF",
            "PART_OF",
            "RELATED_TO",
            "APPLIES_TO",
            "CONTRASTS_WITH",
        ];
        let et = edge_type.to_uppercase();
        if !allowed.contains(&et.as_str()) {
            return Err(anyhow!(
                "Invalid edge type '{}'. Allowed: {}",
                edge_type,
                allowed.join(", ")
            ));
        }

        let mut p = BTreeMap::new();
        p.insert("from".to_string(), v_str(from));
        p.insert("to".to_string(), v_str(to));
        let cypher = format!(
            "MATCH (a:Concept {{id: $from}}), (b:Concept {{id: $to}})
             MERGE (a)-[r:{et}]->(b)
             RETURN a.id, b.id"
        );
        let res = self.query_params(&cypher, p)?;
        if res.rows.is_empty() {
            return Err(anyhow!(
                "Could not create {} edge: concept '{}' or '{}' not found",
                et,
                from,
                to
            ));
        }
        Ok(GraphEdge {
            id: format!("e-{}-{}-{}", from, et, to),
            source: from.to_string(),
            target: to.to_string(),
            edge_type: et,
        })
    }

    /// `log_check(concept_id, prompt, kind, answer, correct, misconception_id?)`
    pub fn log_check(
        &self,
        concept_id: &str,
        prompt: &str,
        kind: &str,
        answer: &str,
        correct: bool,
        misconception_id: Option<&str>,
    ) -> Result<CheckNode> {
        self.with_transaction(|conn| {
            tx_log_check(
                conn,
                concept_id,
                prompt,
                kind,
                answer,
                Some(correct),
                misconception_id,
            )
        })
    }

    /// `suggest_next()` — next best concepts based on mastery, prerequisites, misconceptions, and review dates.
    pub fn suggest_next(&self) -> Result<Vec<SuggestedConcept>> {
        let res = self.query(
            "MATCH (c:Concept)
             WHERE c.mastery < 0.75
             OPTIONAL MATCH (pre:Concept)-[:PREREQUISITE_OF]->(c)
             WITH c,
                  count(pre) AS total_pre,
                  sum(CASE WHEN pre IS NOT NULL AND pre.mastery < 0.6 THEN 1 ELSE 0 END) AS weak_pre
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             WITH c, total_pre, weak_pre, count(DISTINCT m) AS open_misc
             RETURN c.id, c.name, c.subject, c.mastery, c.importance, c.next_review, weak_pre, open_misc
             ORDER BY open_misc DESC, weak_pre ASC, c.importance DESC, c.mastery ASC
             LIMIT 5",
        )?;

        let mut out = Vec::new();
        for row in &res.rows {
            let next_rev = val_str(&row[5]);
            let weak_pre = val_i64(&row[6]);
            let open_misc = val_i64(&row[7]);
            let reason = if open_misc > 0 {
                format!(
                    "{} unresolved misconception(s) blocking downstream concepts",
                    open_misc
                )
            } else if weak_pre == 0 && is_due(&next_rev) {
                "Prerequisites mastered and due for review".to_string()
            } else if weak_pre == 0 {
                "All prerequisites mastered — ready to learn".to_string()
            } else {
                format!("High importance ({} weak prerequisite(s) to review first)", weak_pre)
            };

            out.push(SuggestedConcept {
                id: val_str(&row[0]),
                name: val_str(&row[1]),
                subject: val_str(&row[2]),
                mastery: val_f64(&row[3]),
                importance: val_f64(&row[4]),
                reason,
            });
        }
        Ok(out)
    }

    /// Detailed view of a single concept for the Graph View node inspector.
    pub fn get_concept_detail(&self, concept_id: &str) -> Result<ConceptDetail> {
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), v_str(concept_id));
        let c_res = self.query_params(
            "MATCH (c:Concept {id: $id})
             OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             RETURN c.id, c.name, c.subject, c.description, c.mastery, c.confidence,
                    c.importance, c.last_reviewed, c.next_review, count(DISTINCT m), c.origin,
                    coalesce(c.learned, c.mastery), coalesce(c.stability, 0.0)",
            p.clone(),
        )?;
        if c_res.rows.is_empty() {
            return Err(anyhow!("Concept '{}' not found", concept_id));
        }
        let row = &c_res.rows[0];
        let concept = concept_from_row(row);

        let m_res = self.query_params(
            "MATCH (c:Concept {id: $id})-[:HAS_MISCONCEPTION]->(m:Misconception)
             RETURN m.id, c.id, c.name, m.statement, m.first_seen, m.resolved
             ORDER BY m.first_seen DESC",
            p.clone(),
        )?;
        let misconceptions = m_res
            .rows
            .iter()
            .map(|r| MisconceptionNode {
                id: val_str(&r[0]),
                concept_id: val_str(&r[1]),
                concept_name: val_str(&r[2]),
                statement: val_str(&r[3]),
                first_seen: val_str(&r[4]),
                resolved: val_bool(&r[5]),
            })
            .collect();

        let k_res = self.query_params(
            "MATCH (k:Check)-[:TESTED]->(c:Concept {id: $id})
             RETURN k.id, c.id, k.prompt, k.kind, k.answer_given, k.correct, k.at, k.graded, k.via
             ORDER BY k.at DESC",
            p.clone(),
        )?;
        let checks = k_res
            .rows
            .iter()
            .map(|r| CheckNode {
                id: val_str(&r[0]),
                concept_id: val_str(&r[1]),
                prompt: val_str(&r[2]),
                kind: val_str(&r[3]),
                answer_given: val_str(&r[4]),
                correct: val_bool(&r[5]),
                at: val_str(&r[6]),
                // Checks written before `graded` existed were always graded.
                graded: !matches!(r[7], Value::Bool(false)),
                via: Some(val_str(&r[8])).filter(|v| !matches!(r[8], Value::Null) && !v.is_empty()),
            })
            .collect();

        let s_res = self.query_params(
            "MATCH (s:Session)-[:COVERED]->(c:Concept {id: $id})
             RETURN s.id, s.started_at, s.ended_at, s.summary
             ORDER BY s.started_at DESC",
            p.clone(),
        )?;
        let sessions = s_res
            .rows
            .iter()
            .map(|r| SessionNode {
                id: val_str(&r[0]),
                started_at: val_str(&r[1]),
                ended_at: val_str(&r[2]),
                summary: val_str(&r[3]),
                concepts: vec![concept_id.to_string()],
            })
            .collect();

        let pre_res = self.query_params(
            "MATCH (pre:Concept)-[:PREREQUISITE_OF]->(:Concept {id: $id}) RETURN pre.name",
            p.clone(),
        )?;
        let prerequisites = pre_res.rows.iter().map(|r| val_str(&r[0])).collect();

        let unl_res = self.query_params(
            "MATCH (:Concept {id: $id})-[:PREREQUISITE_OF]->(next:Concept) RETURN next.name",
            p.clone(),
        )?;
        let unlocks = unl_res.rows.iter().map(|r| val_str(&r[0])).collect();

        let comp_res = self.query_params(
            "MATCH (comp:Component)-[:TEACHES]->(:Concept {id: $id}) RETURN comp.id",
            p,
        )?;
        let components = comp_res.rows.iter().map(|r| val_str(&r[0])).collect();

        let bridges = self.find_bridges(concept_id)?;

        let history = self.mastery_history(Some(concept_id))?;

        Ok(ConceptDetail {
            concept,
            misconceptions,
            checks,
            sessions,
            prerequisites,
            unlocks,
            bridges,
            components,
            history,
        })
    }

    /// Recorded mastery changes, oldest first: for one concept, or for all.
    pub fn mastery_history(&self, concept_id: Option<&str>) -> Result<Vec<MasteryPoint>> {
        let ret = "RETURN p.concept_id, p.mastery, p.delta, p.at, p.source, p.evidence ORDER BY p.at";
        let res = match concept_id {
            Some(id) => {
                let mut p = BTreeMap::new();
                p.insert("id".to_string(), v_str(id));
                self.query_params(&format!("MATCH (p:MasteryPoint {{concept_id: $id}}) {ret}"), p)?
            }
            None => self.query(&format!("MATCH (p:MasteryPoint) {ret}"))?,
        };
        Ok(res.rows.iter().map(|r| point_from_row(r)).collect())
    }

    /// Register a component manifest into Relate. Reports missing concept IDs instead of silently creating them.
    pub fn register_component(
        &self,
        id: &str,
        title: &str,
        concepts: &[String],
    ) -> Result<ComponentRegistrationResult> {
        let mut p = BTreeMap::new();
        p.insert("id".to_string(), v_str(id));
        p.insert("title".to_string(), v_str(title));
        self.query_params(
            "MERGE (comp:Component {id: $id}) SET comp.title = $title",
            p,
        )?;

        let mut linked_concepts = Vec::new();
        let mut missing_concepts = Vec::new();

        for cid in concepts {
            let mut cp = BTreeMap::new();
            cp.insert("comp_id".to_string(), v_str(id));
            cp.insert("cid".to_string(), v_str(cid.as_str()));
            let res = self.query_params(
                "MATCH (comp:Component {id: $comp_id}), (c:Concept {id: $cid})
                 MERGE (comp)-[:TEACHES]->(c)
                 RETURN c.id",
                cp,
            )?;
            if res.rows.is_empty() {
                missing_concepts.push(cid.clone());
            } else {
                linked_concepts.push(cid.clone());
            }
        }

        Ok(ComponentRegistrationResult {
            component_id: id.to_string(),
            linked_concepts,
            missing_concepts,
        })
    }

    /// Save a session summary node and link `COVERED` edges to concepts.
    pub fn save_session_summary(
        &self,
        session_id: &str,
        started_at: &str,
        summary: &str,
        concept_ids: &[String],
    ) -> Result<SessionNode> {
        let sid = session_id.to_string();
        let started = started_at.to_string();
        let ended = now_iso();
        let sum = summary.to_string();
        let cids = concept_ids.to_vec();

        self.with_transaction(|conn| {
            let mut p = BTreeMap::new();
            p.insert("id".to_string(), v_str(sid.as_str()));
            p.insert("started_at".to_string(), v_str(started.as_str()));
            p.insert("ended_at".to_string(), v_str(ended.as_str()));
            p.insert("summary".to_string(), v_str(sum.as_str()));

            conn.traced_with_params(
                "MERGE (s:Session {id: $id})
                 SET s.started_at = $started_at,
                     s.ended_at = $ended_at,
                     s.summary = $summary",
                p,
            )
            .map_err(|e| anyhow!("{}", e))?;

            for cid in &cids {
                let mut ep = BTreeMap::new();
                ep.insert("sid".to_string(), v_str(sid.as_str()));
                ep.insert("cid".to_string(), v_str(cid.as_str()));
                conn.traced_with_params(
                    "MATCH (s:Session {id: $sid}), (c:Concept {id: $cid})
                     MERGE (s)-[:COVERED]->(c)",
                    ep,
                )
                .map_err(|e| anyhow!("{}", e))?;
            }

            Ok(SessionNode {
                id: sid.clone(),
                started_at: started.clone(),
                ended_at: ended.clone(),
                summary: sum.clone(),
                concepts: cids.clone(),
            })
        })
    }

    /// Recall context on app startup: last session + unresolved misconceptions + due concepts.
    pub fn get_startup_recall(&self) -> Result<StartupRecall> {
        let full = self.get_full_graph(None)?;
        let last_session = full.sessions.into_iter().next();
        let unresolved_misconceptions = self.blocking_misconceptions(None)?;
        let due_concepts = full
            .concepts
            .into_iter()
            .filter(|c| c.due_for_review)
            .take(5)
            .collect();

        Ok(StartupRecall {
            last_session,
            unresolved_misconceptions,
            due_concepts,
        })
    }
}

// ---------------------------------------------------------------------------
// Connection-level write helpers.
//
// Each runs on a connection that already has a transaction open, so the public
// tools can wrap one of them in `with_transaction`, and the Assessor can wrap
// several in a single transaction (see `GraphStore::assess_check`).
// ---------------------------------------------------------------------------

/// Columns: id, name, subject, description, mastery, confidence, importance,
/// last_reviewed, next_review, unresolved misconception count, origin,
/// learned, stability.
const CONCEPT_RETURN: &str = "WITH c
     OPTIONAL MATCH (c)-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
     RETURN c.id, c.name, c.subject, c.description, c.mastery, c.confidence,
            c.importance, c.last_reviewed, c.next_review, count(DISTINCT m), c.origin,
                    coalesce(c.learned, c.mastery), coalesce(c.stability, 0.0)";

fn concept_from_row(row: &[Value]) -> ConceptNode {
    let nr = val_str(&row[8]);
    ConceptNode {
        id: val_str(&row[0]),
        name: val_str(&row[1]),
        subject: val_str(&row[2]),
        description: val_str(&row[3]),
        mastery: val_f64(&row[4]),
        confidence: val_f64(&row[5]),
        importance: val_f64(&row[6]),
        last_reviewed: val_str(&row[7]),
        due_for_review: is_due(&nr),
        next_review: nr,
        unresolved_misconception_count: val_i64(&row[9]).max(0) as usize,
        learner_added: val_str(&row[10]) == "learner",
        learned: val_f64(&row[11]),
        stability: val_f64(&row[12]),
    }
}

pub(crate) fn tx_read_concept(conn: &mut relate::Connection, concept_id: &str) -> Result<ConceptNode> {
    let mut p = BTreeMap::new();
    p.insert("id".to_string(), v_str(concept_id));
    let res = conn
        .traced_with_params(&format!("MATCH (c:Concept {{id: $id}}) {CONCEPT_RETURN}"), p)
        .map_err(|e| anyhow!("{}", e))?;
    let row = res
        .rows
        .first()
        .ok_or_else(|| anyhow!("Concept '{}' not found", concept_id))?;
    Ok(concept_from_row(row))
}

/// Change mastery by `delta` (see `Memory::after`). Returns the idea and how far
/// it really moved, which is more than `delta` when a faded idea is recalled.
pub(crate) fn tx_update_mastery(
    conn: &mut relate::Connection,
    concept_id: &str,
    delta: f64,
    evidence: &str,
    source: &str,
) -> Result<(ConceptNode, f64)> {
    let mut p = BTreeMap::new();
    p.insert("id".to_string(), v_str(concept_id));
    let cur = conn
        .traced_with_params(
            "MATCH (c:Concept {id: $id}) RETURN c.confidence",
            p,
        )
        .map_err(|e| anyhow!("{}", e))?;
    if cur.rows.is_empty() {
        return Err(anyhow!("Concept '{}' not found", concept_id));
    }
    let day = fading::today();
    let before = fading::read_memory(conn, concept_id, day)?;
    let old_mastery = before.left(day);
    let memory = before.after(delta, day);
    let new_mastery = memory.left(day);
    let old_conf = val_f64(&cur.rows[0][0]);
    let new_conf = (old_conf + delta.abs() * 0.35).clamp(0.1, 1.0);
    let today = today_iso();
    let next_rev = memory.next_review();

    let mut up = BTreeMap::new();
    up.insert("id".to_string(), v_str(concept_id));
    memory.params(&mut up, day);
    up.insert("confidence".to_string(), Value::Float(new_conf));
    up.insert("last_reviewed".to_string(), v_str(today.as_str()));
    up.insert("next_review".to_string(), v_str(next_rev.as_str()));
    up.insert("evidence".to_string(), v_str(evidence));

    let res = conn
        .traced_with_params(
            &format!(
                "MATCH (c:Concept {{id: $id}})
                 SET {SET_MEMORY},
                     c.confidence = $confidence,
                     c.last_reviewed = $last_reviewed,
                     c.next_review = $next_review,
                     c.last_evidence = $evidence
                 {CONCEPT_RETURN}"
            ),
            up,
        )
        .map_err(|e| anyhow!("{}", e))?;
    let row = res
        .rows
        .first()
        .ok_or_else(|| anyhow!("Concept '{}' not found", concept_id))?;
    let concept = concept_from_row(row);

    // History: one point per change, in the same transaction, so the record of
    // how understanding moved can never disagree with the mastery itself.
    let mut hp = BTreeMap::new();
    hp.insert("id".to_string(), v_str(concept_id));
    hp.insert("mastery".to_string(), Value::Float(new_mastery));
    hp.insert("delta".to_string(), Value::Float(new_mastery - old_mastery));
    hp.insert("at".to_string(), v_str(now_iso().as_str()));
    hp.insert("source".to_string(), v_str(source));
    hp.insert("evidence".to_string(), v_str(evidence));
    conn.traced_with_params(
        "MATCH (c:Concept {id: $id})
         CREATE (p:MasteryPoint {
           concept_id: $id,
           mastery: $mastery,
           delta: $delta,
           at: $at,
           source: $source,
           evidence: $evidence
         })
         CREATE (p)-[:OF]->(c)",
        hp,
    )
    .map_err(|e| anyhow!("{}", e))?;
    Ok((concept, new_mastery - old_mastery))
}

fn point_from_row(r: &[Value]) -> MasteryPoint {
    MasteryPoint {
        concept_id: val_str(&r[0]),
        mastery: val_f64(&r[1]),
        delta: val_f64(&r[2]),
        at: val_str(&r[3]),
        source: val_str(&r[4]),
        evidence: val_str(&r[5]),
    }
}

pub(crate) fn tx_record_misconception(
    conn: &mut relate::Connection,
    concept_id: &str,
    statement: &str,
) -> Result<MisconceptionNode> {
    let stmt = statement.trim();
    let mut check_p = BTreeMap::new();
    check_p.insert("cid".to_string(), v_str(concept_id));
    let c_res = conn
        .traced_with_params("MATCH (c:Concept {id: $cid}) RETURN c.name", check_p)
        .map_err(|e| anyhow!("{}", e))?;
    if c_res.rows.is_empty() {
        return Err(anyhow!("Concept '{}' not found", concept_id));
    }
    let cname = val_str(&c_res.rows[0][0]);

    // Shown again before it was cleared: the same mix-up, not a second one.
    let same = conn
        .traced_with_params(
            "MATCH (c:Concept {id: $cid})-[:HAS_MISCONCEPTION]->(m:Misconception {resolved: false})
             WHERE m.statement = $statement
             RETURN m.id, m.first_seen",
            BTreeMap::from([("cid".to_string(), v_str(concept_id)), ("statement".to_string(), v_str(stmt))]),
        )
        .map_err(|e| anyhow!("{}", e))?;
    if let Some(row) = same.rows.first() {
        return Ok(MisconceptionNode {
            id: val_str(&row[0]),
            concept_id: concept_id.to_string(),
            concept_name: cname,
            statement: stmt.to_string(),
            first_seen: val_str(&row[1]),
            resolved: false,
        });
    }

    let mid = format!("misc-{}", &Uuid::new_v4().to_string()[..8]);
    let now = now_iso();
    let mut p = BTreeMap::new();
    p.insert("cid".to_string(), v_str(concept_id));
    p.insert("mid".to_string(), v_str(mid.as_str()));
    p.insert("statement".to_string(), v_str(stmt));
    p.insert("first_seen".to_string(), v_str(now.as_str()));

    conn.traced_with_params(
        "MATCH (c:Concept {id: $cid})
         CREATE (m:Misconception {
           id: $mid,
           statement: $statement,
           first_seen: $first_seen,
           resolved: false
         })
         CREATE (c)-[:HAS_MISCONCEPTION]->(m)",
        p,
    )
    .map_err(|e| anyhow!("{}", e))?;

    Ok(MisconceptionNode {
        id: mid,
        concept_id: concept_id.to_string(),
        concept_name: cname,
        statement: stmt.to_string(),
        first_seen: now,
        resolved: false,
    })
}

/// `correct == None` logs an ungraded check (`graded: false, correct: false`).
pub(crate) fn tx_log_check(
    conn: &mut relate::Connection,
    concept_id: &str,
    prompt: &str,
    kind: &str,
    answer: &str,
    correct: Option<bool>,
    misconception_id: Option<&str>,
) -> Result<CheckNode> {
    let check_id = format!("chk-{}", &Uuid::new_v4().to_string()[..8]);
    let now = now_iso();
    let mut p = BTreeMap::new();
    p.insert("cid".to_string(), v_str(concept_id));
    p.insert("id".to_string(), v_str(check_id.as_str()));
    p.insert("prompt".to_string(), v_str(prompt));
    p.insert("kind".to_string(), v_str(kind));
    p.insert("answer".to_string(), v_str(answer));
    p.insert("correct".to_string(), Value::Bool(correct.unwrap_or(false)));
    p.insert("graded".to_string(), Value::Bool(correct.is_some()));
    p.insert("at".to_string(), v_str(now.as_str()));

    let res = conn
        .traced_with_params(
            "MATCH (c:Concept {id: $cid})
             CREATE (k:Check {
               id: $id,
               prompt: $prompt,
               kind: $kind,
               answer_given: $answer,
               correct: $correct,
               graded: $graded,
               at: $at
             })
             CREATE (k)-[:TESTED]->(c)
             RETURN k.id",
            p,
        )
        .map_err(|e| anyhow!("{}", e))?;

    if res.rows.is_empty() {
        return Err(anyhow!("Concept '{}' not found for check", concept_id));
    }

    if let Some(mid) = misconception_id {
        let mut mp = BTreeMap::new();
        mp.insert("kid".to_string(), v_str(check_id.as_str()));
        mp.insert("mid".to_string(), v_str(mid));
        let linked = conn
            .traced_with_params(
                "MATCH (k:Check {id: $kid}), (m:Misconception {id: $mid})
                 CREATE (k)-[:REVEALED]->(m)
                 RETURN k.id",
                mp,
            )
            .map_err(|e| anyhow!("{}", e))?;
        if linked.rows.is_empty() {
            return Err(anyhow!("Misconception '{}' not found", mid));
        }
    }

    Ok(CheckNode {
        id: check_id,
        concept_id: concept_id.to_string(),
        prompt: prompt.to_string(),
        kind: kind.to_string(),
        answer_given: answer.to_string(),
        correct: correct.unwrap_or(false),
        at: now,
        graded: correct.is_some(),
        via: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seeded_memory_store() -> GraphStore {
        let store = GraphStore::open_memory().expect("open :memory:");
        let count = store.execute_cypher_script(crate::graph::SEED_CYPHER).expect("seed script");
        assert!(count > 100);
        store
    }

    #[test]
    fn test_full_graph_and_counts() {
        let store = seeded_memory_store();
        let full = store.get_full_graph(None).expect("get_full_graph");
        assert_eq!(full.concepts.len(), 48);
        assert_eq!(full.misconceptions.len(), 2);
        assert_eq!(full.sessions.len(), 3);
        assert!(full.edges.len() >= 70);
    }

    #[test]
    fn the_statements_a_tool_ran_are_kept_for_the_lesson_to_show() {
        let store = seeded_memory_store();

        let (path, traces) = crate::graph::tracing_queries(|| store.learning_path("gradient-descent"));
        assert!(path.is_ok());
        assert!(!traces.is_empty());
        assert!(traces.iter().all(|t| !t.write && t.error.is_none()));
        let t = traces.iter().find(|t| t.cypher.contains("PREREQUISITE_OF")).expect("a path query");
        assert!(!t.cypher.contains('\n') && !t.cypher.contains("  "), "whitespace is collapsed");
        assert_eq!(t.params.get("target").or(t.params.get("id")).map(|s| s.as_str()), Some("'gradient-descent'"));
        // A list parameter reads as a list, not as Rust debug text.
        let listy = traces.iter().find_map(|t| t.params.get("ids")).expect("a query with a list parameter");
        assert!(listy.starts_with("['") && !listy.contains("String("), "{listy}");

        // A write, in a transaction, is noted too and marked as a write.
        let (w, traces) = crate::graph::tracing_queries(|| store.update_mastery("derivative", 0.1, "test"));
        assert!(w.is_ok());
        assert!(traces.iter().any(|t| t.write && t.cypher.contains("MasteryPoint")));

        // Outside the wrapper nothing is kept, and a failing statement says why.
        assert!(store.learning_path("gradient-descent").is_ok());
        let (bad, traces) = crate::graph::tracing_queries(|| store.query("THIS IS NOT CYPHER"));
        assert!(bad.is_err());
        assert!(traces[0].error.is_some());
    }

    #[test]
    fn test_learning_path_for_gradient_descent() {
        let store = seeded_memory_store();
        let path = store
            .learning_path("gradient-descent")
            .expect("learning_path");
        assert_eq!(path.target_id, "gradient-descent");
        let ids: Vec<&str> = path.steps.iter().map(|s| s.id.as_str()).collect();
        assert!(ids.contains(&"derivative"), "Expected derivative on path: {:?}", ids);
        assert!(ids.contains(&"tangent-line"), "Expected tangent-line on path: {:?}", ids);
    }

    #[test]
    fn test_find_bridges_cross_subject() {
        let store = seeded_memory_store();
        let bridges = store.find_bridges("gradient-descent").expect("find_bridges");
        assert!(
            bridges.iter().any(|b| b.id == "potential-energy" && b.subject == "physics"),
            "Expected physics bridge potential-energy, got: {:?}",
            bridges
        );
    }

    #[test]
    fn test_blocking_misconceptions_impact() {
        let store = seeded_memory_store();
        let blocks = store
            .blocking_misconceptions(Some("gradient-descent"))
            .expect("blocking_misconceptions");
        assert!(
            blocks.iter().any(|b| b.root_concept_id == "derivative"
                && b.blocked_concepts.contains(&"Gradient Descent".to_string())),
            "Expected derivative misconception blocking Gradient Descent: {:?}",
            blocks
        );
    }

    #[test]
    fn test_update_mastery_and_misconception_lifecycle() {
        let store = seeded_memory_store();
        let updated = store
            .update_mastery("derivative", 0.35, "Correctly found tangent slope at x=1")
            .expect("update_mastery");
        assert!((updated.mastery - 0.67).abs() < 0.01);

        let misc = store
            .record_misconception("slope", "Confused rise and run")
            .expect("record_misconception");
        assert!(!misc.resolved);

        let resolved = store
            .resolve_misconception(&misc.id, "Explained delta y / delta x correctly")
            .expect("resolve_misconception");
        assert!(resolved.resolved);
    }

    #[test]
    fn test_add_concept_edge_and_log_check() {
        let store = seeded_memory_store();
        let c = store
            .add_concept("hessian", "Hessian Matrix", "maths", "Second-order partial derivatives", 0.1, 0.7)
            .expect("add_concept");
        assert_eq!(c.id, "hessian");

        let e = store
            .add_edge("partial-derivative", "PREREQUISITE_OF", "hessian")
            .expect("add_edge");
        assert_eq!(e.edge_type, "PREREQUISITE_OF");

        let chk = store
            .log_check("derivative", "What is f'(1) for x^2?", "numeric", "2", true, None)
            .expect("log_check");
        assert!(chk.correct);
    }

    #[test]
    fn learner_concepts_never_overwrite_and_rest_on_what_was_chosen() {
        let store = seeded_memory_store();
        let before = store.get_full_graph(None).unwrap();
        let deriv = before.concepts.iter().find(|c| c.id == "derivative").unwrap().clone();

        // A name already on the map is refused, whatever its case, and left alone.
        assert!(store.add_learner_concept(&deriv.name.to_uppercase(), "maths", "", &[]).is_err());
        let again = store.get_full_graph(None).unwrap();
        assert_eq!(again.concepts.iter().find(|c| c.id == "derivative").unwrap().mastery, deriv.mastery);

        let (c, edges) = store
            .add_learner_concept("Momentum (optimisers)", "ai", "", &["derivative".to_string()])
            .expect("add");
        assert_eq!(c.id, "momentum-optimisers");
        assert!(c.mastery < 0.1);
        assert!(c.confidence <= 0.1);
        assert_eq!(edges.len(), 1);
        assert_eq!((edges[0].source.as_str(), edges[0].target.as_str()), ("derivative", "momentum-optimisers"));

        let after = store.get_full_graph(None).unwrap();
        assert_eq!(after.concepts.len(), before.concepts.len() + 1);
        assert!(after.edges.iter().any(|e| e.source == "derivative" && e.target == "momentum-optimisers"));

        assert!(store.add_learner_concept("Nesterov", "ai", "", &["no-such-idea".to_string()]).is_err());
        assert!(store.add_learner_concept("Nesterov", "music", "", &[]).is_err());
    }

    #[test]
    fn only_learner_ideas_that_hold_nothing_up_can_be_removed() {
        let store = seeded_memory_store();
        let before = store.get_full_graph(None).unwrap();
        assert!(before.concepts.iter().all(|c| !c.learner_added));

        // Seeded ideas stay, whatever is asked.
        let err = store.remove_learner_concept("derivative").unwrap_err().to_string();
        assert!(err.contains("came with your map"), "{err}");

        let (a, _) = store.add_learner_concept("Adam Optimiser", "ai", "", &["derivative".to_string()]).unwrap();
        assert!(a.learner_added);
        assert!(store.get_full_graph(None).unwrap().concepts.iter().any(|c| c.id == a.id && c.learner_added));

        // Something now rests on it: it stays, and says why.
        let (b, _) = store.add_learner_concept("AdamW", "ai", "", &[a.id.clone()]).unwrap();
        let err = store.remove_learner_concept(&a.id).unwrap_err().to_string();
        assert!(err.contains("AdamW"), "{err}");

        // Its history goes with it; the map is as it was.
        store
            .assess_check(&b.id, "What does W add?", "explain", "decoupled decay", Some(false),
                Some("weight decay is the same as L2"), 0.05, "test", &CheckReflection::default())
            .unwrap();
        assert_eq!(store.remove_learner_concept(&b.id).unwrap(), "AdamW");
        assert_eq!(store.remove_learner_concept(&a.id).unwrap(), "Adam Optimiser");
        let after = store.get_full_graph(None).unwrap();
        assert_eq!(after.concepts.len(), before.concepts.len());
        assert_eq!(after.edges.len(), before.edges.len());
        assert_eq!(after.misconceptions.len(), before.misconceptions.len());
        assert!(store.remove_learner_concept(&a.id).is_err());
    }

    #[test]
    fn test_register_component_reports_missing() {
        let store = seeded_memory_store();
        let res = store
            .register_component(
                "test_comp",
                "Test Component",
                &["derivative".to_string(), "nonexistent-concept".to_string()],
            )
            .expect("register_component");
        assert_eq!(res.linked_concepts, vec!["derivative"]);
        assert_eq!(res.missing_concepts, vec!["nonexistent-concept"]);
    }

    #[test]
    fn test_concurrent_transactions_tutor_and_assessor() {
        let store = seeded_memory_store();
        let s1 = store.clone();
        let s2 = store.clone();

        let h1 = std::thread::spawn(move || {
            s1.update_mastery("derivative", 0.15, "Tutor step")
                .expect("tutor tx")
        });
        let h2 = std::thread::spawn(move || {
            s2.log_check("derivative", "Slope at x=1?", "numeric", "2", true, None)
                .expect("assessor tx")
        });

        let c = h1.join().unwrap();
        let k = h2.join().unwrap();
        assert!(c.mastery > 0.4);
        assert!(k.correct);
    }
}
