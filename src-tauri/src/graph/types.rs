use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConceptNode {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub description: String,
    pub mastery: f64,
    pub confidence: f64,
    pub importance: f64,
    pub last_reviewed: String,
    pub next_review: String,
    pub due_for_review: bool,
    pub unresolved_misconception_count: usize,
    /// Added by the learner from their notes, so theirs to remove.
    #[serde(default)]
    pub learner_added: bool,
    /// Mastery right after the last answer; `mastery` is what is left of it.
    #[serde(default)]
    pub learned: f64,
    /// Days until recall falls to 90% (see `graph::fading`).
    #[serde(default)]
    pub stability: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MisconceptionNode {
    pub id: String,
    pub concept_id: String,
    pub concept_name: String,
    pub statement: String,
    pub first_seen: String,
    pub resolved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionNode {
    pub id: String,
    pub started_at: String,
    pub ended_at: String,
    pub summary: String,
    pub concepts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckNode {
    pub id: String,
    pub concept_id: String,
    pub prompt: String,
    pub kind: String,
    pub answer_given: String,
    pub correct: bool,
    pub at: String,
    /// `false` when the answer could not be graded automatically
    /// (then `correct` is `false` and carries no meaning).
    pub graded: bool,
    /// The AI app the answer was given in, when it wasn't Lumen.
    #[serde(default)]
    pub via: Option<String>,
}

/// What the learner said about their own answer: how sure they were, and why.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CheckReflection {
    /// 0..1
    pub confidence: Option<f64>,
    pub reasoning: Option<String>,
    /// The AI app the answer was given in, when it wasn't Lumen.
    #[serde(default)]
    pub via: Option<String>,
}

/// Result of the Assessor's single-transaction write.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssessedCheck {
    pub check: CheckNode,
    pub misconception: Option<MisconceptionNode>,
    pub concept: ConceptNode,
    /// How far mastery really moved, from what was left of it.
    pub change: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub id: String,
    pub source: String,
    pub target: String,
    pub edge_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FullGraphResponse {
    pub concepts: Vec<ConceptNode>,
    pub misconceptions: Vec<MisconceptionNode>,
    pub edges: Vec<GraphEdge>,
    pub sessions: Vec<SessionNode>,
    pub store_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubgraphResponse {
    pub center: String,
    pub depth: usize,
    pub concepts: Vec<ConceptNode>,
    pub misconceptions: Vec<MisconceptionNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LearningPathStep {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub mastery: f64,
    pub distance: i64,
    pub unresolved_misconceptions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LearningPathResponse {
    pub target_id: String,
    pub target_name: String,
    pub target_mastery: f64,
    pub steps: Vec<LearningPathStep>,
    pub highlighted_node_ids: Vec<String>,
    pub highlighted_edges: Vec<(String, String)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BridgeConcept {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub mastery: f64,
    pub relation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockingMisconception {
    pub id: String,
    pub statement: String,
    pub root_concept_id: String,
    pub root_concept_name: String,
    pub blocked_concepts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConceptDetail {
    pub concept: ConceptNode,
    pub misconceptions: Vec<MisconceptionNode>,
    pub checks: Vec<CheckNode>,
    pub sessions: Vec<SessionNode>,
    pub prerequisites: Vec<String>,
    pub unlocks: Vec<String>,
    pub bridges: Vec<BridgeConcept>,
    pub components: Vec<String>,
    /// Every recorded mastery change for this concept, oldest first.
    #[serde(default)]
    pub history: Vec<MasteryPoint>,
}

/// One mastery change, written in the same transaction as the change itself.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MasteryPoint {
    pub concept_id: String,
    /// Mastery after the change, 0..1.
    pub mastery: f64,
    /// The change actually applied (after clamping to 0..1).
    pub delta: f64,
    /// RFC 3339 timestamp.
    pub at: String,
    /// "check" (Assessor), "review" (self-review) or "tutor" (update_mastery tool)
    /// or "outside" (an AI app connected to Lumen).
    pub source: String,
    pub evidence: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuggestedConcept {
    pub id: String,
    pub name: String,
    pub subject: String,
    pub mastery: f64,
    pub importance: f64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentRegistrationResult {
    pub component_id: String,
    pub linked_concepts: Vec<String>,
    pub missing_concepts: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupRecall {
    pub last_session: Option<SessionNode>,
    pub unresolved_misconceptions: Vec<BlockingMisconception>,
    pub due_concepts: Vec<ConceptNode>,
}
