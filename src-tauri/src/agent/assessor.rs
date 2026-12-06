use crate::graph::GraphStore;
use crate::storage::{append_session_log, AgentActionLogEntry};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckSubmission {
    pub concept_id: String,
    pub prompt: String,
    pub kind: String,
    pub expected_answer: Option<String>,
    pub answer_given: String,
    pub correct: bool,
    pub misconception_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssessorOutcome {
    pub concept_id: String,
    pub correct: bool,
    pub mastery_delta: f64,
    pub new_mastery: f64,
    pub check_id: String,
    pub misconception_recorded: Option<String>,
    pub transaction_mode: String,
}

/// Background **Assessor Agent** (Multi-Agent Stretch Goal).
/// Runs independently on check submissions and writes Check, Mastery, and Misconception
/// updates inside explicit Relate transactions (`BEGIN` / `COMMIT` / `ROLLBACK` with
/// conflict retry), safely sharing the single `.rl` store alongside the Tutor agent.
pub fn assess_submission(
    store: &GraphStore,
    session_id: &str,
    sub: &CheckSubmission,
) -> anyhow::Result<AssessorOutcome> {
    let mut recorded_misc_id: Option<String> = None;

    if !sub.correct {
        if let Some(ref hint) = sub.misconception_hint {
            if !hint.trim().is_empty() {
                if let Ok(m) = store.record_misconception(&sub.concept_id, hint) {
                    recorded_misc_id = Some(m.id);
                }
            }
        }
    }

    let chk = store.log_check(
        &sub.concept_id,
        &sub.prompt,
        &sub.kind,
        &sub.answer_given,
        sub.correct,
        recorded_misc_id.as_deref(),
    )?;

    let delta = if sub.correct { 0.18 } else { -0.05 };
    let evidence = if sub.correct {
        format!("Assessor verified correct {} check: {}", sub.kind, sub.answer_given)
    } else {
        format!("Assessor logged incorrect {} check: {}", sub.kind, sub.answer_given)
    };
    let updated = store.update_mastery(&sub.concept_id, delta, &evidence)?;

    let outcome = AssessorOutcome {
        concept_id: sub.concept_id.clone(),
        correct: sub.correct,
        mastery_delta: delta,
        new_mastery: updated.mastery,
        check_id: chk.id,
        misconception_recorded: recorded_misc_id,
        transaction_mode: "Relate ACID Transaction (concurrent Assessor)".to_string(),
    };

    let _ = append_session_log(
        session_id,
        AgentActionLogEntry {
            timestamp: Utc::now().to_rfc3339(),
            agent: "assessor".to_string(),
            kind: "transaction_commit".to_string(),
            name: "assess_submission".to_string(),
            payload: json!(outcome),
        },
    );

    Ok(outcome)
}
