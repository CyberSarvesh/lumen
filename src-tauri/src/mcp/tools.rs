//! What an AI app may do with the learner's map. These are not the tutor's own
//! tools: nothing here sets a score outright, erases anything or touches notes.

use crate::agent::assessor::{assess_outside, OutsideAnswer, Verdict};
use crate::graph::packs::SUBJECTS;
use crate::graph::types::ConceptNode;
use crate::graph::GraphStore;
use anyhow::{anyhow, ensure, Result};
use serde_json::{json, Value};

/// How many ideas one reading of the map lists.
const LISTED: usize = 150;

/// Something for the open window to show, as (event, payload).
pub type Event = (&'static str, Value);

/// Every tool, in the shape MCP lists them.
pub fn list() -> Vec<Value> {
    let idea = json!({ "type": "string", "description": "The idea's id or name, as read_map gives it" });
    let tool = |name: &str, title: &str, reads: bool, about: &str, props: Value, required: &[&str]| {
        json!({
            "name": name,
            "title": title,
            "description": about,
            "inputSchema": { "type": "object", "properties": props, "required": required, "additionalProperties": false },
            "annotations": { "title": title, "readOnlyHint": reads, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
        })
    };
    vec![
        tool("read_map", "Read the learning map", true,
            "The learner's map in Lumen: every idea on it, how well they understand it now (0-100%, fading with time), and their open mix-ups. Read this before teaching anything.",
            json!({
                "subject": { "type": "string", "enum": SUBJECTS },
                "search": { "type": "string", "description": "Only ideas whose name or description contains this" }
            }), &[]),
        tool("read_idea", "Read one idea", true,
            "One idea in full: understanding, mix-ups, what it rests on, what it unlocks, and the learner's latest answers about it.",
            json!({ "idea": idea }), &["idea"]),
        tool("path_to_idea", "Find the path to an idea", true,
            "What to learn first to reach an idea: the shaky ideas underneath it, foundations first. Lights the path up in the learner's Lumen window.",
            json!({ "idea": idea }), &["idea"]),
        tool("what_next", "Suggest what to study", true,
            "What is worth studying now: good next ideas with reasons, and ideas that are fading and due for a quick recall.",
            json!({}), &[]),
        tool("related_ideas", "Find related ideas", true,
            "Ideas to explain this one through: ones the learner already understands that connect to it, and ones close in meaning from other subjects.",
            json!({ "idea": idea }), &["idea"]),
        tool("add_idea", "Add an idea to the map", false,
            "Put an idea the learner is studying on their map. It starts dark; only answers light it up. Add the foundations it rests on first. Add only what is really being learned. The learner can remove it.",
            json!({
                "name": { "type": "string", "description": "Short name, e.g. 'Chain Rule'" },
                "subject": { "type": "string", "enum": SUBJECTS },
                "description": { "type": "string", "description": "One plain sentence" },
                "rests_on": { "type": "array", "items": { "type": "string" }, "description": "Ideas already on the map (id or name) to understand first" }
            }), &["name", "subject", "description"]),
        tool("record_answer", "Record an answer", false,
            "Record a question you asked the learner and the answer they really gave. This is the only way understanding changes. Never answer for them, never record something they did not say, and record each answer once. Ask one question, wait for the reply, then record it.",
            json!({
                "idea": idea,
                "question": { "type": "string", "description": "The question you asked" },
                "answer": { "type": "string", "description": "The learner's own words, not a summary" },
                "verdict": { "type": "string", "enum": ["correct", "wrong", "unsure"], "description": "Judge the understanding, not the wording. 'unsure' when they said they don't know" },
                "confidence": { "type": "number", "minimum": 0, "maximum": 1, "description": "How sure the learner said they were. Leave out if they didn't say" },
                "mix_up": { "type": "string", "description": "For a wrong answer that shows a mistaken belief: that belief, in one sentence" }
            }), &["idea", "question", "answer", "verdict"]),
    ]
}

/// Do one tool's work. `app` is the name of the app asking.
pub fn call(store: &GraphStore, app: &str, name: &str, args: &Value) -> Result<(Value, Vec<Event>)> {
    // The app may have been open since yesterday.
    store.fade();
    match name {
        "read_map" => read_map(store, args).map(|v| (v, vec![])),
        "read_idea" => read_idea(store, &find(store, args)?.id).map(|v| (v, vec![])),
        "path_to_idea" => {
            let path = store.learning_path(&find(store, args)?.id)?;
            let steps: Vec<Value> = path
                .steps
                .iter()
                .map(|s| json!({ "id": s.id, "name": s.name, "subject": s.subject, "understanding": percent(s.mastery), "mix_ups": s.unresolved_misconceptions }))
                .collect();
            let v = json!({ "idea": path.target_name, "understanding": percent(path.target_mastery), "learn_first": steps });
            Ok((v, vec![("graph:learning_path", json!(path))]))
        }
        "what_next" => {
            let recall = store.get_startup_recall()?;
            let next: Vec<Value> = store
                .suggest_next()?
                .iter()
                .map(|s| json!({ "id": s.id, "name": s.name, "subject": s.subject, "understanding": percent(s.mastery), "why": s.reason }))
                .collect();
            let fading: Vec<Value> = recall
                .due_concepts
                .iter()
                .map(|c| json!({ "id": c.id, "name": c.name, "understanding": percent(c.mastery), "was": percent(c.learned) }))
                .collect();
            Ok((json!({ "good_next": next, "fading": fading, "last_lesson": recall.last_session.map(|s| s.summary) }), vec![]))
        }
        "related_ideas" => {
            let idea = find(store, args)?;
            let known: Vec<Value> = store
                .find_bridges(&idea.id)?
                .iter()
                .map(|b| json!({ "id": b.id, "name": b.name, "subject": b.subject, "understanding": percent(b.mastery) }))
                .collect();
            // Ideas the learner added have no embedding, so nothing to compare.
            let close: Vec<Value> = store
                .similar_ideas(&idea.id, 5, true)
                .unwrap_or_default()
                .iter()
                .map(|s| json!({ "id": s.id, "name": s.name, "subject": s.subject, "already_linked": s.linked }))
                .collect();
            Ok((json!({ "idea": idea.name, "already_understood": known, "close_in_meaning": close }), vec![]))
        }
        "add_idea" => add_idea(store, app, args),
        "record_answer" => record_answer(store, app, args),
        other => Err(anyhow!("Lumen has no tool called '{other}'")),
    }
}

fn percent(mastery: f64) -> i64 {
    (mastery * 100.0).round() as i64
}

/// A text argument, trimmed and kept to a sensible length.
fn text(args: &Value, key: &str, most: usize) -> String {
    args.get(key).and_then(Value::as_str).unwrap_or("").trim().chars().take(most).collect()
}

fn lookup(store: &GraphStore, wanted: &str) -> Result<ConceptNode> {
    let all = store.get_full_graph(None)?.concepts;
    let by_id = all.iter().position(|c| c.id == wanted);
    by_id
        .or_else(|| all.iter().position(|c| c.name.eq_ignore_ascii_case(wanted)))
        .map(|i| all[i].clone())
        .ok_or_else(|| anyhow!("'{wanted}' is not on the map. Use read_map to see what is, or add_idea to add it."))
}

fn find(store: &GraphStore, args: &Value) -> Result<ConceptNode> {
    let wanted = text(args, "idea", 200);
    ensure!(!wanted.is_empty(), "Say which idea.");
    lookup(store, &wanted)
}

fn read_map(store: &GraphStore, args: &Value) -> Result<Value> {
    let subject = text(args, "subject", 40);
    let search = text(args, "search", 200).to_lowercase();
    let map = store.get_full_graph(Some(subject.as_str()).filter(|s| !s.is_empty()))?;
    let mut ideas: Vec<&ConceptNode> = map
        .concepts
        .iter()
        .filter(|c| c.name.to_lowercase().contains(&search) || c.description.to_lowercase().contains(&search))
        .collect();
    let total = ideas.len();
    if total > LISTED {
        ideas.sort_by(|a, b| b.importance.total_cmp(&a.importance));
        ideas.truncate(LISTED);
    }
    let mix_ups: Vec<Value> = map
        .misconceptions
        .iter()
        .filter(|m| !m.resolved && ideas.iter().any(|c| c.id == m.concept_id))
        .map(|m| json!({ "idea": m.concept_id, "belief": m.statement }))
        .collect();
    let listed: Vec<Value> = ideas
        .iter()
        .map(|c| {
            let mut v = json!({ "id": c.id, "name": c.name, "subject": c.subject, "understanding": percent(c.mastery) });
            if c.due_for_review {
                v["fading"] = json!(true);
            }
            v
        })
        .collect();
    let mut out = json!({ "ideas_total": total, "ideas": listed, "open_mix_ups": mix_ups });
    if total > LISTED {
        out["note"] = json!(format!("Showing the {LISTED} most important. Narrow with subject or search."));
    } else if total == 0 && search.is_empty() {
        out["note"] = json!("Nothing here yet. Ask what they want to learn, then add it with add_idea, foundations first.");
    }
    Ok(out)
}

fn read_idea(store: &GraphStore, id: &str) -> Result<Value> {
    let d = store.get_concept_detail(id)?;
    let answers: Vec<Value> = d
        .checks
        .iter()
        .take(5)
        .map(|k| {
            let result = if !k.graded { "not graded" } else if k.correct { "right" } else { "not right" };
            json!({ "question": k.prompt, "answer": k.answer_given, "result": result, "at": k.at })
        })
        .collect();
    let mix_ups: Vec<&str> = d.misconceptions.iter().filter(|m| !m.resolved).map(|m| m.statement.as_str()).collect();
    Ok(json!({
        "id": d.concept.id,
        "name": d.concept.name,
        "subject": d.concept.subject,
        "description": d.concept.description,
        "understanding": percent(d.concept.mastery),
        "was": percent(d.concept.learned),
        "open_mix_ups": mix_ups,
        "rests_on": d.prerequisites,
        "unlocks": d.unlocks,
        "latest_answers": answers,
    }))
}

fn add_idea(store: &GraphStore, app: &str, args: &Value) -> Result<(Value, Vec<Event>)> {
    let name = text(args, "name", 80);
    if let Ok(c) = lookup(store, &name) {
        let v = json!({ "status": "already on the map", "id": c.id, "name": c.name, "understanding": percent(c.mastery) });
        return Ok((v, vec![]));
    }
    let rests_on = args
        .get("rests_on")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .map(|r| lookup(store, r.trim()).map(|c| c.id))
        .collect::<Result<Vec<_>>>()?;
    let mut about = text(args, "description", 400);
    if about.is_empty() {
        about = format!("{name}, added through {app}.");
    }
    let (c, _) = store.add_learner_concept(&name, &text(args, "subject", 40), &about, &rests_on)?;
    let v = json!({ "status": "added", "id": c.id, "name": c.name, "understanding": percent(c.mastery) });
    Ok((v, vec![("graph:updated", json!({ "reason": "concept_added", "concept_id": c.id }))]))
}

fn record_answer(store: &GraphStore, app: &str, args: &Value) -> Result<(Value, Vec<Event>)> {
    let idea = find(store, args)?;
    let verdict = match text(args, "verdict", 20).as_str() {
        "correct" => Verdict::Correct,
        "wrong" => Verdict::Wrong,
        "unsure" => Verdict::Unsure,
        _ => return Err(anyhow!("The verdict must be correct, wrong or unsure.")),
    };
    let answer = OutsideAnswer {
        concept_id: idea.id.clone(),
        question: text(args, "question", 2000),
        answer: text(args, "answer", 4000),
        verdict,
        confidence: args.get("confidence").and_then(Value::as_f64),
        mix_up: Some(text(args, "mix_up", 400)).filter(|m| !m.is_empty()),
        app: app.to_string(),
    };
    let Some(done) = assess_outside(store, &answer)? else {
        let v = json!({ "status": "already recorded", "idea": idea.name, "understanding": percent(idea.mastery) });
        return Ok((v, vec![]));
    };
    let mut v = json!({
        "status": "recorded",
        "idea": idea.name,
        "understanding_before": percent(idea.mastery),
        "understanding": percent(done.new_mastery),
        "mix_up_recorded": done.misconception_recorded.is_some(),
    });
    if done.correct && done.mastery_delta < 0.001 {
        v["note"] = json!("Saved, but this idea has gained all it can from other apps today. Come back to it tomorrow, or check it in Lumen.");
    }
    let event = json!({ "reason": "outside_answer", "concept_id": idea.id, "mastery": done.new_mastery });
    Ok((v, vec![("graph:updated", event)]))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> GraphStore {
        let s = GraphStore::open_memory().unwrap();
        s.add_concept("slope", "Slope", "maths", "Rise over run", 0.3, 0.8).unwrap();
        s
    }

    #[test]
    fn a_lesson_from_an_empty_map() {
        let s = GraphStore::open_memory().unwrap();
        let (map, _) = call(&s, "App", "read_map", &json!({})).unwrap();
        assert_eq!(map["ideas_total"], 0);
        assert!(map["note"].as_str().unwrap().contains("add_idea"));

        call(&s, "App", "add_idea", &json!({ "name": "Slope", "subject": "maths", "description": "Steepness" })).unwrap();
        let (added, events) = call(&s, "App", "add_idea",
            &json!({ "name": "Derivative", "subject": "maths", "description": "Slope at a point", "rests_on": ["slope"] })).unwrap();
        assert_eq!(added["status"], "added");
        assert_eq!(events[0].0, "graph:updated");

        let (path, events) = call(&s, "App", "path_to_idea", &json!({ "idea": "derivative" })).unwrap();
        assert_eq!(path["learn_first"][0]["name"], "Slope");
        assert_eq!(events[0].0, "graph:learning_path");
    }

    #[test]
    fn ideas_go_by_name_or_id_and_adding_one_twice_keeps_it() {
        let s = store();
        assert_eq!(call(&s, "App", "read_idea", &json!({ "idea": "SLOPE" })).unwrap().0["id"], "slope");
        let (v, events) = call(&s, "App", "add_idea", &json!({ "name": "slope", "subject": "maths", "description": "x" })).unwrap();
        assert_eq!((v["status"].as_str().unwrap(), v["understanding"].as_i64().unwrap()), ("already on the map", 30));
        assert!(events.is_empty());
        let e = call(&s, "App", "read_idea", &json!({ "idea": "nothing" })).unwrap_err().to_string();
        assert!(e.contains("read_map"), "{e}");
    }

    #[test]
    fn an_answer_moves_the_map_and_says_where_it_came_from() {
        let s = store();
        let a = json!({ "idea": "slope", "question": "What is slope?", "answer": "rise over run", "verdict": "correct" });
        let (v, events) = call(&s, "App", "record_answer", &a).unwrap();
        assert!(v["understanding"].as_i64() > v["understanding_before"].as_i64());
        assert_eq!(events.len(), 1);
        assert_eq!(call(&s, "App", "record_answer", &a).unwrap().0["status"], "already recorded");
        assert_eq!(s.get_concept_detail("slope").unwrap().checks[0].via.as_deref(), Some("App"));
        let bad = json!({ "idea": "slope", "question": "Q", "answer": "a", "verdict": "great" });
        assert!(call(&s, "App", "record_answer", &bad).is_err());
    }

    /// The map goes to another company's model: only what teaching needs.
    #[test]
    fn nothing_says_where_the_files_are() {
        let s = store();
        for t in list().iter().filter(|t| t["annotations"]["readOnlyHint"] == true) {
            let (v, _) = call(&s, "App", t["name"].as_str().unwrap(), &json!({ "idea": "slope" })).unwrap();
            assert!(!v.to_string().contains("store_path"));
        }
    }

    #[test]
    fn tools_that_set_scores_or_erase_are_not_offered() {
        let s = store();
        for t in ["update_mastery", "resolve_misconception", "remove_learner_concept", "save_session_summary"] {
            assert!(call(&s, "App", t, &json!({})).is_err(), "{t}");
        }
    }
}
