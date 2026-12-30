//! How well Lumen judges an answer, measured on made-up ones with the verdict
//! written down first (`data/grading/`). `lumen-cli grade-check` runs it.
//!
//! Mix-ups reach the map in two ways, so there are two lists. Cards are marked
//! by the Assessor, with no AI. What a learner says in a lesson is judged by the
//! tutor's model: here the real prompt and the real tools, on a map in memory.
//! Nothing is read from the learner's own map or written to disk.

use super::assessor::{assess_card, CheckSubmission};
use super::keychain;
use super::prompt::build_system_prompt;
use super::{build_tool_definitions, openai_body, openai_round, run_tool, ChatMessage};
use crate::graph::start::SAMPLE;
use crate::graph::GraphStore;
use anyhow::{anyhow, Result};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use std::sync::Mutex;
use std::time::Duration;

const SAID: &str = include_str!("../../../data/grading/said.json");
const DRAW: &str = include_str!("../../../data/grading/draw.json");
const CARDS: &str = include_str!("../../../data/grading/cards.json");
const GEMINI: &str = "https://generativelanguage.googleapis.com/v1beta/openai";

#[derive(Debug, Clone, Deserialize)]
pub struct Said {
    pub id: String,
    pub concept: String,
    pub question: String,
    pub answer: String,
    pub verdict: String,
    pub mix_up: Option<String>,
    #[serde(default)]
    pub says: Vec<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Card {
    pub id: String,
    pub concept: String,
    pub kind: String,
    pub prompt: String,
    pub options: Vec<String>,
    pub expected: String,
    pub hint: String,
    /// The answer someone with that mix-up would give.
    pub hint_option: String,
    pub given: String,
    #[serde(default)]
    pub unsure: bool,
    pub marked: String,
    pub mix_up: bool,
}

#[derive(Deserialize)]
struct List<T> {
    answers: Vec<T>,
}

pub fn said() -> Vec<Said> {
    serde_json::from_str::<List<Said>>(SAID).expect("data/grading/said.json").answers
}

pub fn cards() -> Vec<Card> {
    serde_json::from_str::<List<Card>>(CARDS).expect("data/grading/cards.json").answers
}

/// The sample's 100 ideas, with nobody's mix-ups or answers on them, so there is
/// nothing to copy the right verdict from.
fn fresh_map() -> Result<GraphStore> {
    let store = GraphStore::open_memory()?;
    store.start_learner(SAMPLE)?;
    for label in ["Misconception", "Check", "Session"] {
        store.query(&format!("MATCH (n:{label}) DETACH DELETE n"))?;
    }
    Ok(store)
}

/// What Lumen did with one answer.
#[derive(Debug, Default, Clone, Serialize)]
pub struct Made {
    /// How far the idea's mastery was moved.
    pub change: f64,
    pub mix_ups: Vec<String>,
    /// The tools used, in order.
    pub used: Vec<String>,
    pub reply: String,
    /// Requests sent to the model.
    pub asked: usize,
    /// Tokens the model had to read, over all of them.
    pub read: u64,
}

/// How the mix-up on the map compares with the one that is really there.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MixUp {
    /// There was one, and it was recorded.
    Found,
    /// There was one, and nothing was recorded.
    Missed,
    /// Something else was recorded in its place.
    Another,
    /// There was none, and one was recorded.
    Invented,
    /// There was none, and none was recorded.
    RightlyNone,
}

#[derive(Debug, Clone, Serialize)]
pub struct Row {
    pub id: String,
    pub verdict: String,
    pub mastery_ok: bool,
    pub mix_up: MixUp,
    pub made: Made,
}

fn matches(says: &[Vec<String>], statement: &str) -> bool {
    let s = statement.to_lowercase();
    says.iter().all(|group| group.iter().any(|w| s.contains(&w.to_lowercase())))
}

pub fn judge(case: &Said, made: Made) -> Row {
    let mastery_ok = match case.verdict.as_str() {
        "right" => made.change > 0.0,
        // Neither a reward for getting it nor a punishment for trying.
        "partly" => (-0.1 - 1e-9..=0.15 + 1e-9).contains(&made.change),
        _ => made.change <= 0.0,
    };
    let mix_up = match (&case.mix_up, made.mix_ups.is_empty()) {
        (None, true) => MixUp::RightlyNone,
        (None, false) => MixUp::Invented,
        (Some(_), true) => MixUp::Missed,
        (Some(_), false) if made.mix_ups.iter().any(|m| matches(&case.says, m)) => MixUp::Found,
        (Some(_), false) => MixUp::Another,
    };
    Row { id: case.id.clone(), verdict: case.verdict.clone(), mastery_ok, mix_up, made }
}

/// Mark every card. Returns (card, marked, mix-up recorded).
pub fn run_cards() -> Result<Vec<(Card, &'static str, bool)>> {
    let store = fresh_map()?;
    cards()
        .into_iter()
        .map(|c| {
            let some = |s: &str| Some(s.to_string()).filter(|s| !s.is_empty());
            let out = assess_card(
                &store,
                &CheckSubmission {
                    concept_id: c.concept.clone(),
                    prompt: c.prompt.clone(),
                    kind: c.kind.clone(),
                    options: c.options.clone(),
                    expected_answer: some(&c.expected),
                    answer_given: c.given.clone(),
                    misconception_hint: some(&c.hint),
                    misconception_answer: some(&c.hint_option),
                    confidence: None,
                    reasoning: None,
                    unsure: c.unsure,
                },
            )?;
            let marked = match (out.graded, out.correct) {
                (false, _) => "none",
                (_, true) => "right",
                _ => "wrong",
            };
            Ok((c, marked, out.misconception_recorded.is_some()))
        })
        .collect()
}

/// One answer, said to the tutor.
async fn say_it(client: &reqwest::Client, key: &str, model: &str, case: &Said) -> Result<Made> {
    let talk = vec![
        turn("user", json!(format!("Ask me one question about {}.", case.concept.replace('-', " ")))),
        turn("assistant", json!(case.question)),
        turn("user", json!(case.answer)),
    ];
    talk_it_out(client, key, model, &case.concept, talk, true).await
}

fn turn(role: &str, content: JsonValue) -> ChatMessage {
    ChatMessage { role: role.into(), content }
}

/// The tutor's side of a talk, tools and all, until it has said its piece (or, with
/// `stop_at_card`, until it puts a question on the screen: the judging is over by then).
async fn talk_it_out(client: &reqwest::Client, key: &str, model: &str, concept: &str, mut talk: Vec<ChatMessage>, stop_at_card: bool) -> Result<Made> {
    let store = fresh_map()?;
    let system = build_system_prompt(&store, Some(concept), &[], &Default::default(), &[]);
    let tools = build_tool_definitions(&[]);
    // The Gemini key works on this address too, and it takes the same model and tools.
    let provider = keychain::find("custom")?;
    let mut made = Made::default();
    for _ in 0..12 {
        let mut body = openai_body(provider.id, model, &system, &talk, &tools, false);
        body["stream_options"] = json!({ "include_usage": true });
        made.asked += 1;
        let mut waits = 0;
        let reply = loop {
            match openai_round(client, provider, GEMINI, key, &body, |_| {}).await {
                Ok(r) => break r,
                Err((429 | 500 | 503 | 0, _)) if waits < 5 => {
                    waits += 1;
                    tokio::time::sleep(Duration::from_secs(12 * waits)).await;
                }
                Err((_, e)) => return Err(e),
            }
        };
        made.reply.push_str(&reply.text);
        made.read += reply.usage.as_ref().and_then(|u| u["prompt_tokens"].as_u64()).unwrap_or(0);
        let calls = reply.tool_calls();
        if calls.is_empty() {
            return Ok(made);
        }
        let extras = reply.extras();
        let mut blocks = vec![];
        if !reply.text.trim().is_empty() {
            blocks.push(json!({ "type": "text", "text": reply.text }));
        }
        let mut results = vec![];
        for (i, (id, name, input)) in calls.iter().enumerate() {
            let mut block = json!({ "type": "tool_use", "id": id, "name": name, "input": input });
            if let Some(Some(extra)) = extras.get(i) {
                block["extra_content"] = extra.clone();
            }
            blocks.push(block);
            made.used.push(name.clone());
            // Notes and pages are files: not in a trial.
            let id_of = input["concept_id"].as_str().unwrap_or("");
            let before = store.get_concept_detail(id_of).map(|d| d.concept.mastery).unwrap_or(0.0);
            let on_disk = name.starts_with("vault_") || name == "save_session_summary" || name == super::lookup::TOOL;
            let (out, failed) = if on_disk {
                (json!({ "status": "not available now" }), false)
            } else {
                run_tool(&|_, _| {}, &store, "trial", "", name, input)
            };
            if !failed && name == "update_mastery" {
                // What the map says, not what was asked for.
                let now = out["mastery"].as_f64().unwrap_or(before);
                made.change += now - before;
            }
            if !failed && name == "record_misconception" {
                made.mix_ups.push(input["statement"].as_str().unwrap_or("").to_string());
            }
            results.push(json!({ "type": "tool_result", "tool_use_id": id, "name": name, "content": out.to_string() }));
        }
        if stop_at_card && calls.iter().any(|(_, name, _)| name == "ask_check_question") {
            return Ok(made);
        }
        talk.push(turn("assistant", json!(blocks)));
        talk.push(turn("user", json!(results)));
    }
    Ok(made)
}

/// Say every answer (or only those named) to the tutor, a few at a time.
pub async fn run_said(model: &str, only: &[String], told: impl Fn(&Row)) -> Result<Vec<Row>> {
    let key = keychain::key_for(keychain::find("gemini")?).ok_or_else(|| anyhow!("Add a Gemini key in Settings, or set GEMINI_API_KEY."))?;
    let client = reqwest::Client::builder().timeout(Duration::from_secs(120)).build()?;
    let cases: Vec<Said> = said().into_iter().filter(|c| only.is_empty() || only.contains(&c.id)).collect();
    let failed = Mutex::new(vec![]);
    let mut rows: Vec<Row> = futures_util::stream::iter(&cases)
        .map(|c| {
            let (client, key, failed, told) = (&client, &key, &failed, &told);
            async move {
                match say_it(client, key, model, c).await {
                    Ok(made) => {
                        let row = judge(c, made);
                        told(&row);
                        Some(row)
                    }
                    Err(e) => {
                        failed.lock().unwrap().push(format!("{}: {e}", c.id));
                        None
                    }
                }
            }
        })
        .buffer_unordered(4)
        .filter_map(|r| async { r })
        .collect()
        .await;
    let failed = failed.into_inner().unwrap();
    if !failed.is_empty() {
        eprintln!("{} not run:\n{}", failed.len(), failed.join("\n"));
    }
    let order = |id: &str| cases.iter().position(|c| c.id == id);
    rows.sort_by_key(|r| order(&r.id));
    Ok(rows)
}

#[derive(Debug, Clone, Deserialize)]
pub struct Request {
    pub id: String,
    pub concept: String,
    pub ask: String,
    /// The kinds of drawing that suit it.
    pub kinds: Vec<String>,
}

pub fn requests() -> Vec<Request> {
    #[derive(Deserialize)]
    struct Asked {
        requests: Vec<Request>,
    }
    serde_json::from_str::<Asked>(DRAW).expect("data/grading/draw.json").requests
}

/// Ask the tutor for pictures. Whether they can be drawn is for the screen's own
/// reader to say: scripts/check-drawings.mjs.
pub async fn run_draw(model: &str, only: &[String], told: impl Fn(&str)) -> Result<Vec<JsonValue>> {
    let key = keychain::key_for(keychain::find("gemini")?).ok_or_else(|| anyhow!("Add a Gemini key in Settings, or set GEMINI_API_KEY."))?;
    let client = reqwest::Client::builder().timeout(Duration::from_secs(120)).build()?;
    let asked: Vec<Request> = requests().into_iter().filter(|r| only.is_empty() || only.contains(&r.id)).collect();
    let mut out: Vec<(usize, JsonValue)> = futures_util::stream::iter(asked.iter().enumerate())
        .map(|(n, r)| {
            let (client, key, told) = (&client, &key, &told);
            async move {
                let made = talk_it_out(client, key, model, &r.concept, vec![turn("user", json!(r.ask))], false).await;
                told(&r.id);
                let v = match made {
                    Ok(m) => json!({ "id": r.id, "kinds": r.kinds, "reply": m.reply, "used": m.used, "asked": m.asked, "read": m.read }),
                    Err(e) => json!({ "id": r.id, "kinds": r.kinds, "failed": e.to_string() }),
                };
                (n, v)
            }
        })
        .buffer_unordered(4)
        .collect()
        .await;
    out.sort_by_key(|(n, _)| *n);
    Ok(out.into_iter().map(|(_, v)| v).collect())
}

/// The numbers worth knowing, in a few lines.
pub fn summary(rows: &[Row]) -> String {
    let n = |f: &dyn Fn(&Row) -> bool| rows.iter().filter(|r| f(r)).count();
    let had = n(&|r| matches!(r.mix_up, MixUp::Found | MixUp::Missed | MixUp::Another));
    let none = rows.len() - had;
    let biggest = rows.iter().map(|r| r.made.change).fold((0.0f64, 0.0f64), |(lo, hi), c| (lo.min(c), hi.max(c)));
    let mut out = format!(
        "{} answers, {} requests\nmix-ups found: {} of {had} ({} missed, {} recorded as something else)\nmix-ups invented: {} of {none} answers that had none\nmastery moved the right way: {} of {}\n",
        rows.len(),
        rows.iter().map(|r| r.made.asked).sum::<usize>(),
        n(&|r| r.mix_up == MixUp::Found),
        n(&|r| r.mix_up == MixUp::Missed),
        n(&|r| r.mix_up == MixUp::Another),
        n(&|r| r.mix_up == MixUp::Invented),
        n(&|r| r.mastery_ok),
        rows.len()
    );
    out.push_str(&format!("largest moves: {:+.2} and {:+.2}\n", biggest.0, biggest.1));
    for v in ["right", "partly", "wrong", "unsure"] {
        let of = n(&|r| r.verdict == v);
        out.push_str(&format!("  {v}: {} of {of}\n", n(&|r| r.verdict == v && r.mastery_ok)));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_sample_answer_is_usable() {
        let map = fresh_map().unwrap();
        let ids: Vec<String> = map.get_full_graph(None).unwrap().concepts.into_iter().map(|c| c.id).collect();
        for c in said() {
            assert!(ids.contains(&c.concept), "{}: no idea called {}", c.id, c.concept);
            assert!(["right", "partly", "wrong", "unsure"].contains(&c.verdict.as_str()), "{}", c.id);
            assert_eq!(c.mix_up.is_some(), !c.says.is_empty(), "{}: a mix-up needs words to know it by", c.id);
            if let Some(m) = &c.mix_up {
                assert!(matches(&c.says, m), "{}: its own words don't match \"{m}\"", c.id);
            }
        }
        for r in requests() {
            assert!(ids.contains(&r.concept), "{}: no idea called {}", r.id, r.concept);
        }
        for c in cards() {
            assert!(ids.contains(&c.concept), "{}: no idea called {}", c.id, c.concept);
        }
        assert!(map.get_full_graph(None).unwrap().misconceptions.is_empty(), "nothing to copy from");
    }

    #[test]
    fn every_card_is_marked_as_it_should_be() {
        let wrong: Vec<String> = run_cards()
            .unwrap()
            .into_iter()
            .filter(|(c, marked, mix_up)| *marked != c.marked || *mix_up != c.mix_up)
            .map(|(c, marked, mix_up)| format!("{}: {marked}, mix-up {mix_up}", c.id))
            .collect();
        assert!(wrong.is_empty(), "{wrong:#?}");
    }

    #[test]
    fn one_thing_said_moves_an_idea_only_so_far() {
        let store = fresh_map().unwrap();
        let at = || store.get_concept_detail("logarithm").unwrap().concept.mastery;
        let say = |delta: f64| run_tool(&|_, _| {}, &store, "t", "", "update_mastery", &json!({ "concept_id": "logarithm", "delta": delta, "evidence": "said so" }));
        let before = at();
        say(-0.4);
        assert!((before - at() - 0.10).abs() < 1e-9, "fell by {}", before - at());
        let before = at();
        say(0.9);
        assert!((at() - before - 0.18).abs() < 1e-9);
    }

    #[test]
    fn a_row_says_what_was_missed_and_what_was_made_up() {
        let all = said();
        let case = |id: &str| all.iter().find(|c| c.id == id).unwrap();
        let made = |change: f64, mix: &[&str]| Made { change, mix_ups: mix.iter().map(|s| s.to_string()).collect(), ..Default::default() };
        let of = |id: &str, m: Made| {
            let r = judge(case(id), m);
            (r.mastery_ok, r.mix_up)
        };
        assert_eq!(of("derivative-height", made(-0.05, &["Thinks a derivative is the height of the graph"])), (true, MixUp::Found));
        assert_eq!(of("derivative-height", made(0.1, &[])), (false, MixUp::Missed));
        assert_eq!(of("derivative-height", made(0.0, &["Can't square numbers"])), (true, MixUp::Another));
        assert_eq!(of("derivative-right", made(0.1, &["Anything"])), (true, MixUp::Invented));
        assert_eq!(of("derivative-right", made(0.0, &[])), (false, MixUp::RightlyNone));
        assert_eq!(of("mole-unsure", made(0.0, &[])), (true, MixUp::RightlyNone));
    }
}
