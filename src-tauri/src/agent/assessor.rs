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
    #[serde(default)]
    pub options: Vec<String>,
    pub expected_answer: Option<String>,
    pub answer_given: String,
    pub misconception_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssessorOutcome {
    pub concept_id: String,
    /// `false` when the answer could not be graded automatically
    /// (no expected answer was given); `correct` is then `false` too.
    pub graded: bool,
    pub correct: bool,
    pub mastery_delta: f64,
    pub new_mastery: f64,
    pub check_id: String,
    pub misconception_recorded: Option<String>,
    pub transaction_mode: String,
}

const CORRECT_DELTA: f64 = 0.18;
const INCORRECT_DELTA: f64 = -0.05;

/// **Assessor**: grades a check answer on the backend (the UI's opinion of
/// correctness is not trusted) and writes the Misconception, Check and mastery
/// update in a single Relate transaction: all of it commits or none of it does.
pub fn assess_submission(
    store: &GraphStore,
    session_id: &str,
    sub: &CheckSubmission,
) -> anyhow::Result<AssessorOutcome> {
    let outcome = assess(store, sub)?;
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

/// Grade and write to the graph, without touching the session log on disk.
fn assess(store: &GraphStore, sub: &CheckSubmission) -> anyhow::Result<AssessorOutcome> {
    let correct = grade_answer(
        &sub.kind,
        &sub.options,
        sub.expected_answer.as_deref(),
        &sub.answer_given,
    );

    let delta = match correct {
        Some(true) => CORRECT_DELTA,
        Some(false) => INCORRECT_DELTA,
        None => 0.0,
    };
    let evidence = match correct {
        Some(true) => format!("Assessor verified correct {} check: {}", sub.kind, sub.answer_given),
        Some(false) => format!("Assessor logged incorrect {} check: {}", sub.kind, sub.answer_given),
        None => format!("Assessor logged ungraded {} check: {}", sub.kind, sub.answer_given),
    };

    let assessed = store.assess_check(
        &sub.concept_id,
        &sub.prompt,
        &sub.kind,
        &sub.answer_given,
        correct,
        sub.misconception_hint.as_deref(),
        delta,
        &evidence,
    )?;

    let outcome = AssessorOutcome {
        concept_id: sub.concept_id.clone(),
        graded: correct.is_some(),
        correct: correct.unwrap_or(false),
        mastery_delta: delta,
        new_mastery: assessed.concept.mastery,
        check_id: assessed.check.id,
        misconception_recorded: assessed.misconception.map(|m| m.id),
        transaction_mode: "Single Relate ACID transaction".to_string(),
    };
    Ok(outcome)
}

/// Grade an answer against the expected answer.
///
/// Returns `None` when there is nothing to grade against (no expected answer, or
/// an empty answer). Matching is deliberately strict: no substring matching, so
/// "s" never matches "slope".
///
/// * `numeric`: both sides parsed as numbers (decimals or `a/b` fractions),
///   equal within 1% relative or 0.001 absolute tolerance, whichever is larger.
/// * with `options` (mcq / predict): the answer must equal the expected option.
///   An expected answer of a single letter (`"B"`) or a number (`"2"`) also
///   matches the option in that position.
/// * free text: equal after normalising case, whitespace and trailing punctuation.
pub fn grade_answer(
    kind: &str,
    options: &[String],
    expected: Option<&str>,
    given: &str,
) -> Option<bool> {
    let expected = expected.map(str::trim).filter(|s| !s.is_empty())?;
    let given = given.trim();
    if given.is_empty() {
        return None;
    }

    if kind == "numeric" {
        if let (Some(a), Some(b)) = (parse_number(given), parse_number(expected)) {
            let tol = (b.abs() * 0.01).max(1e-3);
            return Some((a - b).abs() <= tol);
        }
    }

    let g = normalize(given);
    if g == normalize(expected) {
        return Some(true);
    }
    if let Some(opt) = option_by_label(options, expected) {
        return Some(g == normalize(opt));
    }
    Some(false)
}

/// Lower-case, collapse whitespace, strip surrounding `$` and trailing `.`/`!`.
fn normalize(s: &str) -> String {
    let s = s.trim().trim_matches('$').trim();
    let s = s.trim_end_matches(|c| c == '.' || c == '!').trim();
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn parse_number(s: &str) -> Option<f64> {
    let s = s.trim().trim_matches('$').trim().replace(',', "");
    if let Some((n, d)) = s.split_once('/') {
        let n: f64 = n.trim().parse().ok()?;
        let d: f64 = d.trim().parse().ok()?;
        return if d == 0.0 { None } else { Some(n / d) };
    }
    s.parse::<f64>().ok().filter(|v| v.is_finite())
}

/// Resolve an expected answer given as an option label: `"B"`, `"b)"`, `"2"`.
fn option_by_label<'a>(options: &'a [String], expected: &str) -> Option<&'a String> {
    let label = expected.trim().trim_end_matches(|c| c == ')' || c == '.' || c == ':');
    let mut chars = label.chars();
    let (first, rest) = (chars.next()?, chars.as_str());
    if !rest.is_empty() {
        // Multi-digit 1-based index, e.g. "10".
        return label.parse::<usize>().ok().and_then(|i| options.get(i.checked_sub(1)?));
    }
    let idx = if first.is_ascii_alphabetic() {
        (first.to_ascii_lowercase() as u8 - b'a') as usize
    } else {
        first.to_digit(10)?.checked_sub(1)? as usize
    };
    options.get(idx)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn opts(xs: &[&str]) -> Vec<String> {
        xs.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn free_text_is_not_substring_matched() {
        assert_eq!(grade_answer("predict", &[], Some("slope"), "s"), Some(false));
        assert_eq!(grade_answer("predict", &[], Some("the slope"), "slope"), Some(false));
        assert_eq!(grade_answer("predict", &[], Some("Slope"), "  slope. "), Some(true));
    }

    #[test]
    fn empty_or_missing_cannot_be_graded() {
        assert_eq!(grade_answer("predict", &[], Some("slope"), "   "), None);
        assert_eq!(grade_answer("mcq", &opts(&["a", "b"]), None, "a"), None);
        assert_eq!(grade_answer("mcq", &opts(&["a", "b"]), Some("  "), "a"), None);
    }

    #[test]
    fn numeric_uses_relative_tolerance() {
        assert_eq!(grade_answer("numeric", &[], Some("3.14159"), "3.14"), Some(true));
        assert_eq!(grade_answer("numeric", &[], Some("0.1"), "0.15"), Some(false));
        assert_eq!(grade_answer("numeric", &[], Some("0.5"), "1/2"), Some(true));
        assert_eq!(grade_answer("numeric", &[], Some("1200"), "1,200"), Some(true));
        assert_eq!(grade_answer("numeric", &[], Some("6"), "6.5"), Some(false));
        assert_eq!(grade_answer("numeric", &[], Some("6"), "six"), Some(false));
    }

    #[test]
    fn mcq_matches_option_text_or_label() {
        let o = opts(&["The height f(x0)", "The slope f'(x0)", "Neither"]);
        assert_eq!(grade_answer("mcq", &o, Some("The slope f'(x0)"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", &o, Some("B"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", &o, Some("b)"), "The height f(x0)"), Some(false));
        assert_eq!(grade_answer("mcq", &o, Some("2"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", &o, Some("The slope f'(x0)"), "The"), Some(false));
    }

    #[test]
    fn assessor_writes_atomically() {
        let store = GraphStore::open_memory().unwrap();
        store
            .add_concept("derivative", "Derivative", "maths", "", 0.5, 0.8)
            .unwrap();

        let wrong = CheckSubmission {
            concept_id: "derivative".into(),
            prompt: "What does f'(x0) measure?".into(),
            kind: "mcq".into(),
            options: opts(&["height", "slope"]),
            expected_answer: Some("slope".into()),
            answer_given: "height".into(),
            misconception_hint: Some("Confuses f(x0) with f'(x0)".into()),
        };
        let out = assess(&store, &wrong).unwrap();
        assert!(out.graded && !out.correct);
        assert!(out.misconception_recorded.is_some());
        assert!((out.new_mastery - 0.45).abs() < 1e-9);

        // A failure after a write inside the transaction rolls that write back.
        let count = |s: &GraphStore| {
            format!("{:?}", s.query("MATCH (n) RETURN count(n)").unwrap().rows[0][0])
        };
        let before = count(&store);
        let res: anyhow::Result<()> = store.with_transaction(|conn| {
            crate::graph::tools::tx_record_misconception(conn, "derivative", "partial write")?;
            Err(anyhow::anyhow!("simulated failure after misconception write"))
        });
        assert!(res.is_err());
        assert_eq!(before, count(&store));

        // An unknown concept fails without writing anything.
        let bad = CheckSubmission {
            concept_id: "nope".into(),
            ..wrong.clone()
        };
        assert!(assess(&store, &bad).is_err());
        assert_eq!(before, count(&store));

        // Ungraded checks leave mastery untouched.
        let ungraded = CheckSubmission {
            expected_answer: None,
            ..wrong
        };
        let out = assess(&store, &ungraded).unwrap();
        assert!(!out.graded);
        assert!(out.misconception_recorded.is_none());
        assert!((out.new_mastery - 0.45).abs() < 1e-9);
    }
}
