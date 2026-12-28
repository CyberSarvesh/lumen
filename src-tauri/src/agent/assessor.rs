use crate::graph::types::CheckReflection;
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
    /// The answer that mix-up leads to. Only this one shows it: another wrong
    /// answer is just wrong.
    #[serde(default)]
    pub misconception_answer: Option<String>,
    /// How sure the learner was, 0..1.
    #[serde(default)]
    pub confidence: Option<f64>,
    /// The learner's own reasoning, in their words.
    #[serde(default)]
    pub reasoning: Option<String>,
    /// The learner chose "I'm not sure yet" instead of answering.
    #[serde(default)]
    pub unsure: bool,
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
const UNSURE_DELTA: f64 = -0.02;

/// A self-review ("how well did you recall it?") rather than a graded question.
pub const REVIEW_KIND: &str = "review";

/// Self-reviews move mastery gently: recalling an idea is weaker evidence than
/// answering a question about it, and forgetting is not a misconception.
fn review_delta(rating: &str) -> Option<(bool, f64)> {
    match normalize(rating).as_str() {
        "got it" => Some((true, 0.08)),
        "shaky" => Some((false, -0.02)),
        "forgot" => Some((false, -0.08)),
        _ => None,
    }
}

/// Mastery change, calibrated by how sure the learner said they were: a lucky
/// guess earns less than a confident right answer, and a confident wrong answer
/// costs more than a hesitant one, because it signals a firmly held misconception.
/// Without a confidence reading the base deltas apply.
fn mastery_delta(correct: Option<bool>, unsure: bool, confidence: Option<f64>) -> f64 {
    if unsure {
        return UNSURE_DELTA;
    }
    let c = confidence.map(|c| c.clamp(0.0, 1.0));
    match (correct, c) {
        (Some(true), Some(c)) => CORRECT_DELTA * (0.45 + 0.55 * c),
        (Some(true), None) => CORRECT_DELTA,
        (Some(false), Some(c)) => INCORRECT_DELTA * (0.6 + 1.4 * c),
        (Some(false), None) => INCORRECT_DELTA,
        (None, _) => 0.0,
    }
}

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

/// The same, for a trial: nothing is logged to disk.
pub(crate) fn assess_card(store: &GraphStore, sub: &CheckSubmission) -> anyhow::Result<AssessorOutcome> {
    assess(store, sub)
}

/// Grade and write to the graph, without touching the session log on disk.
fn assess(store: &GraphStore, sub: &CheckSubmission) -> anyhow::Result<AssessorOutcome> {
    if sub.kind == REVIEW_KIND {
        return assess_review(store, sub);
    }
    // "I'm not sure yet" is an honest answer, not a wrong one: it is logged as
    // incorrect but never recorded as a misconception.
    let correct = if sub.unsure {
        Some(false)
    } else {
        grade_answer(
            &sub.kind,
            &sub.prompt,
            &sub.options,
            sub.expected_answer.as_deref(),
            &sub.answer_given,
        )
    };

    let delta = mastery_delta(correct, sub.unsure, sub.confidence);
    let evidence = match correct {
        _ if sub.unsure => format!("Learner was not sure yet on a {} check", sub.kind),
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
        sub.misconception_hint.as_deref().filter(|_| shows_the_mix_up(sub)),
        delta,
        &evidence,
        &CheckReflection {
            confidence: sub.confidence.map(|c| c.clamp(0.0, 1.0)),
            reasoning: sub
                .reasoning
                .as_deref()
                .map(str::trim)
                .filter(|r| !r.is_empty())
                .map(str::to_string),
            via: None,
        },
    )?;

    let outcome = AssessorOutcome {
        concept_id: sub.concept_id.clone(),
        graded: correct.is_some(),
        correct: correct.unwrap_or(false),
        mastery_delta: assessed.change,
        new_mastery: assessed.concept.mastery,
        check_id: assessed.check.id,
        misconception_recorded: assessed.misconception.map(|m| m.id),
        transaction_mode: "Single Relate ACID transaction".to_string(),
    };
    Ok(outcome)
}

/// A self-review: the rating is the learner's own judgement of their recall.
/// It never records a misconception; an unknown rating is logged ungraded.
fn assess_review(store: &GraphStore, sub: &CheckSubmission) -> anyhow::Result<AssessorOutcome> {
    let rated = review_delta(&sub.answer_given);
    let correct = rated.map(|(c, _)| c);
    let delta = rated.map(|(_, d)| d).unwrap_or(0.0);
    let assessed = store.assess_check(
        &sub.concept_id,
        &sub.prompt,
        REVIEW_KIND,
        &sub.answer_given,
        correct,
        None,
        delta,
        &format!("Self-review: {}", sub.answer_given.trim()),
        &CheckReflection::default(),
    )?;
    Ok(AssessorOutcome {
        concept_id: sub.concept_id.clone(),
        graded: correct.is_some(),
        correct: correct.unwrap_or(false),
        mastery_delta: assessed.change,
        new_mastery: assessed.concept.mastery,
        check_id: assessed.check.id,
        misconception_recorded: None,
        transaction_mode: "Single Relate ACID transaction".to_string(),
    })
}

/// An answer given in another AI app that is connected to Lumen.
pub const OUTSIDE_KIND: &str = "outside";
/// The most one idea can gain in a day from other apps. Lumen can't see that
/// conversation, so it takes the app's word only so far.
const OUTSIDE_DAILY_GAIN: f64 = 0.30;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Correct,
    Wrong,
    Unsure,
}

#[derive(Debug, Clone)]
pub struct OutsideAnswer {
    pub concept_id: String,
    pub question: String,
    /// What the learner said, in their words.
    pub answer: String,
    pub verdict: Verdict,
    /// How sure the learner was, 0..1, if they said.
    pub confidence: Option<f64>,
    /// The mistaken belief a wrong answer showed, if it showed one.
    pub mix_up: Option<String>,
    /// The app it was given in.
    pub app: String,
}

/// Record an answer another app judged. Its judgement is weaker evidence than
/// the Assessor's own, so it moves mastery less, and only so far in a day.
/// `None` when this answer was already recorded today: apps retry.
pub fn assess_outside(store: &GraphStore, a: &OutsideAnswer) -> anyhow::Result<Option<AssessorOutcome>> {
    // One at a time, so two answers sent together can't both use up the same
    // allowance, or both be the first.
    static ONE_AT_A_TIME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());

    let (question, answer) = (a.question.trim(), a.answer.trim());
    anyhow::ensure!(!question.is_empty(), "Give the question the learner was asked.");
    anyhow::ensure!(!answer.is_empty(), "Give the learner's own answer. Without one there is nothing to record.");

    let detail = store.get_concept_detail(&a.concept_id)?;
    let day_ago = Utc::now() - chrono::Duration::hours(24);
    let recent = |at: &str| chrono::DateTime::parse_from_rfc3339(at).is_ok_and(|t| t > day_ago);
    if detail.checks.iter().any(|c| {
        c.kind == OUTSIDE_KIND
            && recent(&c.at)
            && normalize(&c.prompt) == normalize(question)
            && normalize(&c.answer_given) == normalize(answer)
    }) {
        return Ok(None);
    }

    let gained: f64 = detail
        .history
        .iter()
        .filter(|p| p.source == OUTSIDE_KIND && p.delta > 0.0 && recent(&p.at))
        .map(|p| p.delta)
        .sum();
    let correct = a.verdict == Verdict::Correct;
    let delta = (mastery_delta(Some(correct), a.verdict == Verdict::Unsure, a.confidence) * 2.0 / 3.0)
        .min((OUTSIDE_DAILY_GAIN - gained).max(0.0));

    let known = |s: &str| detail.misconceptions.iter().any(|m| !m.resolved && normalize(&m.statement) == normalize(s));
    let mix_up = a.mix_up.as_deref().filter(|s| a.verdict == Verdict::Wrong && !known(s));
    let judged = match a.verdict {
        Verdict::Correct => "a right answer",
        Verdict::Wrong => "a wrong answer",
        Verdict::Unsure => "not sure yet",
    };
    let assessed = store.assess_check(
        &a.concept_id,
        question,
        OUTSIDE_KIND,
        answer,
        Some(correct),
        mix_up,
        delta,
        &format!("{} recorded {judged}: {answer}", a.app),
        &CheckReflection {
            confidence: a.confidence.map(|c| c.clamp(0.0, 1.0)),
            reasoning: None,
            via: Some(a.app.clone()),
        },
    )?;
    Ok(Some(AssessorOutcome {
        concept_id: a.concept_id.clone(),
        graded: true,
        correct,
        mastery_delta: assessed.change,
        new_mastery: assessed.concept.mastery,
        check_id: assessed.check.id,
        misconception_recorded: assessed.misconception.map(|m| m.id),
        transaction_mode: "Single Relate ACID transaction".to_string(),
    }))
}

/// Grade an answer against the expected answer.
///
/// Returns `None` when there is nothing to grade against (no expected answer, or
/// an empty answer). Matching is deliberately strict: no substring matching, so
/// "s" never matches "slope".
///
/// * `numeric`: both sides parsed as numbers (decimals or `a/b` fractions),
///   equal within 1% relative or 0.001 absolute tolerance, whichever is larger.
///   A unit after the number is fine when it is the one the question asks for.
/// * with `options` (mcq / predict): the answer must equal the expected option.
///   An expected answer of a single letter (`"B"`) or a number (`"2"`) also
///   matches the option in that position.
/// * in the learner's own words: right when it is the expected answer, and
///   otherwise not graded. There are many ways to say a right thing, so the
///   tutor judges those.
pub fn grade_answer(
    kind: &str,
    prompt: &str,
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
        if let (Some(a), Some(b)) = (number_with_unit(given, prompt), parse_number(expected)) {
            let tol = (b.abs() * 0.01).max(1e-3);
            return Some((a - b).abs() <= tol);
        }
    }

    let g = normalize(given);
    if g == normalize(expected) {
        return Some(true);
    }
    if options.is_empty() {
        return None;
    }
    if let Some(opt) = option_by_label(options, expected) {
        return Some(g == normalize(opt));
    }
    Some(false)
}

/// Whether a wrong answer is the one the card's mix-up leads to. A card that
/// doesn't say which that is can only mean the one wrong option of two.
fn shows_the_mix_up(sub: &CheckSubmission) -> bool {
    if sub.unsure {
        return false;
    }
    match sub.misconception_answer.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(telling) => grade_answer(&sub.kind, &sub.prompt, &sub.options, Some(telling), &sub.answer_given) == Some(true),
        None => sub.options.len() == 2,
    }
}

/// Start a new map from a few placement answers. The answers are graded here and
/// kept, so "Why does Lumen think this?" has something to show.
pub fn start_placed(store: &GraphStore, levels: &[crate::graph::placement::Placed], answers: &[CheckSubmission]) -> anyhow::Result<()> {
    store.start_dark()?;
    store.place(levels)?;
    for a in answers {
        let right = !a.unsure && grade_answer(&a.kind, &a.prompt, &a.options, a.expected_answer.as_deref(), &a.answer_given) == Some(true);
        let hint = a.misconception_hint.as_deref().filter(|_| !right && shows_the_mix_up(a));
        store.assess_check(&a.concept_id, &a.prompt, &a.kind, &a.answer_given, Some(right), hint, 0.0, "Finding your starting sky", &CheckReflection {
            confidence: a.confidence.map(|c| c.clamp(0.0, 1.0)),
            ..Default::default()
        })?;
    }
    Ok(())
}

/// `"20 m/s"` is 20 when the question says m/s. Another unit may make it a
/// different amount, so that isn't read as a number at all.
fn number_with_unit(given: &str, prompt: &str) -> Option<f64> {
    if let Some(n) = parse_number(given) {
        return Some(n);
    }
    let given = given.trim().trim_matches('$').trim();
    let end = given.find(|c: char| !(c.is_ascii_digit() || ".,/-+".contains(c)))?;
    let (number, unit) = given.split_at(end);
    let squeeze = |s: &str| s.chars().filter(|c| !c.is_whitespace() && *c != '$').collect::<String>();
    // A whole word of the question: "m" must not be found inside "metres".
    let asked = prompt.split(|c: char| c.is_whitespace() || "?,;()".contains(c)).any(|w| squeeze(w).trim_end_matches('.') == squeeze(unit).trim_end_matches('.'));
    parse_number(number).filter(|_| asked)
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
        assert_eq!(grade_answer("predict", "", &[], Some("slope"), "s"), None);
        assert_eq!(grade_answer("predict", "", &[], Some("the slope"), "slope"), None);
        assert_eq!(grade_answer("predict", "", &[], Some("Slope"), "  slope. "), Some(true));
    }

    #[test]
    fn empty_or_missing_cannot_be_graded() {
        assert_eq!(grade_answer("predict", "", &[], Some("slope"), "   "), None);
        assert_eq!(grade_answer("mcq", "", &opts(&["a", "b"]), None, "a"), None);
        assert_eq!(grade_answer("mcq", "", &opts(&["a", "b"]), Some("  "), "a"), None);
    }

    #[test]
    fn numeric_uses_relative_tolerance() {
        assert_eq!(grade_answer("numeric", "", &[], Some("3.14159"), "3.14"), Some(true));
        assert_eq!(grade_answer("numeric", "", &[], Some("0.1"), "0.15"), Some(false));
        assert_eq!(grade_answer("numeric", "", &[], Some("0.5"), "1/2"), Some(true));
        assert_eq!(grade_answer("numeric", "", &[], Some("1200"), "1,200"), Some(true));
        assert_eq!(grade_answer("numeric", "", &[], Some("6"), "6.5"), Some(false));
        assert_eq!(grade_answer("numeric", "", &[], Some("6"), "six"), None);
        // With the unit that was asked for, but not with another.
        let speed = "What is its speed in m/s?";
        assert_eq!(grade_answer("numeric", speed, &[], Some("20"), "20 m/s"), Some(true));
        assert_eq!(grade_answer("numeric", speed, &[], Some("20"), "72 km/h"), None);
        assert_eq!(grade_answer("numeric", "How long is it, in metres?", &[], Some("20"), "20 m"), None);
    }

    #[test]
    fn mcq_matches_option_text_or_label() {
        let o = opts(&["The height f(x0)", "The slope f'(x0)", "Neither"]);
        assert_eq!(grade_answer("mcq", "", &o, Some("The slope f'(x0)"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", "", &o, Some("B"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", "", &o, Some("b)"), "The height f(x0)"), Some(false));
        assert_eq!(grade_answer("mcq", "", &o, Some("2"), "The slope f'(x0)"), Some(true));
        assert_eq!(grade_answer("mcq", "", &o, Some("The slope f'(x0)"), "The"), Some(false));
    }

    #[test]
    fn confidence_calibrates_mastery_change() {
        let sure_right = mastery_delta(Some(true), false, Some(1.0));
        let guess_right = mastery_delta(Some(true), false, Some(0.0));
        let sure_wrong = mastery_delta(Some(false), false, Some(1.0));
        let unsure_wrong = mastery_delta(Some(false), false, Some(0.0));
        assert!(sure_right > guess_right && guess_right > 0.0);
        assert!(sure_wrong < unsure_wrong && unsure_wrong < 0.0);
        assert_eq!(mastery_delta(Some(true), true, Some(1.0)), UNSURE_DELTA);
        assert_eq!(mastery_delta(None, false, Some(1.0)), 0.0);
    }

    fn outside(question: &str, verdict: Verdict) -> OutsideAnswer {
        OutsideAnswer {
            concept_id: "slope".into(),
            question: question.into(),
            answer: "rise over run".into(),
            verdict,
            confidence: None,
            mix_up: Some("thinks slope is a height".into()),
            app: "Some App".into(),
        }
    }

    #[test]
    fn another_apps_word_goes_only_so_far() {
        let store = GraphStore::open_memory().unwrap();
        store.add_concept("slope", "Slope", "maths", "", 0.1, 0.8).unwrap();

        let first = assess_outside(&store, &outside("What is slope?", Verdict::Correct)).unwrap().unwrap();
        assert!(first.mastery_delta > 0.0 && first.mastery_delta < CORRECT_DELTA);
        assert!(first.misconception_recorded.is_none(), "a right answer shows no mix-up");
        // The same answer sent again changes nothing.
        assert!(assess_outside(&store, &outside(" what is SLOPE? ", Verdict::Correct)).unwrap().is_none());

        for i in 0..8 {
            assess_outside(&store, &outside(&format!("Question {i}"), Verdict::Correct)).unwrap();
        }
        let d = store.get_concept_detail("slope").unwrap();
        assert!((d.concept.mastery - (0.1 + OUTSIDE_DAILY_GAIN)).abs() < 1e-6, "{}", d.concept.mastery);
        assert!(d.checks.iter().all(|c| c.via.as_deref() == Some("Some App")));
        assert!(d.history.iter().all(|p| p.source == OUTSIDE_KIND));
    }

    #[test]
    fn outside_answers_need_the_learners_words_and_record_a_mix_up_once() {
        let store = GraphStore::open_memory().unwrap();
        store.add_concept("slope", "Slope", "maths", "", 0.5, 0.8).unwrap();
        let empty = OutsideAnswer { answer: "  ".into(), ..outside("Q", Verdict::Correct) };
        assert!(assess_outside(&store, &empty).is_err());

        let unsure = assess_outside(&store, &outside("Q1", Verdict::Unsure)).unwrap().unwrap();
        assert!(unsure.misconception_recorded.is_none());
        let wrong = assess_outside(&store, &outside("Q2", Verdict::Wrong)).unwrap().unwrap();
        assert!(wrong.misconception_recorded.is_some() && wrong.mastery_delta < 0.0);
        let again = assess_outside(&store, &outside("Q3", Verdict::Wrong)).unwrap().unwrap();
        assert!(again.misconception_recorded.is_none());
        assert_eq!(store.get_concept_detail("slope").unwrap().misconceptions.len(), 1);
    }

    #[test]
    fn unsure_never_records_a_misconception() {
        let store = GraphStore::open_memory().unwrap();
        store.add_concept("slope", "Slope", "maths", "", 0.5, 0.8).unwrap();
        let sub = CheckSubmission {
            concept_id: "slope".into(),
            prompt: "Rise over run?".into(),
            kind: "mcq".into(),
            options: opts(&["yes", "no"]),
            expected_answer: Some("yes".into()),
            answer_given: "I'm not sure yet".into(),
            misconception_hint: Some("thinks slope is run over rise".into()),
            misconception_answer: None,
            confidence: Some(0.1),
            reasoning: Some("  never seen this  ".into()),
            unsure: true,
        };
        let out = assess(&store, &sub).unwrap();
        assert!(out.graded && !out.correct);
        assert!(out.misconception_recorded.is_none());
        assert!((out.new_mastery - (0.5 + UNSURE_DELTA)).abs() < 1e-9);
        let r = store
            .query("MATCH (k:Check) RETURN k.confidence, k.reasoning")
            .unwrap();
        assert_eq!(format!("{:?}", r.rows[0][1]), format!("{:?}", crate::graph::v_str("never seen this")));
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
            misconception_answer: None,
            confidence: None,
            reasoning: None,
            unsure: false,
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

    #[test]
    fn a_starting_sky_keeps_the_answers_and_shows_a_mix_up_once() {
        let store = GraphStore::open_memory().unwrap();
        let ask = |given: &str| CheckSubmission {
            concept_id: "derivative".into(),
            prompt: "Slope or height?".into(),
            kind: "mcq".into(),
            options: vec!["slope".into(), "height".into(), "area".into()],
            expected_answer: Some("slope".into()),
            answer_given: given.into(),
            misconception_hint: Some("A derivative is the height.".into()),
            misconception_answer: Some("height".into()),
            confidence: Some(0.85),
            reasoning: None,
            unsure: false,
        };
        start_placed(&store, &[], &[ask("height"), ask("area")]).unwrap();
        let open = |s: &GraphStore| s.get_startup_recall().unwrap().unresolved_misconceptions;
        assert_eq!(open(&store).len(), 1);
        assert_eq!(store.get_concept_detail("derivative").unwrap().checks.len(), 2);
        assert_eq!(store.mix_up_reason(&open(&store)[0].id).unwrap().said, "height");

        // The same mix-up, seen again before it was cleared, is still one mix-up.
        assess(&store, &ask("height")).unwrap();
        assert_eq!(open(&store).len(), 1);
        store.resolve_misconception(&open(&store)[0].id, "right twice").unwrap();
        assert!(open(&store).is_empty());
        assess(&store, &ask("height")).unwrap();
        assert_eq!(open(&store).len(), 1, "it can come back");
    }

    fn review(rating: &str) -> CheckSubmission {
        CheckSubmission {
            concept_id: "slope".into(),
            prompt: "Self-review: what is Slope?".into(),
            kind: REVIEW_KIND.into(),
            options: opts(&["Forgot", "Shaky", "Got it"]),
            expected_answer: Some("Got it".into()),
            answer_given: rating.into(),
            misconception_hint: Some("should never be recorded".into()),
            misconception_answer: None,
            confidence: Some(0.9),
            reasoning: None,
            unsure: false,
        }
    }

    #[test]
    fn self_review_is_gentle_and_never_a_misconception() {
        let store = GraphStore::open_memory().unwrap();
        store.add_concept("slope", "Slope", "maths", "", 0.5, 0.8).unwrap();

        let shaky = assess(&store, &review("Shaky")).unwrap();
        assert!(shaky.graded && !shaky.correct);
        assert!(shaky.misconception_recorded.is_none());
        assert!((shaky.new_mastery - 0.48).abs() < 1e-9);

        let got = assess(&store, &review(" got it ")).unwrap();
        assert!(got.correct);
        assert!((got.new_mastery - 0.56).abs() < 1e-9);

        let forgot = assess(&store, &review("Forgot")).unwrap();
        assert!((forgot.new_mastery - 0.48).abs() < 1e-9);

        // An unknown rating is logged but changes nothing.
        let odd = assess(&store, &review("meh")).unwrap();
        assert!(!odd.graded);
        assert!((odd.new_mastery - 0.48).abs() < 1e-9);

        let m = store.query("MATCH (m:Misconception) RETURN count(m)").unwrap();
        assert_eq!(format!("{:?}", m.rows[0][0]), format!("{:?}", relate::Value::Int(0)));
    }

    #[test]
    fn every_mastery_change_leaves_a_history_point() {
        let store = GraphStore::open_memory().unwrap();
        store.add_concept("slope", "Slope", "maths", "", 0.5, 0.8).unwrap();
        assess(&store, &review("Got it")).unwrap();
        store.update_mastery("slope", 0.6, "tutor saw it click").unwrap();
        assess(&store, &review("meh")).unwrap(); // ungraded: no point

        let h = store.mastery_history(Some("slope")).unwrap();
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].source, "review");
        assert!((h[0].mastery - 0.58).abs() < 1e-9);
        assert_eq!(h[1].source, "tutor");
        // Clamped at 1.0, so the recorded delta is what was really applied.
        assert!((h[1].mastery - 1.0).abs() < 1e-9);
        assert!((h[1].delta - 0.42).abs() < 1e-9);
        assert_eq!(store.mastery_history(None).unwrap().len(), 2);
        assert_eq!(store.get_concept_detail("slope").unwrap().history.len(), 2);
    }
}

// ---------------------------------------------------------------------------
// Explain it back
// ---------------------------------------------------------------------------

/// Checks of this kind are a learner explaining a note's idea from memory.
pub const EXPLAIN_KIND: &str = "explain";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExplainOutcome {
    pub concept_id: String,
    /// Share of the note's key points the explanation covered, 0..1.
    pub score: f64,
    pub covered: Vec<String>,
    pub missed: Vec<String>,
    /// Too short to judge fairly; scored, but capped.
    pub too_short: bool,
    pub mastery_delta: f64,
    pub new_mastery: f64,
    pub check_id: String,
}

/// What a note itself marks as mattering: links to other ideas, **bold**
/// phrases and section headings, de-duplicated. Embedded pictures and files
/// (`![[...]]`) are not ideas.
pub fn key_points(note_body: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push = |t: &str| {
        let t = t.trim().trim_matches(|c: char| c == '*' || c == '_' || c == ':' || c == '.');
        if t.chars().filter(|c| c.is_alphanumeric()).count() < 3 {
            return;
        }
        if !out.iter().any(|o| o.eq_ignore_ascii_case(t)) {
            out.push(t.to_string());
        }
    };
    let prose = crate::storage::vault::prose_only(note_body);
    for line in prose.lines() {
        let l = line.trim();
        if let Some(h) = l.strip_prefix("## ").or_else(|| l.strip_prefix("### ")) {
            push(h);
        }
        let mut rest = l;
        while let Some(i) = rest.find("[[") {
            let embed = rest[..i].ends_with('!');
            let after = &rest[i + 2..];
            let Some(j) = after.find("]]") else { break };
            let inner = &after[..j];
            // `[[Target|shown words]]`: the learner would say the target's name.
            if !embed {
                push(inner.split(['|', '#']).next().unwrap_or(inner));
            }
            rest = &after[j + 2..];
        }
        let mut rest = l;
        while let Some(i) = rest.find("**") {
            let after = &rest[i + 2..];
            let Some(j) = after.find("**") else { break };
            push(&after[..j]);
            rest = &after[j + 2..];
        }
    }
    out
}

/// Words too common to say anything about a note.
const COMMON: &[&str] = &[
    "about", "above", "after", "again", "against", "also", "among", "another", "because", "been",
    "before", "being", "below", "between", "both", "called", "cannot", "could", "does", "doing",
    "done", "down", "during", "each", "either", "else", "even", "ever", "every", "example",
    "first", "from", "further", "gets", "give", "given", "goes", "have", "having", "here",
    "hers", "himself", "however", "into", "itself", "just", "keep", "know", "like", "made",
    "make", "makes", "many", "mean", "means", "more", "most", "much", "must", "near",
    "need", "needs", "never", "next", "none", "note", "notes", "once", "only", "onto",
    "other", "ought", "ours", "over", "same", "second", "shall", "should", "since", "some",
    "something", "such", "take", "takes", "taken", "than", "that", "their", "theirs", "them",
    "then", "there", "these", "they", "thing", "things", "this", "those", "through", "thus",
    "time", "times", "together", "under", "until", "upon", "used", "uses", "using", "very",
    "want", "well", "were", "what", "when", "where", "whether", "which", "while", "whom",
    "whose", "will", "with", "within", "without", "would", "your", "yours", "unless", "almost", "often", "always", "really", "quite",
];

/// For a note that marks nothing: the words it leans on most, up to five. The
/// title's own words don't count, since naming the idea isn't explaining it.
fn main_words(note_body: &str, title: &str) -> Vec<String> {
    let stem = |w: &str| w.chars().take(5).collect::<String>();
    let named: Vec<String> = words(title).iter().map(|w| stem(w)).collect();
    // (stem, the word as first written, times seen), in the order first seen.
    let mut seen: Vec<(String, String, usize)> = Vec::new();
    let prose = crate::storage::vault::prose_only(note_body);
    for token in prose.split_whitespace() {
        // Web addresses, pictures and maths commands are not words.
        if token.contains("://") || token.contains('\\') || token.contains("![") {
            continue;
        }
        for word in words(token) {
            let real = word.chars().count() >= 4 && word.chars().all(char::is_alphabetic);
            if !real || COMMON.contains(&word.as_str()) || named.contains(&stem(&word)) {
                continue;
            }
            let key = stem(&word);
            match seen.iter_mut().find(|(k, ..)| *k == key) {
                Some(found) => found.2 += 1,
                None => seen.push((key, word, 1)),
            }
        }
    }
    // Stable, so words used equally often stay in the order written.
    seen.sort_by(|a, b| b.2.cmp(&a.2));
    seen.into_iter().take(5).map(|(_, word, _)| word).collect()
}

fn words(s: &str) -> Vec<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

/// A key point counts as covered when most of its meaningful words appear in
/// the explanation, matched on their stems ("minimum" matches "minima",
/// "derivatives" matches "derivative").
pub fn covers(explanation: &str, point: &str) -> bool {
    const STOP: &[&str] = &["the", "and", "for", "with", "from", "into", "that", "this", "its", "of", "a", "an", "to", "in", "on", "is"];
    let said = words(explanation);
    let stem = |w: &str| w.chars().take(5).collect::<String>();
    let wanted: Vec<String> = words(point)
        .into_iter()
        .filter(|w| w.chars().count() >= 3 && !STOP.contains(&w.as_str()))
        .collect();
    if wanted.is_empty() {
        return false;
    }
    let hits = wanted
        .iter()
        .filter(|w| {
            let s = stem(w);
            said.iter().any(|x| x.starts_with(&s) || (x.chars().count() >= 4 && w.starts_with(x.as_str())))
        })
        .count();
    hits * 10 >= wanted.len() * 6 // at least 60%
}

/// Score an explanation against a note: (score, covered, missed, too_short).
pub fn score_explanation(title: &str, note_body: &str, explanation: &str) -> (f64, Vec<String>, Vec<String>, bool) {
    let mut points = key_points(note_body);
    if points.is_empty() {
        points = main_words(note_body, title);
    }
    let (covered, missed): (Vec<String>, Vec<String>) = points.into_iter().partition(|p| covers(explanation, p));
    let total = covered.len() + missed.len();
    let n_words = words(explanation).len();
    let too_short = n_words < 15;
    let mut score = if total == 0 {
        // Nothing to check against: judge only that they said something real.
        (n_words as f64 / 40.0).min(0.6)
    } else {
        covered.len() as f64 / total as f64
    };
    if too_short {
        score = score.min(0.3);
    }
    (score, covered, missed, too_short)
}

/// Mastery change for an explanation: a good one is strong evidence (you can
/// say it without looking); a thin one is not held against you much.
fn explain_delta(score: f64) -> f64 {
    if score >= 0.75 {
        0.1
    } else if score >= 0.5 {
        0.05
    } else if score >= 0.25 {
        0.0
    } else {
        -0.03
    }
}

/// Grade an explanation of a vault note and record it like a check: one Relate
/// transaction writes the Check, the mastery change and its history point. An
/// explanation never records a misconception; what was missed is returned
/// instead, for the learner to look at.
pub fn assess_explanation(
    store: &GraphStore,
    session_id: &str,
    concept_id: &str,
    note_title: &str,
    note_body: &str,
    explanation: &str,
) -> anyhow::Result<ExplainOutcome> {
    let explanation = explanation.trim();
    anyhow::ensure!(!explanation.is_empty(), "Write your explanation first.");
    let (score, covered, missed, too_short) = score_explanation(note_title, note_body, explanation);
    let delta = explain_delta(score);
    let evidence = format!(
        "Explained {} from memory: covered {} of {} key points",
        note_title,
        covered.len(),
        covered.len() + missed.len()
    );
    let assessed = store.assess_check(
        concept_id,
        &format!("Explain it back: {}", note_title),
        EXPLAIN_KIND,
        explanation,
        Some(score >= 0.5),
        None,
        delta,
        &evidence,
        &CheckReflection::default(),
    )?;
    let outcome = ExplainOutcome {
        concept_id: concept_id.to_string(),
        score,
        covered,
        missed,
        too_short,
        mastery_delta: assessed.change,
        new_mastery: assessed.concept.mastery,
        check_id: assessed.check.id,
    };
    let _ = append_session_log(
        session_id,
        AgentActionLogEntry {
            timestamp: Utc::now().to_rfc3339(),
            agent: "assessor".to_string(),
            kind: "transaction_commit".to_string(),
            name: "assess_explanation".to_string(),
            payload: json!(outcome),
        },
    );
    Ok(outcome)
}

#[cfg(test)]
mod explain_tests {
    use super::*;

    const NOTE: &str = "Walk downhill on the [[Loss Function]] by stepping against the [[Gradient Vector|gradient]].\n\n- The **learning rate** sets the step size.\n\n## Why it can get stuck\n\nAt a [[Local Minima & Saddle Points|local minimum]] the gradient is zero.";

    #[test]
    fn key_points_come_from_links_bold_and_headings() {
        let k = key_points(NOTE);
        assert_eq!(
            k,
            vec!["Loss Function", "Gradient Vector", "learning rate", "Why it can get stuck", "Local Minima & Saddle Points"]
        );
    }

    #[test]
    fn a_plain_note_is_checked_against_its_main_words() {
        // The same note and answers as src/lib/__tests__/explain.test.ts.
        let plain = "Momentum stays constant unless an external force acts on the body. The force changes momentum over time.\n![[cart.png]] https://example.org/page";
        let title = "Conservation of Momentum";
        let (score, covered, missed, _) = score_explanation(title, plain, "If no outside force acts then the total stays constant, and only an external force changes it for a body.");
        assert_eq!(covered, ["force", "stays", "constant", "external", "acts"], "{missed:?}");
        assert!(missed.is_empty());
        assert!(score >= 0.75);
        // Padding and naming the idea earn nothing.
        let (score, covered, ..) = score_explanation(title, plain, "I think conservation of momentum is a really interesting topic that we studied in our class last week.");
        assert_eq!((score, covered.len()), (0.0, 0));
    }

    #[test]
    fn stems_match_other_word_forms() {
        assert!(covers("you go down the loss functions", "Loss Function"));
        assert!(covers("it can stop at a local minimum or a saddle point", "Local Minima & Saddle Points"));
        assert!(!covers("slope", "Loss Function"));
    }

    #[test]
    fn a_good_explanation_scores_high_and_a_short_one_is_capped() {
        let good = "You start somewhere on the loss function and keep stepping against the gradient vector. \
                    The learning rate decides how big each step is. It can get stuck at a local minimum or a saddle point, \
                    where the gradient is zero.";
        let (score, covered, missed, short) = score_explanation("", NOTE, good);
        assert!(score >= 0.75, "score {score}, missed {missed:?}");
        assert!(!short);
        assert!(covered.len() >= 4);

        let (score, _, _, short) = score_explanation("", NOTE, "loss function gradient vector learning rate");
        assert!(short);
        assert!(score <= 0.3);
    }

    #[test]
    fn deltas_reward_good_explanations_gently() {
        assert!(explain_delta(0.9) > explain_delta(0.6));
        assert_eq!(explain_delta(0.3), 0.0);
        assert!(explain_delta(0.1) < 0.0);
    }
}
