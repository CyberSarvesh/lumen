pub mod ask;
pub mod assessor;
pub mod drawing;
pub mod embed;
pub mod keychain;
pub mod lookup;
pub mod models;
pub mod prompt;
pub mod outline;
pub mod redraw;
pub mod trial;

use crate::agent::keychain::{Provider, Wire};
use crate::agent::prompt::{build_system_prompt, ComponentManifest, InteractionEvent};
use crate::graph::GraphStore;
use crate::storage::vault;
use crate::storage::{append_session_log, write_notebook_page, AgentActionLogEntry};
use anyhow::{anyhow, Result};
use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: JsonValue,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolActivity {
    pub id: String,
    pub name: String,
    pub category: String, // "graph" | "component" | "workspace" | "assessor"
    pub input: JsonValue,
    pub output: Option<JsonValue>,
    pub is_error: bool,
}

fn tool_category(name: &str) -> &'static str {
    if name.contains("__") {
        "component"
    } else if matches!(
        name,
        "open_component" | "close_component" | "arrange_layout" | "ask_check_question"
            | "vault_list" | "vault_read" | "vault_create_note" | "vault_suggest_edit" | lookup::TOOL | drawing::TOOL
    ) {
        "workspace"
    } else {
        "graph"
    }
}

/// Build the full tool definitions: Relate graph tools + workspace tools + manifest-derived component tools.
pub fn build_tool_definitions(manifests: &[ComponentManifest]) -> Vec<JsonValue> {
    let mut tools = vec![
        json!({
            "name": "get_subgraph",
            "description": "Query Relate for nodes, misconceptions, and edges around a concept up to depth 1..3.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string", "description": "Concept id in Relate, e.g. 'derivative' or 'gradient-descent'" },
                    "depth": { "type": "integer", "description": "Traversal depth (1-3, default 2)" }
                },
                "required": ["concept_id"]
            }
        }),
        json!({
            "name": "learning_path",
            "description": "Traverse PREREQUISITE_OF edges in Relate to find ordered unmastered prerequisites (mastery < 0.6) leading to target_id. Also lights up the path in the Knowledge Graph view.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "target_id": { "type": "string", "description": "Target concept id, e.g. 'gradient-descent'" }
                },
                "required": ["target_id"]
            }
        }),
        json!({
            "name": "find_bridges",
            "description": "Find mastered concepts (mastery >= 0.7) connected to target_id via APPLIES_TO, RELATED_TO, or PREREQUISITE_OF edges for cross-subject analogies.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" }
                },
                "required": ["target_id"]
            }
        }),
        json!({
            "name": "find_similar_ideas",
            "description": "Vector search in Relate: the ideas closest in meaning to concept_id (cosine over stored embeddings, via a vector index), across all subjects. By default only ideas from OTHER subjects are returned. Each result has `hops`, the number of links between it and concept_id on the learner's map (null = not connected within 4): 1 means already linked; 2 or more, or null, is a connection the map does not yet make and a good bridge to explain. Scores sit in a narrow band, so judge by meaning and hops, not by small score differences.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string", "description": "e.g. 'derivative'" },
                    "limit": { "type": "integer", "description": "How many to return (default 5, max 10)" },
                    "other_subjects_only": { "type": "boolean", "description": "Leave out ideas from the same subject (default true)" }
                },
                "required": ["concept_id"]
            }
        }),
        json!({
            "name": "blocking_misconceptions",
            "description": "Find unresolved Misconception nodes in Relate and all downstream concepts they block. Pass target_id to scope to misconceptions blocking that target, or omit for all.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" }
                }
            }
        }),
        json!({
            "name": "update_mastery",
            "description": "Adjust a concept's mastery (0..1) in Relate inside a transaction and record evidence. Do NOT use for answers to ask_check_question cards: the Assessor already updated mastery for those (except when the result says the answer was not auto-graded).",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string" },
                    "delta": { "type": "number", "description": "Change in mastery for this one piece of evidence: +0.15 for a clear explanation in their own words, +0.05 for a short right answer or a lucky guess, -0.05 for a wrong one, 0 for a slip. At most +0.18 or -0.10 is applied." },
                    "evidence": { "type": "string", "description": "Brief evidence justifying the update" }
                },
                "required": ["concept_id", "delta", "evidence"]
            }
        }),
        json!({
            "name": "record_misconception",
            "description": "Create a new unresolved Misconception node linked to concept_id in Relate (appears live in the Knowledge Graph). Only for a mistaken belief the learner holds: they said it as true, or reasoned from it. A guess they call a guess, a forgotten or muddled word, a slip in arithmetic, a half answer and \"I don't know\" are not beliefs: teach those, and record nothing. Do NOT use for a wrong answer to an ask_check_question card: the Assessor already recorded its misconception_hint.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string" },
                    "statement": { "type": "string", "description": "What the learner believes, in one plain sentence that could be true or false, e.g. \"Heavier things fall faster.\"" }
                },
                "required": ["concept_id", "statement"]
            }
        }),
        json!({
            "name": "resolve_misconception",
            "description": "Mark an existing Misconception node as resolved in Relate after the learner demonstrates understanding.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "misconception_id": { "type": "string" },
                    "evidence": { "type": "string" }
                },
                "required": ["misconception_id", "evidence"]
            }
        }),
        json!({
            "name": "add_concept",
            "description": "Add a new Concept node to the Relate knowledge graph.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "id": { "type": "string" },
                    "name": { "type": "string" },
                    "subject": { "type": "string", "enum": crate::graph::packs::SUBJECTS },
                    "description": { "type": "string" },
                    "mastery": { "type": "number" },
                    "importance": { "type": "number" }
                },
                "required": ["id", "name", "subject", "description"]
            }
        }),
        json!({
            "name": "add_edge",
            "description": "Add a typed relationship between two Concept nodes in Relate.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "from": { "type": "string" },
                    "edge_type": { "type": "string", "enum": ["PREREQUISITE_OF", "PART_OF", "RELATED_TO", "APPLIES_TO", "CONTRASTS_WITH"] },
                    "to": { "type": "string" }
                },
                "required": ["from", "edge_type", "to"]
            }
        }),
        json!({
            "name": "log_check",
            "description": "Log a comprehension check you asked in conversation (not via a card) in Relate, linked to the concept and optionally a revealed misconception. Never use for ask_check_question answers: the Assessor already logged those.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string" },
                    "prompt": { "type": "string" },
                    "kind": { "type": "string", "enum": ["mcq", "numeric", "predict"] },
                    "answer": { "type": "string" },
                    "correct": { "type": "boolean" },
                    "misconception_id": { "type": "string" }
                },
                "required": ["concept_id", "prompt", "kind", "answer", "correct"]
            }
        }),
        json!({
            "name": "suggest_next",
            "description": "Suggest the next best concepts to study based on unresolved misconceptions, prerequisite mastery, importance, and review dates.",
            "input_schema": {
                "type": "object",
                "properties": {}
            }
        }),
        json!({
            "name": "save_session_summary",
            "description": "Save a Session node in Relate linked to covered concepts and write a markdown+KaTeX summary page into notebooks/.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Short scholarly title for the session note" },
                    "summary": { "type": "string", "description": "Concise 1-2 sentence summary stored in Relate" },
                    "markdown_body": { "type": "string", "description": "Markdown + KaTeX summary written to notebooks/" },
                    "concept_ids": { "type": "array", "items": { "type": "string" } }
                },
                "required": ["title", "summary", "markdown_body", "concept_ids"]
            }
        }),
        json!({
            "name": "vault_list",
            "description": "List the learner's vault notes (one Markdown note per idea, Obsidian-style): path, title, linked concept and outgoing [[wikilinks]]. Bodies are not included; use vault_read.",
            "input_schema": { "type": "object", "properties": {} }
        }),
        json!({
            "name": "vault_read",
            "description": "Read one vault note in full.",
            "input_schema": {
                "type": "object",
                "properties": { "path": { "type": "string", "description": "File name from vault_list, e.g. 'derivative.md'" } },
                "required": ["path"]
            }
        }),
        json!({
            "name": "vault_create_note",
            "description": "Create a NEW vault note (never overwrites; use vault_suggest_edit for existing notes). Write Markdown + KaTeX, link related ideas with [[Idea Name]] using names from the map, and keep it short and in plain words. Link it to a map concept with concept_id when there is one.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "title": { "type": "string" },
                    "concept_id": { "type": "string", "description": "Optional map concept this note is about" },
                    "markdown": { "type": "string", "description": "The note body (no front matter)" }
                },
                "required": ["title", "markdown"]
            }
        }),
        json!({
            "name": "vault_suggest_edit",
            "description": "Suggest a rewrite of an EXISTING vault note. The learner sees a before/after and accepts or rejects it; nothing changes until they accept. Give the full new body (no front matter). Keep the learner's own words where they are right; add, correct or connect rather than replace.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "path": { "type": "string" },
                    "markdown": { "type": "string", "description": "The full new body" },
                    "reason": { "type": "string", "description": "One short sentence the learner will see, e.g. 'Adds a worked example and links [[Chain Rule]]'" }
                },
                "required": ["path", "markdown", "reason"]
            }
        }),
        json!({
            "name": "open_component",
            "description": "Open an interactive learning component in the workspace (e.g. 'function_plotter' or 'gradient_descent').",
            "input_schema": {
                "type": "object",
                "properties": {
                    "component_id": { "type": "string" }
                },
                "required": ["component_id"]
            }
        }),
        json!({
            "name": "close_component",
            "description": "Close an open interactive component in the workspace.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "component_id": { "type": "string" }
                },
                "required": ["component_id"]
            }
        }),
        json!({
            "name": "arrange_layout",
            "description": "Arrange the workspace layout: 'single' (focus one component), 'split' (side-by-side components), or 'graph' (switch to Knowledge Graph tab).",
            "input_schema": {
                "type": "object",
                "properties": {
                    "layout": { "type": "string", "enum": ["single", "split", "graph"] }
                },
                "required": ["layout"]
            }
        }),
        json!({
            "name": "ask_check_question",
            "description": "Render an interactive comprehension check card (MCQ, numeric, or predict-the-outcome) in the tutor panel. The Assessor grades the learner's answer and records the Check, mastery change and any misconception in Relate itself, so do not record them again.",
            "input_schema": {
                "type": "object",
                "properties": {
                    "concept_id": { "type": "string" },
                    "kind": { "type": "string", "enum": ["mcq", "numeric", "predict"] },
                    "prompt": { "type": "string" },
                    "options": { "type": "array", "items": { "type": "string" }, "description": "Choices for mcq or predict" },
                    "expected_answer": { "type": "string", "description": "Always provide. For mcq/predict with options: the exact text of the correct option. For numeric: a plain number (e.g. 0.5). Without it the answer cannot be auto-graded." },
                    "misconception_hint": { "type": "string", "description": "One mistaken belief that would lead a learner to a particular wrong answer, stated plainly. Give misconception_answer with it." },
                    "misconception_answer": { "type": "string", "description": "The answer someone holding that belief would give: for options, the exact text of that wrong option; for numeric, the number it leads to. The belief is recorded only if the learner gives this answer, because another wrong answer doesn't show it." }
                },
                "required": ["concept_id", "kind", "prompt"]
            }
        }),
        drawing::definition(),
        lookup::definition(),
    ];

    // Dynamically generate `<componentId>__<action>` tools from registered manifests!
    for m in manifests {
        for (action_name, action_spec) in &m.actions {
            let desc = action_spec
                .get("desc")
                .and_then(|v| v.as_str())
                .unwrap_or("Control component");
            let mut props = serde_json::Map::new();
            let mut req = Vec::new();
            if let Some(args_obj) = action_spec.get("args").and_then(|v| v.as_object()) {
                for (arg_k, arg_t) in args_obj {
                    let t_str = arg_t.as_str().unwrap_or("string");
                    let json_type = match t_str {
                        "number" | "float" | "int" => "number",
                        "boolean" | "bool" => "boolean",
                        "array" => "array",
                        _ => "string",
                    };
                    props.insert(arg_k.clone(), json!({ "type": json_type }));
                    req.push(JsonValue::String(arg_k.clone()));
                }
            }
            tools.push(json!({
                "name": format!("{}__{}", m.id, action_name),
                "description": format!("[{}] {}", m.title, desc),
                "input_schema": {
                    "type": "object",
                    "properties": props,
                    "required": req
                }
            }));
        }
    }

    tools
}

/// Convert Anthropic-format tool schemas into Google AI Studio (Gemini) `functionDeclarations`.
fn build_gemini_function_declarations(tools: &[JsonValue]) -> Vec<JsonValue> {
    tools
        .iter()
        .map(|t| {
            let name = t.get("name").cloned().unwrap_or(json!(""));
            let description = t.get("description").cloned().unwrap_or(json!(""));
            let schema = t.get("input_schema").cloned().unwrap_or(json!({ "type": "object", "properties": {} }));
            // Gemini prefers omitting `parameters` when properties is empty
            let has_props = schema
                .get("properties")
                .and_then(|p| p.as_object())
                .map(|m| !m.is_empty())
                .unwrap_or(false);
            if has_props {
                json!({
                    "name": name,
                    "description": description,
                    "parameters": schema
                })
            } else {
                json!({
                    "name": name,
                    "description": description
                })
            }
        })
        .collect()
}

/// Asking about an idea that was never added is ordinary on a growing map, so
/// the tutor is told what to do rather than shown a failure.
fn off_map(found: anyhow::Result<serde_json::Value>) -> anyhow::Result<serde_json::Value> {
    found.or_else(|e| {
        if e.to_string().contains("not found") {
            Ok(json!({ "on_map": false, "hint": "Not on the map yet. Add it with add_concept first." }))
        } else {
            Err(e)
        }
    })
}

/// The furthest the tutor can move an idea at once. A right card gives up to
/// 0.18, and a confident wrong one takes 0.10.
const MOST_GAINED: f64 = 0.18;
const MOST_LOST: f64 = 0.10;

/// Dispatch a single tool call against Relate or the frontend workspace.
pub fn execute_tool(
    app: &AppHandle,
    store: &GraphStore,
    session_id: &str,
    session_started_at: &str,
    name: &str,
    input: &JsonValue,
) -> (JsonValue, bool) {
    let tell = |event: &str, about: JsonValue| {
        let _ = app.emit(event, about);
    };
    run_tool(&tell, store, session_id, session_started_at, name, input)
}

/// The tools themselves. `tell` passes on what the window should show, so they
/// also run where there is no window (see `trial`).
pub(crate) fn run_tool(
    tell: &dyn Fn(&str, JsonValue),
    store: &GraphStore,
    session_id: &str,
    session_started_at: &str,
    name: &str,
    input: &JsonValue,
) -> (JsonValue, bool) {
    let result: Result<JsonValue> = match name {
        "get_subgraph" => {
            let cid = input.get("concept_id").and_then(|v| v.as_str()).unwrap_or("");
            let depth = input.get("depth").and_then(|v| v.as_u64()).unwrap_or(2) as usize;
            off_map(store.get_subgraph(cid, depth).map(|r| json!(r)))
        }
        "learning_path" => {
            let tid = input.get("target_id").and_then(|v| v.as_str()).unwrap_or("");
            off_map(store.learning_path(tid).map(|r| {
                tell("graph:learning_path", json!(r));
                json!(r)
            }))
        }
        "find_bridges" => {
            let tid = input.get("target_id").and_then(|v| v.as_str()).unwrap_or("");
            off_map(store.find_bridges(tid).map(|r| json!(r)))
        }
        "find_similar_ideas" => {
            let cid = input.get("concept_id").and_then(|v| v.as_str()).unwrap_or("");
            let k = input.get("limit").and_then(|v| v.as_u64()).unwrap_or(5).clamp(1, 10) as usize;
            let other = input.get("other_subjects_only").and_then(|v| v.as_bool()).unwrap_or(true);
            off_map(store.similar_ideas(cid, k, other).map(|r| json!(r)))
        }
        "blocking_misconceptions" => {
            let tid = input.get("target_id").and_then(|v| v.as_str());
            store.blocking_misconceptions(tid).map(|r| json!(r))
        }
        "update_mastery" => {
            let cid = input.get("concept_id").and_then(|v| v.as_str()).unwrap_or("");
            // One thing said in a lesson is only so much evidence, whatever the
            // model makes of it: about as much as a question card.
            let delta = input.get("delta").and_then(|v| v.as_f64()).unwrap_or(0.0).clamp(-MOST_LOST, MOST_GAINED);
            let ev = input.get("evidence").and_then(|v| v.as_str()).unwrap_or("");
            store.update_mastery(cid, delta, ev).map(|r| {
                tell(
                    "graph:updated",
                    json!({ "reason": "mastery_updated", "concept_id": r.id, "mastery": r.mastery }),
                );
                json!(r)
            })
        }
        "record_misconception" => {
            let cid = input.get("concept_id").and_then(|v| v.as_str()).unwrap_or("");
            let stmt = input.get("statement").and_then(|v| v.as_str()).unwrap_or("");
            if store.is_disputed(cid, stmt) {
                return (json!({ "status": "not recorded", "note": "The learner has said this isn't what they think. Take their word for it, and teach the difference if it still matters." }), false);
            }
            store.record_misconception(cid, stmt).map(|r| {
                tell(
                    "graph:updated",
                    json!({ "reason": "misconception_recorded", "concept_id": r.concept_id, "misconception_id": r.id }),
                );
                json!(r)
            })
        }
        "resolve_misconception" => {
            let mid = input.get("misconception_id").and_then(|v| v.as_str()).unwrap_or("");
            let ev = input.get("evidence").and_then(|v| v.as_str()).unwrap_or("");
            store.resolve_misconception(mid, ev).map(|r| {
                tell(
                    "graph:updated",
                    json!({ "reason": "misconception_resolved", "concept_id": r.concept_id, "misconception_id": r.id }),
                );
                json!(r)
            })
        }
        "add_concept" => {
            let id = input.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let cname = input.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let subj = input.get("subject").and_then(|v| v.as_str()).unwrap_or("maths");
            let desc = input.get("description").and_then(|v| v.as_str()).unwrap_or("");
            let mastery = input.get("mastery").and_then(|v| v.as_f64()).unwrap_or(0.1);
            let imp = input.get("importance").and_then(|v| v.as_f64()).unwrap_or(0.6);
            store.add_concept(id, cname, subj, desc, mastery, imp).map(|r| {
                store.mirror_vault(&vault::vault_dir());
                tell(
                    "graph:updated",
                    json!({ "reason": "concept_added", "concept_id": r.id }),
                );
                json!(r)
            })
        }
        "add_edge" => {
            let from = input.get("from").and_then(|v| v.as_str()).unwrap_or("");
            let et = input.get("edge_type").and_then(|v| v.as_str()).unwrap_or("");
            let to = input.get("to").and_then(|v| v.as_str()).unwrap_or("");
            store.add_edge(from, et, to).map(|r| {
                tell(
                    "graph:updated",
                    json!({ "reason": "edge_added", "source": r.source, "target": r.target }),
                );
                json!(r)
            })
        }
        "log_check" => {
            let cid = input.get("concept_id").and_then(|v| v.as_str()).unwrap_or("");
            let pr = input.get("prompt").and_then(|v| v.as_str()).unwrap_or("");
            let kd = input.get("kind").and_then(|v| v.as_str()).unwrap_or("mcq");
            let ans = input.get("answer").and_then(|v| v.as_str()).unwrap_or("");
            let ok = input.get("correct").and_then(|v| v.as_bool()).unwrap_or(false);
            let mid = input.get("misconception_id").and_then(|v| v.as_str());
            store.log_check(cid, pr, kd, ans, ok, mid).map(|r| {
                tell("graph:updated", json!({ "reason": "check_logged", "concept_id": cid }));
                json!(r)
            })
        }
        "suggest_next" => store.suggest_next().map(|r| json!(r)),
        "save_session_summary" => {
            let title = input.get("title").and_then(|v| v.as_str()).unwrap_or("Learning Session");
            let summary = input.get("summary").and_then(|v| v.as_str()).unwrap_or("");
            let body = input.get("markdown_body").and_then(|v| v.as_str()).unwrap_or(summary);
            let concept_ids: Vec<String> = input
                .get("concept_ids")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            let sess_res = store.save_session_summary(session_id, session_started_at, summary, &concept_ids);
            let note_res = write_notebook_page(session_id, title, &concept_ids, body);
            match (sess_res, note_res) {
                (Ok(sess), Ok(note)) => {
                    tell("graph:updated", json!({ "reason": "session_saved", "session_id": sess.id }));
                    tell("notes:updated", json!(note));
                    Ok(json!({ "session": sess, "notebook_file": note.filename }))
                }
                (Err(e), _) | (_, Err(e)) => Err(e),
            }
        }
        "vault_list" => vault::list_notes(&vault::vault_dir()).map(|notes| {
            json!(notes
                .iter()
                .map(|n| json!({ "path": n.path, "title": n.title, "concept": n.concept, "links": n.links }))
                .collect::<Vec<_>>())
        }),
        "vault_read" => {
            let path = input.get("path").and_then(|v| v.as_str()).unwrap_or("");
            vault::read_note(&vault::vault_dir(), path).map(|n| json!({ "path": n.path, "title": n.title, "concept": n.concept, "content": n.content }))
        }
        "vault_create_note" => {
            let title = input.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let concept = input.get("concept_id").and_then(|v| v.as_str());
            let body = input.get("markdown").and_then(|v| v.as_str()).unwrap_or("");
            vault::create_note(&vault::vault_dir(), title, concept, body).map(|n| {
                store.mirror_vault(&vault::vault_dir());
                tell("vault:updated", json!({ "reason": "created", "path": n.path }));
                json!({ "status": "created", "path": n.path, "title": n.title })
            })
        }
        "vault_suggest_edit" => {
            let path = input.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let body = input.get("markdown").and_then(|v| v.as_str()).unwrap_or("");
            let reason = input.get("reason").and_then(|v| v.as_str()).unwrap_or("");
            vault::suggest_edit(&vault::vault_dir(), path, body, reason, None).map(|s| {
                tell("vault:suggestion", json!(s));
                json!({ "status": "waiting_for_learner", "suggestion_id": s.id, "note": "The learner will accept or reject this; do not assume it was applied." })
            })
        }
        drawing::TOOL => drawing::look_up(input),
        "open_component" => {
            let cid = input.get("component_id").and_then(|v| v.as_str()).unwrap_or("");
            tell("agent:workspace_action", json!({ "action": "open", "component_id": cid }));
            Ok(json!({ "status": "opened", "component_id": cid }))
        }
        "close_component" => {
            let cid = input.get("component_id").and_then(|v| v.as_str()).unwrap_or("");
            tell("agent:workspace_action", json!({ "action": "close", "component_id": cid }));
            Ok(json!({ "status": "closed", "component_id": cid }))
        }
        "arrange_layout" => {
            let layout = input.get("layout").and_then(|v| v.as_str()).unwrap_or("single");
            tell("agent:workspace_action", json!({ "action": "layout", "layout": layout }));
            Ok(json!({ "status": "arranged", "layout": layout }))
        }
        "ask_check_question" => {
            let card_id = format!("card-{}", &Uuid::new_v4().to_string()[..8]);
            let mut card = input.clone();
            if let Some(obj) = card.as_object_mut() {
                obj.insert("id".to_string(), json!(card_id));
            }
            tell("agent:check_question", card.clone());
            Ok(json!({ "status": "displayed_to_learner", "card_id": card_id, "note": "Wait for the learner's response before moving on." }))
        }
        other if other.contains("__") => {
            let mut parts = other.splitn(2, "__");
            let comp_id = parts.next().unwrap_or("");
            let action = parts.next().unwrap_or("");
            tell(
                "agent:component_action",
                json!({
                    "component_id": comp_id,
                    "action": action,
                    "args": input
                }),
            );
            Ok(json!({ "status": "dispatched", "component_id": comp_id, "action": action, "args": input }))
        }
        unknown => Err(anyhow!("Unknown tool '{}'", unknown)),
    };

    match result {
        Ok(val) => (val, false),
        Err(e) => (json!({ "error": e.to_string() }), true),
    }
}

/// Dispatch a multi-step streaming agent turn using the active provider (Gemini, DeepSeek or Claude).
pub async fn run_agent_turn(
    app: AppHandle,
    store: GraphStore,
    session_id: String,
    session_started_at: String,
    mut messages: Vec<ChatMessage>,
    focus_concept: Option<String>,
    manifests: Vec<ComponentManifest>,
    active_components: serde_json::Map<String, JsonValue>,
    recent_events: Vec<InteractionEvent>,
) -> Result<Vec<ChatMessage>> {
    let active = keychain::active().ok_or_else(|| {
        anyhow!("No model set up yet. Choose a provider in Settings and add its key, or point Lumen at a local model.")
    })?;

    messages = trim_history(messages, 20, 16);

    let system_prompt = build_system_prompt(
        &store,
        focus_concept.as_deref(),
        &manifests,
        &active_components,
        &recent_events,
    );
    let tools = build_tool_definitions(&manifests);

    let keychain::Active { provider, key, model, base_url } = active;
    let turn = match provider.wire {
        Wire::Gemini => {
            run_gemini_turn(app, store, session_id, session_started_at, key, model, system_prompt, tools, messages).await
        }
        Wire::Anthropic => {
            run_anthropic_turn(app, store, session_id, session_started_at, key, model, system_prompt, tools, messages).await
        }
        Wire::OpenAi => {
            run_openai_turn(app, store, session_id, session_started_at, provider, base_url, key, model, system_prompt, tools, messages).await
        }
    };
    turn.map(|mut said| {
        lookup::forget(&mut said);
        said
    })
}

/// Convert internal `ChatMessage` history into Gemini `contents`.
fn to_gemini_contents(messages: &[ChatMessage]) -> Vec<JsonValue> {
    let mut contents: Vec<JsonValue> = Vec::new();
    for m in messages {
        let role = if m.role == "assistant" { "model" } else { "user" };
        let mut parts = Vec::new();

        match &m.content {
            JsonValue::String(s) => {
                if !s.is_empty() {
                    parts.push(json!({ "text": s }));
                }
            }
            JsonValue::Array(blocks) => {
                for b in blocks {
                    match b.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                        "text" => {
                            if let Some(t) = b.get("text").and_then(|v| v.as_str()) {
                                if !t.is_empty() {
                                    parts.push(json!({ "text": t }));
                                }
                            }
                        }
                        "tool_use" => {
                            let name = b.get("name").and_then(|v| v.as_str()).unwrap_or("");
                            let args = b.get("input").cloned().unwrap_or_else(|| json!({}));
                            let mut part = json!({
                                "functionCall": { "name": name, "args": args }
                            });
                            if let Some(sig) = b.get("thought_signature").and_then(|v| v.as_str()) {
                                part["thoughtSignature"] = json!(sig);
                            }
                            parts.push(part);
                        }
                        "tool_result" => {
                            let name = b.get("name").and_then(|v| v.as_str()).unwrap_or("tool");
                            let content_str = b.get("content").and_then(|v| v.as_str()).unwrap_or("{}");
                            let parsed: JsonValue = serde_json::from_str(content_str)
                                .unwrap_or_else(|_| json!({ "result": content_str }));
                            let resp_obj = if parsed.is_object() {
                                parsed
                            } else {
                                json!({ "result": parsed })
                            };
                            parts.push(json!({
                                "functionResponse": {
                                    "name": name,
                                    "response": resp_obj
                                }
                            }));
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }

        if parts.is_empty() {
            continue;
        }
        if role == "model" && !parts.iter().any(|p| p.get("thoughtSignature").is_some()) {
            if let Some(first) = parts.iter_mut().find(|p| p.get("functionCall").is_some()) {
                first["thoughtSignature"] = json!("skip_thought_signature_validator");
            }
        }
        // A turn that ended quietly after a tool call leaves the history ending
        // in a "user" message (the tool results), and the learner's next message
        // is another. Fold them into one turn rather than sending two in a row.
        if let Some(last) = contents.last_mut() {
            if last["role"] == role {
                if let Some(prev) = last["parts"].as_array_mut() {
                    prev.extend(parts);
                    continue;
                }
            }
        }
        contents.push(json!({ "role": role, "parts": parts }));
    }
    contents
}

/// What to do when a model finishes a round with no text and no tool call.
#[derive(Debug, PartialEq)]
enum EmptyReply {
    /// Ask again once: it is usually a one-off.
    Retry,
    /// The lesson and any check card are already on screen, so end the turn quietly.
    EndQuietly,
    /// Nothing has been said yet: tell the learner.
    Fail,
}

fn on_empty_reply(already_retried: bool, tools_ran_this_turn: bool) -> EmptyReply {
    if !already_retried {
        EmptyReply::Retry
    } else if tools_ran_this_turn {
        EmptyReply::EndQuietly
    } else {
        EmptyReply::Fail
    }
}

/// Google AI Studio (Gemini API) streaming + function-calling loop.
/// Something the learner said (not a tool result riding in a "user" message).
fn is_learner_text(m: &ChatMessage) -> bool {
    if m.role != "user" {
        return false;
    }
    match &m.content {
        JsonValue::String(s) => !s.trim().is_empty(),
        JsonValue::Array(blocks) => {
            blocks.iter().any(|b| b.get("type").and_then(|v| v.as_str()) == Some("text"))
                && !blocks.iter().any(|b| b.get("type").and_then(|v| v.as_str()) == Some("tool_result"))
        }
        _ => false,
    }
}

/// Past `max` messages, keep about the last `keep`, but always start at
/// something the learner said: cutting between a tool call and its result
/// makes Gemini and Anthropic refuse the whole conversation.
fn trim_history(mut messages: Vec<ChatMessage>, max: usize, keep: usize) -> Vec<ChatMessage> {
    if messages.len() <= max {
        return messages;
    }
    let from = messages.len().saturating_sub(keep);
    let start = (from..messages.len())
        .find(|&i| is_learner_text(&messages[i]))
        .or_else(|| (0..from).rev().find(|&i| is_learner_text(&messages[i])))
        .unwrap_or(0);
    messages.split_off(start)
}

/// Tried in order when the chosen Gemini model is gone (404).
const GEMINI_FALLBACKS: &[&str] = &["gemini-3.5-flash", "gemini-3.5-flash-lite"];

async fn run_gemini_turn(
    app: AppHandle,
    store: GraphStore,
    session_id: String,
    session_started_at: String,
    api_key: String,
    model: String,
    system_prompt: String,
    tools: Vec<JsonValue>,
    mut messages: Vec<ChatMessage>,
) -> Result<Vec<ChatMessage>> {
    let client = reqwest::Client::new();
    let fn_decls = build_gemini_function_declarations(&tools);
    // Google retires models for new keys with a 404; fall back rather than
    // leave the tutor dead until someone edits the default.
    let mut models: Vec<String> = vec![model];
    for m in GEMINI_FALLBACKS {
        if !models.iter().any(|x| x == m) {
            models.push(m.to_string());
        }
    }
    let mut model_i = 0;
    let url_for = |m: &str| {
        format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{}:streamGenerateContent?alt=sse&key={}",
            m, api_key
        )
    };

    const MAX_TOOL_ROUNDS: usize = 8;
    let mut read_outside = false;
    let mut round = 0;
    let mut empty_retried = false;
    while round < MAX_TOOL_ROUNDS {
        round += 1;
        let url = url_for(&models[model_i]);
        let body = json!({
            "systemInstruction": {
                "parts": [{ "text": system_prompt }]
            },
            "contents": to_gemini_contents(&messages),
            "tools": [{ "functionDeclarations": fn_decls }],
            "generationConfig": {
                // Thinking models spend part of this on reasoning before
                // any text: 2048 left gemini-3.5-flash with nothing to say.
                "maxOutputTokens": 8192,
                "temperature": 0.4
            }
        });

        let resp = client
            .post(&url)
            .header("content-type", "application/json")
            .json(&body)
            .send()
            .await
            // The address carries the key: keep it out of the message.
            .map_err(|e| anyhow!("Network error calling Google AI Studio: {}", e.without_url()))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            if status == reqwest::StatusCode::NOT_FOUND && model_i + 1 < models.len() {
                eprintln!("[lumen] Gemini model {} unavailable; trying {}", models[model_i], models[model_i + 1]);
                model_i += 1;
                round -= 1;
                continue;
            }
            return Err(anyhow!("Google AI Studio error ({}): {}", status, err_text));
        }

        let mut stream = resp.bytes_stream();
        let mut sse_buf = String::new();
        let mut full_text = String::new();
        let mut tool_calls: Vec<(String, String, JsonValue, Option<String>)> = Vec::new();
        let mut finish = String::new();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| anyhow!("Gemini stream read error: {}", e.without_url()))?;
            sse_buf.push_str(&String::from_utf8_lossy(&chunk));

            // Normalize CRLF -> LF for reliable SSE framing
            if sse_buf.contains('\r') {
                sse_buf = sse_buf.replace("\r\n", "\n");
            }

            while let Some(idx) = sse_buf.find("\n\n") {
                let raw_event = sse_buf[..idx].to_string();
                sse_buf = sse_buf[idx + 2..].to_string();

                let data_lines: Vec<&str> = raw_event
                    .lines()
                    .filter_map(|l| l.strip_prefix("data:").map(|s| s.trim()))
                    .collect();
                if data_lines.is_empty() {
                    continue;
                }
                let data_str = data_lines.join("\n");
                let Ok(ev) = serde_json::from_str::<JsonValue>(&data_str) else {
                    continue;
                };
                if let Some(f) = ev.pointer("/candidates/0/finishReason").and_then(|v| v.as_str()) {
                    finish = f.to_string();
                }
                if let Some(f) = ev.pointer("/promptFeedback/blockReason").and_then(|v| v.as_str()) {
                    finish = format!("blocked: {f}");
                }

                if let Some(parts) = ev
                    .pointer("/candidates/0/content/parts")
                    .and_then(|v| v.as_array())
                {
                    for part in parts {
                        // The model's private reasoning, if it shares any, isn't the reply.
                        if part.get("thought").and_then(|v| v.as_bool()) == Some(true) {
                            continue;
                        }
                        if let Some(t) = part.get("text").and_then(|v| v.as_str()) {
                            if !t.is_empty() {
                                full_text.push_str(t);
                                let _ = app.emit("agent:delta", json!({ "text": t }));
                            }
                        }
                        if let Some(fc) = part.get("functionCall") {
                            let name = fc.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                            let args = fc.get("args").cloned().unwrap_or_else(|| json!({}));
                            let sig = part
                                .get("thoughtSignature")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let id = format!("call-{}", &Uuid::new_v4().to_string()[..8]);
                            tool_calls.push((id, name, args, sig));
                        }
                    }
                }
            }
        }

        if full_text.trim().is_empty() && tool_calls.is_empty() {
            match on_empty_reply(empty_retried, round > 1) {
                EmptyReply::Retry => {
                    eprintln!("[lumen] {} sent an empty reply ({}); asking once more", models[model_i], finish);
                    empty_retried = true;
                    round -= 1;
                    continue;
                }
                EmptyReply::EndQuietly => {
                    eprintln!("[lumen] {} had nothing to add after its tools ({}); ending the turn", models[model_i], finish);
                    let _ = app.emit("agent:done", json!({ "stop_reason": "end_turn", "provider": "gemini" }));
                    break;
                }
                EmptyReply::Fail => {
                    let why = match finish.as_str() {
                        "MAX_TOKENS" => "it ran out of room while thinking".to_string(),
                        "SAFETY" | "RECITATION" | "PROHIBITED_CONTENT" => format!("Google filtered it ({finish})"),
                        "" => "no reason given".to_string(),
                        f => f.to_lowercase(),
                    };
                    return Err(anyhow!("{} sent an empty reply ({}). Ask again, perhaps more simply.", models[model_i], why));
                }
            }
        }
        empty_retried = false;

        let mut content_blocks = Vec::new();
        if !full_text.is_empty() {
            content_blocks.push(json!({ "type": "text", "text": full_text }));
        }
        for (id, name, args, sig) in &tool_calls {
            let mut blk = json!({
                "type": "tool_use",
                "id": id,
                "name": name,
                "input": args
            });
            if let Some(s) = sig {
                blk["thought_signature"] = json!(s);
            }
            content_blocks.push(blk);
        }

        messages.push(ChatMessage {
            role: "assistant".to_string(),
            content: JsonValue::Array(content_blocks),
        });

        if tool_calls.is_empty() {
            let _ = app.emit("agent:done", json!({ "stop_reason": "end_turn", "provider": "gemini" }));
            break;
        }

        let calls = tool_calls.into_iter().map(|(id, name, input, _)| (id, name, input)).collect();
        let tool_results = run_tool_calls(&app, &store, &session_id, &session_started_at, calls, &mut read_outside).await;

        messages.push(ChatMessage {
            role: "user".to_string(),
            content: JsonValue::Array(tool_results),
        });
    }

    Ok(messages)
}

/// Sanitize history for Anthropic (strip Gemini-only helper fields like `thought_signature` or `name` on `tool_result`).
fn to_anthropic_messages(messages: &[ChatMessage]) -> Vec<JsonValue> {
    messages
        .iter()
        .map(|m| {
            let content = match &m.content {
                JsonValue::Array(blocks) => JsonValue::Array(
                    blocks
                        .iter()
                        .map(|b| match b.get("type").and_then(|v| v.as_str()) {
                            Some("tool_use") => json!({
                                "type": "tool_use",
                                "id": b.get("id").cloned().unwrap_or(json!("")),
                                "name": b.get("name").cloned().unwrap_or(json!("")),
                                "input": b.get("input").cloned().unwrap_or(json!({}))
                            }),
                            Some("tool_result") => json!({
                                "type": "tool_result",
                                "tool_use_id": b.get("tool_use_id").cloned().unwrap_or(json!("")),
                                "is_error": b.get("is_error").cloned().unwrap_or(json!(false)),
                                "content": b.get("content").cloned().unwrap_or(json!(""))
                            }),
                            _ => b.clone(),
                        })
                        .collect(),
                ),
                other => other.clone(),
            };
            json!({ "role": m.role, "content": content })
        })
        .collect()
}

/// Anthropic Claude Messages API SSE streaming + tool-use loop.
async fn run_anthropic_turn(
    app: AppHandle,
    store: GraphStore,
    session_id: String,
    session_started_at: String,
    api_key: String,
    model: String,
    system_prompt: String,
    tools: Vec<JsonValue>,
    mut messages: Vec<ChatMessage>,
) -> Result<Vec<ChatMessage>> {
    let client = reqwest::Client::new();

    const MAX_TOOL_ROUNDS: usize = 8;
    let mut read_outside = false;
    for _round in 0..MAX_TOOL_ROUNDS {
        let body = json!({
            "model": model,
            "max_tokens": 2048,
            "stream": true,
            "system": system_prompt,
            "tools": tools,
            "messages": to_anthropic_messages(&messages),
        });

        let resp = client
            .post("https://api.anthropic.com/v1/messages")
            .header("x-api-key", &api_key)
            .header("anthropic-version", "2023-06-01")
            .header("content-type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| anyhow!("Network error calling Claude API: {}", e))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            return Err(anyhow!("Claude API error ({}): {}", status, err_text));
        }

        let mut stream = resp.bytes_stream();
        let mut sse_buf = String::new();
        let mut content_blocks: Vec<JsonValue> = Vec::new();
        let mut current_text = String::new();
        let mut current_tool: Option<(String, String, String)> = None;
        let mut stop_reason = String::new();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| anyhow!("Stream read error: {}", e))?;
            sse_buf.push_str(&String::from_utf8_lossy(&chunk));

            while let Some(idx) = sse_buf.find("\n\n") {
                let raw_event = sse_buf[..idx].to_string();
                sse_buf = sse_buf[idx + 2..].to_string();

                let mut data_line = None;
                for line in raw_event.lines() {
                    if let Some(rest) = line.strip_prefix("data: ") {
                        data_line = Some(rest.trim());
                    }
                }
                let Some(data_str) = data_line else { continue };
                if data_str == "[DONE]" {
                    continue;
                }
                let Ok(ev) = serde_json::from_str::<JsonValue>(data_str) else {
                    continue;
                };

                match ev.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                    "content_block_start" => {
                        if let Some(cb) = ev.get("content_block") {
                            match cb.get("type").and_then(|v| v.as_str()) {
                                Some("text") => current_text.clear(),
                                Some("tool_use") => {
                                    let id = cb.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                    let name = cb.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                                    current_tool = Some((id, name, String::new()));
                                }
                                _ => {}
                            }
                        }
                    }
                    "content_block_delta" => {
                        if let Some(delta) = ev.get("delta") {
                            match delta.get("type").and_then(|v| v.as_str()) {
                                Some("text_delta") => {
                                    if let Some(t) = delta.get("text").and_then(|v| v.as_str()) {
                                        current_text.push_str(t);
                                        let _ = app.emit("agent:delta", json!({ "text": t }));
                                    }
                                }
                                Some("input_json_delta") => {
                                    if let Some(partial) = delta.get("partial_json").and_then(|v| v.as_str()) {
                                        if let Some((_, _, ref mut buf)) = current_tool {
                                            buf.push_str(partial);
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                    "content_block_stop" => {
                        if let Some((id, name, json_buf)) = current_tool.take() {
                            let parsed_input: JsonValue = if json_buf.trim().is_empty() {
                                json!({})
                            } else {
                                serde_json::from_str(&json_buf).unwrap_or_else(|_| json!({}))
                            };
                            content_blocks.push(json!({
                                "type": "tool_use",
                                "id": id,
                                "name": name,
                                "input": parsed_input
                            }));
                        } else if !current_text.is_empty() {
                            content_blocks.push(json!({
                                "type": "text",
                                "text": current_text.clone()
                            }));
                            current_text.clear();
                        }
                    }
                    "message_delta" => {
                        if let Some(sr) = ev
                            .get("delta")
                            .and_then(|d| d.get("stop_reason"))
                            .and_then(|v| v.as_str())
                        {
                            stop_reason = sr.to_string();
                        }
                    }
                    _ => {}
                }
            }
        }

        messages.push(ChatMessage {
            role: "assistant".to_string(),
            content: JsonValue::Array(content_blocks.clone()),
        });

        let tool_uses: Vec<&JsonValue> = content_blocks
            .iter()
            .filter(|b| b.get("type").and_then(|v| v.as_str()) == Some("tool_use"))
            .collect();

        if tool_uses.is_empty() || stop_reason != "tool_use" {
            let _ = app.emit("agent:done", json!({ "stop_reason": stop_reason, "provider": "anthropic" }));
            break;
        }

        let calls = tool_uses
            .iter()
            .map(|tu| {
                (
                    tu.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    tu.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                    tu.get("input").cloned().unwrap_or_else(|| json!({})),
                )
            })
            .collect();
        let tool_results = run_tool_calls(&app, &store, &session_id, &session_started_at, calls, &mut read_outside).await;

        messages.push(ChatMessage {
            role: "user".to_string(),
            content: JsonValue::Array(tool_results),
        });
    }

    Ok(messages)
}

/// Run the model's tool calls in order, telling the screen and the session
/// log about each, and return them as `tool_result` blocks for the history.
async fn run_tool_calls(
    app: &AppHandle,
    store: &GraphStore,
    session_id: &str,
    session_started_at: &str,
    calls: Vec<(String, String, JsonValue)>,
    read_outside: &mut bool,
) -> Vec<JsonValue> {
    let mut tool_results = Vec::new();
    for (id, name, input) in calls {
        // A search is shown as it will be sent, and can be answered from the
        // moment it is shown.
        let looking = name == lookup::TOOL;
        let input = if looking { lookup::tidy(&input) } else { input };
        let hear = looking.then(|| lookup::ask(&app.state::<crate::AppState>().lookup, &id));
        let category = tool_category(&name);
        let _ = app.emit(
            "agent:tool_start",
            json!({ "id": id, "name": name, "input": input, "category": category }),
        );
        let _ = append_session_log(
            session_id,
            AgentActionLogEntry {
                timestamp: Utc::now().to_rfc3339(),
                agent: "tutor".to_string(),
                kind: "tool_call".to_string(),
                name: name.clone(),
                payload: input.clone(),
            },
        );

        // Note every statement Relate runs for this call, so the lesson can show
        // the learner what the tutor asked the graph. It rides on the event only;
        // the model never sees it and the saved history does not hold it.
        let ((output, is_error), queries) = match hear {
            Some(hear) => {
                let done = lookup::look_up(&input, hear).await;
                *read_outside |= done.0.get("found").is_some();
                (done, Vec::new())
            }
            None if *read_outside && lookup::shut_after(&name) => {
                let why = "Not in a reply that has read text from outside. Finish the reply, and offer to do this next.";
                ((json!({ "error": why }), true), Vec::new())
            }
            None => crate::graph::tracing_queries(|| execute_tool(app, store, session_id, session_started_at, &name, &input)),
        };

        let _ = app.emit(
            "agent:tool_result",
            json!({ "id": id, "name": name, "output": output, "is_error": is_error, "category": category, "queries": queries }),
        );
        let _ = append_session_log(
            session_id,
            AgentActionLogEntry {
                timestamp: Utc::now().to_rfc3339(),
                agent: "tutor".to_string(),
                kind: "tool_result".to_string(),
                name: name.clone(),
                payload: output.clone(),
            },
        );

        tool_results.push(json!({
            "type": "tool_result",
            "tool_use_id": id,
            "name": name,
            "is_error": is_error,
            "content": serde_json::to_string(&output).unwrap_or_default()
        }));
    }
    tool_results
}

/// History in the OpenAI chat format: tool calls ride on the assistant
/// message, and each result is its own `tool` message right after. `echo_extra`
/// sends back what a server attached to a call (Gemini-compatible ones require it).
fn to_openai_messages(system_prompt: &str, messages: &[ChatMessage], echo_extra: bool) -> Vec<JsonValue> {
    let mut out = vec![json!({ "role": "system", "content": system_prompt })];
    for m in messages {
        match &m.content {
            JsonValue::String(s) => {
                if !s.is_empty() {
                    out.push(json!({ "role": m.role, "content": s }));
                }
            }
            JsonValue::Array(blocks) => {
                let mut text = String::new();
                let mut calls = Vec::new();
                let mut results = Vec::new();
                for b in blocks {
                    match b.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                        "text" => {
                            if let Some(t) = b.get("text").and_then(|v| v.as_str()) {
                                if !t.is_empty() {
                                    if !text.is_empty() {
                                        text.push_str("\n\n");
                                    }
                                    text.push_str(t);
                                }
                            }
                        }
                        "tool_use" => {
                            let input = b.get("input").cloned().unwrap_or_else(|| json!({}));
                            let mut call = json!({
                                "id": b.get("id").and_then(|v| v.as_str()).unwrap_or(""),
                                "type": "function",
                                "function": {
                                    "name": b.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                                    "arguments": serde_json::to_string(&input).unwrap_or_else(|_| "{}".into())
                                }
                            });
                            if let Some(extra) = b.get("extra_content").filter(|_| echo_extra) {
                                call["extra_content"] = extra.clone();
                            }
                            calls.push(call);
                        }
                        "tool_result" => {
                            let content = match b.get("content") {
                                Some(JsonValue::String(s)) => s.clone(),
                                Some(other) => other.to_string(),
                                None => String::new(),
                            };
                            results.push(json!({
                                "role": "tool",
                                "tool_call_id": b.get("tool_use_id").and_then(|v| v.as_str()).unwrap_or(""),
                                "content": content
                            }));
                        }
                        _ => {}
                    }
                }
                if m.role == "assistant" {
                    if text.is_empty() && calls.is_empty() {
                        continue;
                    }
                    let mut msg = json!({
                        "role": "assistant",
                        "content": if text.is_empty() { JsonValue::Null } else { json!(text) }
                    });
                    if !calls.is_empty() {
                        msg["tool_calls"] = json!(calls);
                    }
                    out.push(msg);
                } else {
                    out.extend(results);
                    if !text.is_empty() {
                        out.push(json!({ "role": "user", "content": text }));
                    }
                }
            }
            _ => {}
        }
    }
    out
}

/// One reply being pieced together from OpenAI-style stream chunks.
#[derive(Default)]
struct OpenAiReply {
    text: String,
    /// (id, name, arguments as JSON text), by the index the stream gives.
    calls: Vec<(String, String, String)>,
    finish: String,
    usage: Option<JsonValue>,
    extra: std::collections::HashMap<usize, JsonValue>,
}

impl OpenAiReply {
    /// Take in one chunk; returns any new reply text to show straight away.
    fn feed(&mut self, ev: &JsonValue) -> Option<String> {
        if let Some(u) = ev.get("usage").filter(|u| !u.is_null()) {
            self.usage = Some(u.clone());
        }
        let choice = ev.pointer("/choices/0")?;
        if let Some(f) = choice.get("finish_reason").and_then(|v| v.as_str()) {
            self.finish = f.to_string();
        }
        let delta = choice.get("delta")?;
        if let Some(tcs) = delta.get("tool_calls").and_then(|v| v.as_array()) {
            for tc in tcs {
                let i = tc
                    .get("index")
                    .and_then(|v| v.as_u64())
                    .map(|i| i as usize)
                    .unwrap_or(self.calls.len());
                while self.calls.len() <= i {
                    self.calls.push(Default::default());
                }
                if let Some(x) = tc.get("extra_content") {
                    self.extra.insert(i, x.clone());
                }
                let c = &mut self.calls[i];
                if let Some(id) = tc.get("id").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                    c.0 = id.to_string();
                }
                if let Some(n) = tc.pointer("/function/name").and_then(|v| v.as_str()) {
                    c.1.push_str(n);
                }
                if let Some(a) = tc.pointer("/function/arguments").and_then(|v| v.as_str()) {
                    c.2.push_str(a);
                }
            }
        }
        let t = delta.get("content").and_then(|v| v.as_str()).filter(|t| !t.is_empty())?;
        self.text.push_str(t);
        Some(t.to_string())
    }

    /// What the server attached to each finished call, in `tool_calls` order.
    fn extras(&self) -> Vec<Option<JsonValue>> {
        self.calls
            .iter()
            .enumerate()
            .filter(|(_, (_, name, _))| !name.is_empty())
            .map(|(i, _)| self.extra.get(&i).cloned())
            .collect()
    }

    /// The finished tool calls, with ids filled in and arguments parsed.
    fn tool_calls(&self) -> Vec<(String, String, JsonValue)> {
        self.calls
            .iter()
            .filter(|(_, name, _)| !name.is_empty())
            .map(|(id, name, args)| {
                let id = if id.is_empty() {
                    format!("call-{}", &Uuid::new_v4().to_string()[..8])
                } else {
                    id.clone()
                };
                let input = if args.trim().is_empty() {
                    json!({})
                } else {
                    serde_json::from_str(args).unwrap_or_else(|_| json!({}))
                };
                (id, name.clone(), input)
            })
            .collect()
    }
}

/// Mistral only accepts tool-call ids of exactly nine letters and digits.
fn short_id(id: &str) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    id.hash(&mut h);
    format!("{:09}", h.finish() % 1_000_000_000)
}

/// The request for one round, with each service's differences applied.
/// `no_reasoning` is set after a server refuses tools while reasoning.
fn openai_body(
    provider_id: &str,
    model: &str,
    system_prompt: &str,
    messages: &[ChatMessage],
    tools: &[JsonValue],
    no_reasoning: bool,
) -> JsonValue {
    let mut history = to_openai_messages(system_prompt, messages, provider_id == "custom");
    if provider_id == "mistral" {
        for m in &mut history {
            if let Some(id) = m.get("tool_call_id").and_then(|v| v.as_str()).map(short_id) {
                m["tool_call_id"] = json!(id);
            }
            if let Some(calls) = m.get_mut("tool_calls").and_then(|v| v.as_array_mut()) {
                for c in calls {
                    let id = short_id(c["id"].as_str().unwrap_or(""));
                    c["id"] = json!(id);
                }
            }
        }
    }
    let oa_tools: Vec<JsonValue> = tools
        .iter()
        .map(|t| {
            json!({
                "type": "function",
                "function": {
                    "name": t.get("name").cloned().unwrap_or(json!("")),
                    "description": t.get("description").cloned().unwrap_or(json!("")),
                    "parameters": t.get("input_schema").cloned()
                        .unwrap_or_else(|| json!({ "type": "object", "properties": {} }))
                }
            })
        })
        .collect();
    let mut body = json!({ "model": model, "messages": history, "stream": true });
    // Some servers refuse an empty list.
    if !oa_tools.is_empty() {
        body["tools"] = json!(oa_tools);
    }
    if provider_id == "openai" {
        // Its newer models refuse `max_tokens` and any temperature but their own.
        body["max_completion_tokens"] = json!(8192);
    } else {
        body["max_tokens"] = json!(8192);
        body["temperature"] = json!(0.4);
    }
    // Others may refuse a field they don't know.
    if matches!(provider_id, "openai" | "deepseek") {
        body["stream_options"] = json!({ "include_usage": true });
    }
    if provider_id == "deepseek" {
        // It thinks unless told not to, and then refuses a history that doesn't
        // send the thinking back, which Lumen doesn't keep.
        body["thinking"] = json!({ "type": "disabled" });
    }
    if provider_id == "vercel" {
        // Left alone the gateway picks by uptime and speed; the same model can
        // cost several times more at one company than another.
        body["providerOptions"] = json!({ "gateway": { "sort": "cost" } });
    }
    if no_reasoning {
        body["reasoning_effort"] = json!("none");
    }
    body
}

/// What to tell the learner when a server says no.
fn openai_error(label: &str, status: u16, detail: &str) -> anyhow::Error {
    let detail: String = detail.chars().take(400).collect();
    let lower = detail.to_lowercase();
    if status == 400 && (lower.contains("context size") || lower.contains("context length") || lower.contains("context_length")) {
        return anyhow!(
            "This model's context is too small: a lesson needs about 16k tokens. In Ollama, start it with OLLAMA_CONTEXT_LENGTH=16384; in LM Studio, raise the context length; otherwise pick a larger model."
        );
    }
    match status {
        401 | 403 => anyhow!("{label} didn't accept the key. Check it in Settings."),
        402 => anyhow!("Your {label} balance has run out. Top it up, or choose another provider."),
        404 => anyhow!("{label} has no such model or address. Pick a model in Settings. ({detail})"),
        429 => anyhow!("{label} is busy or rate-limiting this key. Wait a moment and ask again. ({detail})"),
        _ => anyhow!("{label} error ({status}): {detail}"),
    }
}

/// Send one request and piece the streamed reply together.
async fn openai_round(
    client: &reqwest::Client,
    provider: &Provider,
    base_url: &str,
    key: &str,
    body: &JsonValue,
    mut on_text: impl FnMut(&str),
) -> std::result::Result<OpenAiReply, (u16, anyhow::Error)> {
    let label = provider.label;
    let mut req = client.post(format!("{base_url}/chat/completions")).json(body);
    if !key.is_empty() {
        req = req.bearer_auth(key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| (0, anyhow!("Network error calling {label}: {}", e.without_url())))?;
    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let detail = resp.text().await.unwrap_or_default();
        return Err((status, openai_error(label, status, &detail)));
    }

    let mut stream = resp.bytes_stream();
    let mut sse_buf = String::new();
    let mut reply = OpenAiReply::default();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| (0, anyhow!("{label} stream read error: {}", e.without_url())))?;
        sse_buf.push_str(&String::from_utf8_lossy(&chunk));
        if sse_buf.contains('\r') {
            sse_buf = sse_buf.replace("\r\n", "\n");
        }
        while let Some(idx) = sse_buf.find("\n\n") {
            let raw_event = sse_buf[..idx].to_string();
            sse_buf = sse_buf[idx + 2..].to_string();
            for line in raw_event.lines() {
                let Some(data) = line.strip_prefix("data:").map(|d| d.trim()) else { continue };
                if data == "[DONE]" {
                    continue;
                }
                let Ok(ev) = serde_json::from_str::<JsonValue>(data) else { continue };
                if let Some(t) = reply.feed(&ev) {
                    on_text(&t);
                }
            }
        }
    }
    Ok(reply)
}

/// OpenAI-style streaming + tool-calling loop, for every provider on that wire.
async fn run_openai_turn(
    app: AppHandle,
    store: GraphStore,
    session_id: String,
    session_started_at: String,
    provider: &'static Provider,
    base_url: String,
    api_key: String,
    model: String,
    system_prompt: String,
    tools: Vec<JsonValue>,
    mut messages: Vec<ChatMessage>,
) -> Result<Vec<ChatMessage>> {
    let client = reqwest::Client::new();
    let done = |app: &AppHandle| {
        let _ = app.emit("agent:done", json!({ "stop_reason": "end_turn", "provider": provider.id }));
    };

    const MAX_TOOL_ROUNDS: usize = 8;
    let mut read_outside = false;
    let mut round = 0;
    let mut empty_retried = false;
    let mut no_reasoning = false;
    while round < MAX_TOOL_ROUNDS {
        round += 1;
        let body = openai_body(provider.id, &model, &system_prompt, &messages, &tools, no_reasoning);
        let reply = match openai_round(&client, provider, &base_url, &api_key, &body, |t| {
            let _ = app.emit("agent:delta", json!({ "text": t }));
        })
        .await
        {
            Ok(r) => r,
            Err((400, e)) if !no_reasoning && e.to_string().contains("reasoning_effort") => {
                no_reasoning = true;
                round -= 1;
                continue;
            }
            Err((_, e)) => return Err(e),
        };

        if let Some(u) = &reply.usage {
            eprintln!(
                "[lumen] {} tokens: prompt {} (cached {}), reply {}",
                model,
                u.get("prompt_tokens").and_then(|v| v.as_u64()).unwrap_or(0),
                u.get("prompt_cache_hit_tokens").and_then(|v| v.as_u64()).unwrap_or(0),
                u.get("completion_tokens").and_then(|v| v.as_u64()).unwrap_or(0),
            );
        }

        let tool_calls = reply.tool_calls();
        if reply.text.trim().is_empty() && tool_calls.is_empty() {
            match on_empty_reply(empty_retried, round > 1) {
                EmptyReply::Retry => {
                    empty_retried = true;
                    round -= 1;
                    continue;
                }
                EmptyReply::EndQuietly => {
                    done(&app);
                    break;
                }
                EmptyReply::Fail => {
                    let why = match reply.finish.as_str() {
                        "length" => "it ran out of room",
                        "content_filter" => "it was filtered",
                        "" => "no reason given",
                        f => f,
                    };
                    return Err(anyhow!("{} sent an empty reply ({}). Ask again, perhaps more simply.", model, why));
                }
            }
        }
        empty_retried = false;

        let mut content_blocks = Vec::new();
        if !reply.text.is_empty() {
            content_blocks.push(json!({ "type": "text", "text": reply.text }));
        }
        for ((id, name, input), extra) in tool_calls.iter().zip(reply.extras()) {
            let mut blk = json!({ "type": "tool_use", "id": id, "name": name, "input": input });
            if let Some(x) = extra {
                if let Some(sig) = x.pointer("/google/thought_signature") {
                    blk["thought_signature"] = sig.clone();
                }
                blk["extra_content"] = x;
            }
            content_blocks.push(blk);
        }
        messages.push(ChatMessage {
            role: "assistant".to_string(),
            content: JsonValue::Array(content_blocks),
        });

        if tool_calls.is_empty() {
            done(&app);
            break;
        }

        let tool_results = run_tool_calls(&app, &store, &session_id, &session_started_at, tool_calls, &mut read_outside).await;
        messages.push(ChatMessage {
            role: "user".to_string(),
            content: JsonValue::Array(tool_results),
        });
    }

    Ok(messages)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trimming_never_starts_inside_a_tool_exchange() {
        let msg = |role: &str, content: JsonValue| ChatMessage { role: role.into(), content };
        let mut h = Vec::new();
        for i in 0..8 {
            h.push(msg("user", json!(format!("question {i}"))));
            h.push(msg("assistant", json!([{ "type": "tool_use", "id": format!("c{i}"), "name": "t", "input": {} }])));
            h.push(msg("user", json!([{ "type": "tool_result", "tool_use_id": format!("c{i}"), "content": "{}" }])));
            h.push(msg("assistant", json!([{ "type": "text", "text": "answer" }])));
        }
        h.push(msg("user", json!("last question")));
        let t = trim_history(h, 20, 16);
        assert!(t.len() <= 17 && t.len() >= 13, "kept {}", t.len());
        assert!(is_learner_text(&t[0]));
        assert_eq!(t.last().unwrap().content, json!("last question"));
    }

    #[test]
    fn an_empty_reply_is_retried_once_then_ends_quietly_after_tools() {
        assert_eq!(on_empty_reply(false, true), EmptyReply::Retry);
        assert_eq!(on_empty_reply(false, false), EmptyReply::Retry);
        // The check card is already on screen: no error banner.
        assert_eq!(on_empty_reply(true, true), EmptyReply::EndQuietly);
        // Nothing said at all: the learner is told.
        assert_eq!(on_empty_reply(true, false), EmptyReply::Fail);
    }

    #[test]
    fn gemini_history_never_sends_two_turns_from_the_same_side_in_a_row() {
        let msg = |role: &str, content: JsonValue| ChatMessage { role: role.into(), content };
        let h = vec![
            msg("user", json!("teach me derivatives")),
            msg("assistant", json!([{ "type": "tool_use", "id": "c1", "name": "ask_check_question", "input": {} }])),
            msg("user", json!([{ "type": "tool_result", "tool_use_id": "c1", "name": "ask_check_question", "content": "{\"ok\":true}" }])),
            // the turn ended quietly here, then the learner spoke again
            msg("user", json!("what next?")),
        ];
        let c = to_gemini_contents(&h);
        let roles: Vec<&str> = c.iter().map(|x| x["role"].as_str().unwrap()).collect();
        assert_eq!(roles, ["user", "model", "user"]);
        let last = c[2]["parts"].as_array().unwrap();
        assert!(last[0].get("functionResponse").is_some());
        assert_eq!(last[1]["text"], "what next?");
    }

    #[test]
    fn openai_history_pairs_each_tool_call_with_its_result() {
        let msg = |role: &str, content: JsonValue| ChatMessage { role: role.into(), content };
        let h = vec![
            msg("user", json!("What is a derivative?")),
            msg("assistant", json!([
                { "type": "text", "text": "Let me look." },
                { "type": "tool_use", "id": "c1", "name": "get_concept", "input": { "id": "derivative" } }
            ])),
            msg("user", json!([{ "type": "tool_result", "tool_use_id": "c1", "name": "get_concept", "content": "{\"m\":0.3}" }])),
            msg("assistant", json!([{ "type": "text", "text": "Your map shows 30%." }])),
        ];
        let out = to_openai_messages("sys", &h, false);
        let roles: Vec<&str> = out.iter().map(|m| m["role"].as_str().unwrap()).collect();
        assert_eq!(roles, ["system", "user", "assistant", "tool", "assistant"]);
        assert_eq!(out[2]["content"], "Let me look.");
        assert_eq!(out[2]["tool_calls"][0]["id"], "c1");
        assert_eq!(out[2]["tool_calls"][0]["function"]["arguments"], "{\"id\":\"derivative\"}");
        assert_eq!(out[3]["tool_call_id"], "c1");
        assert_eq!(out[3]["content"], "{\"m\":0.3}");
    }

    #[test]
    fn openai_stream_pieces_together_text_and_split_tool_arguments() {
        let mut r = OpenAiReply::default();
        assert_eq!(r.feed(&json!({ "choices": [{ "delta": { "content": "Hi" } }] })).as_deref(), Some("Hi"));
        r.feed(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "id": "call_a", "function": { "name": "get_concept", "arguments": "{\"id\":" } }
        ] } }] }));
        r.feed(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "function": { "arguments": "\"derivative\"}" } }
        ] } }] }));
        r.feed(&json!({ "choices": [{ "delta": {}, "finish_reason": "tool_calls" }] }));
        r.feed(&json!({ "choices": [], "usage": { "prompt_tokens": 10 } }));
        assert_eq!(r.text, "Hi");
        assert_eq!(r.finish, "tool_calls");
        assert!(r.usage.is_some());
        let calls = r.tool_calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "call_a");
        assert_eq!(calls[0].1, "get_concept");
        assert_eq!(calls[0].2, json!({ "id": "derivative" }));
    }

    #[test]
    fn each_provider_gets_a_request_it_accepts() {
        let h = vec![
            ChatMessage { role: "user".into(), content: json!("hi") },
            ChatMessage { role: "assistant".into(), content: json!([
                { "type": "tool_use", "id": "call-1a2b3c4d", "name": "t", "input": {}, "extra_content": { "google": { "thought_signature": "s" } } }
            ]) },
            ChatMessage { role: "user".into(), content: json!([{ "type": "tool_result", "tool_use_id": "call-1a2b3c4d", "content": "{}" }]) },
        ];
        let openai = openai_body("openai", "m", "sys", &h, &[], false);
        assert!(openai.get("max_tokens").is_none() && openai.get("temperature").is_none());
        assert_eq!(openai["max_completion_tokens"], 8192);
        assert!(openai.get("reasoning_effort").is_none());
        assert_eq!(openai_body("openai", "m", "sys", &h, &[], true)["reasoning_effort"], "none");

        let groq = openai_body("groq", "m", "sys", &h, &[], false);
        assert_eq!(groq["max_tokens"], 8192);
        assert!(groq.get("stream_options").is_none());
        assert!(groq["messages"][2]["tool_calls"][0].get("extra_content").is_none());
        assert!(openai_body("custom", "m", "sys", &h, &[], false)["messages"][2]["tool_calls"][0].get("extra_content").is_some());

        let deepseek = openai_body("deepseek", "deepseek-flash", "sys", &h, &[], false);
        assert_eq!(deepseek["thinking"]["type"], "disabled");
        assert!(groq.get("thinking").is_none(), "others may refuse a field they don't know");

        let vercel = openai_body("vercel", "deepseek/deepseek-v4.1-flash", "sys", &h, &[], false);
        assert_eq!(vercel["providerOptions"]["gateway"]["sort"], "cost");
        assert!(groq.get("providerOptions").is_none() && openai.get("providerOptions").is_none());

        let mistral = openai_body("mistral", "m", "sys", &h, &[], false);
        let id = mistral["messages"][2]["tool_calls"][0]["id"].as_str().unwrap();
        assert!(id.len() == 9 && id.chars().all(|c| c.is_ascii_digit()), "{id}");
        assert_eq!(mistral["messages"][3]["tool_call_id"], id);
    }

    #[test]
    fn gemini_accepts_tool_calls_made_by_another_provider() {
        let h = vec![ChatMessage { role: "assistant".into(), content: json!([
            { "type": "tool_use", "id": "a", "name": "t", "input": {} }
        ]) }];
        assert_eq!(to_gemini_contents(&h)[0]["parts"][0]["thoughtSignature"], "skip_thought_signature_validator");
    }

    #[test]
    fn a_context_that_is_too_small_says_what_to_do() {
        let e = openai_error("Ollama", 400, "request (8049 tokens) exceeds the available context size (4096 tokens)");
        assert!(e.to_string().contains("OLLAMA_CONTEXT_LENGTH"), "{e}");
        assert!(openai_error("Groq", 400, "bad tool").to_string().contains("bad tool"));
        // A 429 can be a plan's refusal as much as a rate limit: keep its words.
        assert!(openai_error("OpenCode", 429, "free models need our tool").to_string().contains("need our tool"));
    }

    /// The OpenAI path against a real server: Gemini speaks it too, so the key
    /// already on this computer is enough. `cargo test live_openai -- --ignored`
    #[test]
    #[ignore = "uses the network and the saved Gemini key"]
    fn live_openai_wire_round_trip() {
        let key = keychain::key_for(keychain::find("gemini").unwrap()).expect("a Gemini key");
        let custom = keychain::find("custom").unwrap();
        let base = "https://generativelanguage.googleapis.com/v1beta/openai";
        let tools = vec![json!({
            "name": "get_mastery", "description": "The learner's mastery of a concept, 0..1.",
            "input_schema": { "type": "object", "properties": { "concept_id": { "type": "string" } }, "required": ["concept_id"] }
        })];
        let system = "You are a tutor. Call get_mastery before answering, then answer in one sentence.";
        let mut h = vec![ChatMessage { role: "user".into(), content: json!("How well do I know the derivative?") }];
        let rt = tokio::runtime::Runtime::new().unwrap();
        let client = reqwest::Client::new();
        rt.block_on(async {
            let body = openai_body(custom.id, "gemini-3.5-flash", system, &h, &tools, false);
            let first = openai_round(&client, custom, base, &key, &body, |_| {}).await.map_err(|(_, e)| e).unwrap();
            let calls = first.tool_calls();
            assert_eq!(calls.len(), 1, "text: {}", first.text);
            let (id, name, input) = calls[0].clone();
            let mut blk = json!({ "type": "tool_use", "id": id, "name": name, "input": input });
            if let Some(x) = first.extras()[0].clone() {
                blk["extra_content"] = x;
            }
            h.push(ChatMessage { role: "assistant".into(), content: json!([blk]) });
            h.push(ChatMessage { role: "user".into(), content: json!([{ "type": "tool_result", "tool_use_id": id, "content": "{\"mastery\":0.3}" }]) });
            let body = openai_body(custom.id, "gemini-3.5-flash", system, &h, &tools, false);
            let mut streamed = String::new();
            openai_round(&client, custom, base, &key, &body, |t| streamed.push_str(t)).await.map_err(|(_, e)| e).unwrap();
            println!("tool: {name} {input}\nreply: {streamed}");
            assert!(!streamed.trim().is_empty());
        });
    }
}
