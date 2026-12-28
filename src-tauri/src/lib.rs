pub mod agent;
pub mod graph;
pub mod mcp;
pub mod paths;
pub mod storage;

use crate::agent::assessor::{assess_explanation, assess_submission, start_placed, AssessorOutcome, CheckSubmission, ExplainOutcome};
use crate::agent::keychain;
use crate::graph::import::{ImportPlan, ImportResult, Pick};
use crate::agent::prompt::{ComponentManifest, InteractionEvent};
use crate::agent::{run_agent_turn, ChatMessage};
use crate::graph::types::*;
use crate::graph::GraphStore;
use crate::storage::vault::{self, VaultNote, VaultSuggestion};
use crate::storage::{append_session_log, list_notebook_pages, AgentActionLogEntry, NotebookPage};
use chrono::Utc;
use serde_json::{json, Value as JsonValue};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

pub struct AppState {
    pub store: GraphStore,
    /// (session id, started at) of the lesson in progress; a new lesson replaces it.
    pub session: Mutex<(String, String)>,
    pub conversation: Mutex<Vec<ChatMessage>>,
    /// Drawings corrected while a reply was being written, as (session, before,
    /// after): that reply ends with an older copy of the conversation. Only
    /// touched while `conversation` is held.
    pub swaps: Mutex<Vec<(String, String, String)>>,
    pub manifests: Mutex<Vec<ComponentManifest>>,
    pub active_components: Mutex<serde_json::Map<String, JsonValue>>,
    pub recent_events: Mutex<Vec<InteractionEvent>>,
    /// A search the tutor is asking the learner to allow.
    pub lookup: agent::lookup::Waiting,
    /// The line other AI apps come in on, while the learner allows it.
    pub mcp: Mutex<Option<mcp::link::Link>>,
    /// The last of them to ask for something, and when.
    pub mcp_last: Arc<Mutex<Option<(String, String)>>>,
}

/// Save a picture or film of the map the learner asked for. The file is the
/// request's body and its name is in the `x-name` header. Returns where it went.
#[tauri::command]
async fn save_share(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let name = request
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .ok_or("The file needs a name")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("The file arrived empty".into());
    };
    let dir = storage::shares::folder().map_err(|e| e.to_string())?;
    storage::shares::save(&dir, name, bytes)
        .map(|p| p.display().to_string())
        .map_err(|e| e.to_string())
}

/// Open the folder those pictures and films are saved in.
#[tauri::command]
fn open_shares() -> Result<(), String> {
    show_folder(storage::shares::folder().map_err(|e| e.to_string())?)
}

/// Open the folder map packs are saved in.
#[tauri::command]
fn open_packs_folder() -> Result<(), String> {
    show_folder(storage::shares::packs_folder().map_err(|e| e.to_string())?)
}

/// The plugins the learner added. What each may do is decided on the page.
#[tauri::command]
fn list_plugins() -> storage::plugins::Shelf {
    storage::plugins::shelf(&storage::plugins::folder())
}

#[tauri::command]
fn add_plugin(id: String, text: String) -> Result<(), String> {
    storage::plugins::add(&storage::plugins::folder(), &id, &text).map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_plugin(id: String) -> Result<(), String> {
    storage::plugins::remove(&storage::plugins::folder(), &id).map_err(|e| e.to_string())
}

#[tauri::command]
fn pause_plugin(id: String, paused: bool) -> Result<(), String> {
    storage::plugins::pause(&storage::plugins::folder(), &id, paused).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_plugins_on(on: bool) -> Result<(), String> {
    storage::plugins::set_on(&storage::plugins::folder(), on).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_for_plugin(id: String, value: String) -> Result<(), String> {
    storage::plugins::save(&storage::plugins::folder(), &id, &value).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_for_plugin(id: String) -> Result<Option<String>, String> {
    storage::plugins::load(&storage::plugins::folder(), &id).map_err(|e| e.to_string())
}

fn show_folder(dir: std::path::PathBuf) -> Result<(), String> {
    if !dir.is_dir() {
        return Err("Nothing has been saved yet".into());
    }
    #[cfg(target_os = "windows")]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(all(unix, not(target_os = "macos")))]
    let opener = "xdg-open";
    std::process::Command::new(opener)
        .arg(&dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Open a web or mail link in the system browser. Only http(s) and mailto,
/// passed as one argument (no shell), so a link can never run anything.
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let u = url.trim();
    let lower = u.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:"))
        || u.chars().any(|c| c.is_whitespace() || c == '"')
    {
        return Err("Only web and mail links can be opened".into());
    }
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32");
        c.args(["url.dll,FileProtocolHandler", u]);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(u);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(u);
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

impl AppState {
    fn sid(&self) -> String {
        self.session.lock().map(|g| g.0.clone()).unwrap_or_default()
    }
    fn started_at(&self) -> String {
        self.session.lock().map(|g| g.1.clone()).unwrap_or_default()
    }
}

fn new_session_ids() -> (String, String) {
    (format!("sess-{}", &Uuid::new_v4().to_string()[..8]), Utc::now().to_rfc3339())
}

/// What the frontend needs to show the open lesson.
fn lesson_info(state: &AppState) -> JsonValue {
    let n = state.conversation.lock().map(|c| c.len()).unwrap_or(0);
    let saved = storage::lessons().load(&state.sid()).unwrap_or_default();
    let rebuilt = storage::lessons::page_from(&saved.conversation);
    json!({ "session_id": state.sid(), "started_at": state.started_at(), "messages": n, "screen": saved.screen, "rebuilt": rebuilt })
}

/// Make this the lesson the tutor holds. What instruments showed belonged to
/// the lesson being left.
fn switch_lesson(state: &AppState, session: (String, String), conversation: Vec<ChatMessage>) {
    storage::lessons().set_open(&session.0);
    if let Ok(mut c) = state.conversation.lock() {
        *c = conversation;
    }
    if let Ok(mut s) = state.session.lock() {
        *s = session;
    }
    if let Ok(mut c) = state.active_components.lock() {
        c.clear();
    }
    if let Ok(mut e) = state.recent_events.lock() {
        e.clear();
    }
}

#[tauri::command]
fn get_lesson(state: State<AppState>) -> JsonValue {
    lesson_info(&state)
}

/// Start a fresh lesson: the tutor forgets the conversation (each reply sends
/// the whole of it, so a long lesson grows slower and dearer). The lesson left
/// behind stays in the list.
#[tauri::command]
fn new_lesson(state: State<AppState>) -> JsonValue {
    switch_lesson(&state, new_session_ids(), Vec::new());
    lesson_info(&state)
}

#[tauri::command]
fn list_lessons() -> Vec<storage::lessons::LessonSummary> {
    storage::lessons().list()
}

#[tauri::command]
fn open_lesson(state: State<AppState>, id: String) -> Result<JsonValue, String> {
    let l = storage::lessons().load(&id).ok_or("That lesson is no longer there.")?;
    switch_lesson(&state, (l.session_id, l.started_at), l.conversation);
    Ok(lesson_info(&state))
}

#[tauri::command]
fn delete_lesson(id: String) -> Result<(), String> {
    storage::lessons().delete(&id).map_err(|e| e.to_string())
}

/// Keep the screen's copy of the open lesson.
#[tauri::command]
fn save_lesson(state: State<AppState>, id: String, title: String, screen: JsonValue) -> Result<(), String> {
    if id != state.sid() {
        return Ok(());
    }
    let new = storage::lessons::SavedLesson {
        session_id: id,
        started_at: state.started_at(),
        conversation: state.conversation.lock().map(|c| c.clone()).unwrap_or_default(),
        ..Default::default()
    };
    storage::lessons()
        .update(new, |l| {
            l.title = title;
            l.screen = screen;
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_full_graph(state: State<AppState>, subject: Option<String>) -> Result<FullGraphResponse, String> {
    // The app may have been open since yesterday.
    state.store.fade();
    state
        .store
        .get_full_graph(subject.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_concept_detail(state: State<AppState>, concept_id: String) -> Result<ConceptDetail, String> {
    state
        .store
        .get_concept_detail(&concept_id)
        .map_err(|e| e.to_string())
}

/// Ideas close in meaning to this one in other subjects (a Relate vector search),
/// with how far apart they already are on the map. Empty when no embeddings exist.
#[tauri::command]
fn get_similar_ideas(
    state: State<AppState>,
    concept_id: String,
    limit: Option<usize>,
) -> Result<Vec<graph::vector::SimilarIdea>, String> {
    Ok(state
        .store
        .similar_ideas(&concept_id, limit.unwrap_or(5).clamp(1, 10), true)
        .unwrap_or_default())
}

#[tauri::command]
fn get_mastery_history(
    state: State<AppState>,
    concept_id: Option<String>,
) -> Result<Vec<MasteryPoint>, String> {
    state
        .store
        .mastery_history(concept_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_learning_path(
    app: AppHandle,
    state: State<AppState>,
    target_id: String,
) -> Result<LearningPathResponse, String> {
    let res = state
        .store
        .learning_path(&target_id)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("graph:learning_path", &res);
    Ok(res)
}

#[tauri::command]
fn get_startup_recall(state: State<AppState>) -> Result<StartupRecall, String> {
    state.store.get_startup_recall().map_err(|e| e.to_string())
}

#[tauri::command]
fn register_components(
    state: State<AppState>,
    manifests: Vec<ComponentManifest>,
) -> Result<Vec<ComponentRegistrationResult>, String> {
    let mut results = Vec::new();
    for m in &manifests {
        let r = state
            .store
            .register_component(&m.id, &m.title, &m.concepts)
            .map_err(|e| e.to_string())?;
        results.push(r);
    }
    if let Ok(mut guard) = state.manifests.lock() {
        *guard = manifests;
    }
    Ok(results)
}

#[tauri::command]
fn report_component_state(
    state: State<AppState>,
    component_id: String,
    component_state: JsonValue,
) -> Result<(), String> {
    if let Ok(mut guard) = state.active_components.lock() {
        guard.insert(component_id, component_state);
    }
    Ok(())
}

#[tauri::command]
fn report_interaction_event(
    state: State<AppState>,
    event: InteractionEvent,
) -> Result<(), String> {
    let _ = append_session_log(
        &state.sid(),
        AgentActionLogEntry {
            timestamp: Utc::now().to_rfc3339(),
            agent: "learner".to_string(),
            kind: "interaction".to_string(),
            name: format!("{}:{}", event.component_id, event.event),
            payload: event.payload.clone(),
        },
    );
    if let Ok(mut guard) = state.recent_events.lock() {
        guard.push(event);
        if guard.len() > 30 {
            let drain_to = guard.len() - 20;
            guard.drain(0..drain_to);
        }
    }
    Ok(())
}

#[tauri::command]
async fn send_tutor_message(
    app: AppHandle,
    state: State<'_, AppState>,
    message: String,
    focus_concept: Option<String>,
) -> Result<(), String> {
    let _ = append_session_log(
        &state.sid(),
        AgentActionLogEntry {
            timestamp: Utc::now().to_rfc3339(),
            agent: "learner".to_string(),
            kind: "user_message".to_string(),
            name: "chat".to_string(),
            payload: json!({ "text": message }),
        },
    );

    let known_mix_ups = state.store.mix_up_ids().unwrap_or_default();
    let said = message.clone();
    let history = {
        let mut conv = state.conversation.lock().map_err(|e| e.to_string())?;
        conv.push(ChatMessage {
            role: "user".to_string(),
            content: JsonValue::String(message),
        });
        // This copy already has them.
        state.swaps.lock().map_err(|e| e.to_string())?.clear();
        conv.clone()
    };

    let (asked_in, asked_at) = (state.sid(), state.started_at());

    let manifests = state.manifests.lock().map(|g| g.clone()).unwrap_or_default();
    let active_components = state
        .active_components
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let recent_events = state
        .recent_events
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    let updated = run_agent_turn(
        app.clone(),
        state.store.clone(),
        state.sid(),
        state.started_at(),
        history,
        focus_concept,
        manifests,
        active_components,
        recent_events,
    )
    .await;
    // So "Why does Lumen think this?" can show what was really said.
    if let Err(e) = state.store.keep_their_words(&known_mix_ups, &said) {
        eprintln!("[lumen] could not keep what a mix-up came from: {e}");
    }

    match updated {
        Ok(mut new_history) => {
            let mut conv = state.conversation.lock().map_err(|e| e.to_string())?;
            for (sid, before, after) in state.swaps.lock().map_err(|e| e.to_string())?.drain(..) {
                if sid == asked_in {
                    swap_in(&mut new_history, &before, &after);
                }
            }
            let new = storage::lessons::SavedLesson {
                session_id: asked_in.clone(),
                started_at: asked_at,
                ..Default::default()
            };
            let _ = storage::lessons().update(new, |l| l.conversation = new_history.clone());
            if state.sid() == asked_in {
                *conv = new_history;
            }
            Ok(())
        }
        Err(e) => {
            // Never answered, so it isn't part of the conversation: asked again,
            // it would otherwise be there twice.
            if state.sid() == asked_in {
                if let Ok(mut conv) = state.conversation.lock() {
                    if conv.last().is_some_and(|m| m.role == "user") {
                        conv.pop();
                    }
                }
            }
            let _ = app.emit("agent:error", json!({ "error": e.to_string() }));
            Err(e.to_string())
        }
    }
}

/// The model's corrected version of a drawing the screen couldn't read. The
/// screen checks it before using it.
#[tauri::command]
async fn redraw_drawing(source: String, error: String) -> Result<String, String> {
    agent::redraw::redraw(&source, &error).await.map_err(|e| e.to_string())
}

fn swap_in(conversation: &mut [ChatMessage], before: &str, after: &str) {
    for m in conversation.iter_mut().filter(|m| m.role == "assistant") {
        agent::redraw::swap(&mut m.content, before, after);
    }
}

/// Put a corrected drawing where the broken one was, so the tutor doesn't
/// learn from its own mistake and the lesson reopens with the good one.
#[tauri::command]
fn swap_drawing(state: State<AppState>, session_id: String, before: String, after: String) -> Result<(), String> {
    if before.trim().is_empty() {
        return Ok(());
    }
    let mut conv = state.conversation.lock().map_err(|e| e.to_string())?;
    if state.sid() == session_id {
        swap_in(&mut conv, &before, &after);
    }
    state.swaps.lock().map_err(|e| e.to_string())?.push((session_id.clone(), before.clone(), after.clone()));
    // Deleted meanwhile: nothing to correct.
    let Some(lesson) = storage::lessons().load(&session_id) else { return Ok(()) };
    storage::lessons()
        .update(lesson, |l| {
            swap_in(&mut l.conversation, &before, &after);
            agent::redraw::swap(&mut l.screen, &before, &after);
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn submit_check_answer(
    app: AppHandle,
    state: State<AppState>,
    submission: CheckSubmission,
) -> Result<AssessorOutcome, String> {
    let outcome = assess_submission(&state.store, &state.sid(), &submission)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("agent:assessor_event", &outcome);
    let _ = app.emit(
        "graph:updated",
        json!({
            "reason": "assessor_update",
            "concept_id": outcome.concept_id,
            "mastery": outcome.new_mastery,
            "misconception_id": outcome.misconception_recorded
        }),
    );
    Ok(outcome)
}

/// What a mix-up was recorded from: the question, and the learner's own words.
#[tauri::command]
fn mix_up_reason(state: State<AppState>, id: String) -> Result<graph::disputes::Reason, String> {
    state.store.mix_up_reason(&id).map_err(|e| e.to_string())
}

/// "That's not what I think": take a mix-up off the map, or put it back.
#[tauri::command]
fn dispute_mix_up(app: AppHandle, state: State<AppState>, id: String, disputed: bool) -> Result<(), String> {
    state.store.dispute_mix_up(&id, disputed).map_err(|e| e.to_string())?;
    let _ = app.emit("graph:updated", json!({ "reason": "misconception_disputed" }));
    Ok(())
}

/// A ready-made lesson has seen the learner past a mix-up.
#[tauri::command]
fn clear_mix_up(app: AppHandle, state: State<AppState>, id: String, evidence: String) -> Result<(), String> {
    let m = state.store.resolve_misconception(&id, &evidence).map_err(|e| e.to_string())?;
    let _ = app.emit("graph:updated", json!({ "reason": "misconception_resolved", "concept_id": m.concept_id, "misconception_id": m.id }));
    Ok(())
}

/// Explain it back: grade an explanation of a vault note, written from memory,
/// against the note's key points, and record it on the note's idea.
#[tauri::command]
fn explain_vault_note(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    explanation: String,
) -> Result<ExplainOutcome, String> {
    let note = vault::read_note(&vault::vault_dir(), &path).map_err(|e| e.to_string())?;
    let concept = note
        .concept
        .clone()
        .ok_or_else(|| "Link this note to an idea on your map first, so there is something to light up.".to_string())?;
    let outcome = assess_explanation(&state.store, &state.sid(), &concept, &note.title, &note.body, &explanation)
        .map_err(|e| e.to_string())?;
    let _ = app.emit(
        "graph:updated",
        json!({ "reason": "explain_it_back", "concept_id": outcome.concept_id, "mastery": outcome.new_mastery }),
    );
    Ok(outcome)
}

/// Notes grow the map: add an idea a note links to that isn't on the map yet.
#[tauri::command]
fn add_concept_from_note(
    app: AppHandle,
    state: State<AppState>,
    name: String,
    subject: String,
    description: Option<String>,
    rests_on: Vec<String>,
) -> Result<FullGraphResponse, String> {
    let (concept, _) = state
        .store
        .add_learner_concept(&name, &subject, description.as_deref().unwrap_or(""), &rests_on)
        .map_err(|e| e.to_string())?;
    // A [[link]] that named nothing may name this idea now.
    state.store.mirror_vault(&vault::vault_dir());
    let _ = app.emit("graph:updated", json!({ "reason": "concept_added", "concept_id": concept.id }));
    state.store.get_full_graph(None).map_err(|e| e.to_string())
}

/// Take an idea the learner added back off the map (see
/// `GraphStore::remove_learner_concept` for what may go).
#[tauri::command]
fn remove_learner_concept(
    app: AppHandle,
    state: State<AppState>,
    concept_id: String,
) -> Result<FullGraphResponse, String> {
    let name = state.store.remove_learner_concept(&concept_id).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    let _ = app.emit(
        "graph:updated",
        json!({ "reason": "concept_removed", "concept_id": concept_id, "name": name }),
    );
    state.store.get_full_graph(None).map_err(|e| e.to_string())
}

fn scan_notes(folder: &str) -> Result<storage::import::Scan, String> {
    storage::import::scan(&storage::import::tidy_path(folder), &paths::data_root()).map_err(|e| e.to_string())
}

/// Obsidian vaults to offer. `LUMEN_OBSIDIAN_CONFIG` points elsewhere for testing.
#[tauri::command]
fn list_obsidian_vaults() -> Vec<storage::import::KnownVault> {
    std::env::var_os("LUMEN_OBSIDIAN_CONFIG")
        .map(std::path::PathBuf::from)
        .or_else(|| dirs::config_dir().map(|d| d.join("obsidian").join("obsidian.json")))
        .map(|config| storage::import::obsidian_vaults(&config))
        .unwrap_or_default()
}

/// What importing a folder of notes would do. Async, so a large folder doesn't
/// freeze the window.
#[tauri::command]
async fn preview_notes_import(state: State<'_, AppState>, folder: String) -> Result<ImportPlan, String> {
    state
        .store
        .plan_import(&scan_notes(&folder)?, &vault::vault_dir())
        .map_err(|e| e.to_string())
}

/// Allow or refuse the search the tutor is asking about.
#[tauri::command]
fn answer_look_up(state: State<AppState>, id: String, allow: bool) -> bool {
    agent::lookup::answer(&state.lookup, &id, allow)
}

/// Which model would read a document, if one is set up.
#[tauri::command]
fn document_reader() -> Option<agent::outline::Reader> {
    agent::outline::reader()
}

/// Ask the model what ideas a document holds. Adds nothing. `fresh`: it will
/// start a new map, so what is on this one doesn't matter.
#[tauri::command]
async fn propose_map(state: State<'_, AppState>, title: String, text: String, fresh: bool) -> Result<graph::outline::Proposal, String> {
    let known = if fresh { Vec::new() } else { state.store.get_full_graph(None).map_err(|e| e.to_string())?.concepts };
    agent::outline::propose(&title, &text, &known).await.map_err(|e| e.to_string())
}

/// Add the proposed ideas the learner kept.
#[tauri::command]
fn add_proposed_ideas(app: AppHandle, state: State<AppState>, ideas: Vec<graph::outline::Idea>) -> Result<graph::outline::Added, String> {
    let added = state.store.add_outline(ideas).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    let _ = app.emit("graph:updated", json!({ "reason": "document_added" }));
    Ok(added)
}

/// Read a map pack against this map. Adds nothing. `fresh`: it will start a new
/// map, so what is on this one doesn't matter.
#[tauri::command]
fn read_map_pack(state: State<AppState>, text: String, fresh: bool) -> Result<graph::map_pack::Pack, String> {
    let known = if fresh { Vec::new() } else { state.store.get_full_graph(None).map_err(|e| e.to_string())?.concepts };
    graph::map_pack::read(&text, &known).map_err(|e| e.to_string())
}

/// Add the ideas the learner kept from a map pack.
#[tauri::command]
fn add_map_pack(app: AppHandle, state: State<AppState>, title: String, ideas: Vec<graph::map_pack::PackIdea>) -> Result<graph::outline::Added, String> {
    let added = state.store.add_pack(&title, ideas).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    let _ = app.emit("graph:updated", json!({ "reason": "pack_added" }));
    Ok(added)
}

/// Save part of the map as a pack file. Returns where it went, and what had to be cut or left out.
#[tauri::command]
fn save_map_pack(state: State<AppState>, title: String, by: String, about: String, ideas: Vec<graph::map_pack::Chosen>) -> Result<(String, Vec<String>), String> {
    let (text, problems) = state.store.write_pack(&title, &by, &about, &ideas).map_err(|e| e.to_string())?;
    let dir = storage::shares::packs_folder().map_err(|e| e.to_string())?;
    storage::shares::save_pack(&dir, &title, &text).map(|p| (p.display().to_string(), problems)).map_err(|e| e.to_string())
}

/// Read a friend's study file against this map. Changes nothing.
#[tauri::command]
fn read_study(state: State<AppState>, text: String) -> Result<graph::study::Study, String> {
    let known = state.store.get_full_graph(None).map_err(|e| e.to_string())?.concepts;
    graph::study::read(&text, &known).map_err(|e| e.to_string())
}

/// Save how well the chosen ideas are known, for a friend. Returns where it went, and what was left out.
#[tauri::command]
fn save_study(state: State<AppState>, name: String, ideas: Vec<String>) -> Result<(String, Vec<String>), String> {
    let (text, problems) = state.store.write_study(&name, &ideas).map_err(|e| e.to_string())?;
    let dir = storage::shares::packs_folder().map_err(|e| e.to_string())?;
    storage::shares::save_study(&dir, &name, &text).map(|p| (p.display().to_string(), problems)).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_added_packs(state: State<AppState>) -> Result<Vec<graph::map_pack::AddedPack>, String> {
    state.store.added_packs().map_err(|e| e.to_string())
}

/// Take a pack's ideas off the map, except those the learner has used.
#[tauri::command]
fn remove_map_pack(app: AppHandle, state: State<AppState>, title: String) -> Result<(usize, usize), String> {
    let done = state.store.remove_pack(&title).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    let _ = app.emit("graph:updated", json!({ "reason": "pack_removed" }));
    Ok(done)
}

#[tauri::command]
async fn import_notes(
    app: AppHandle,
    state: State<'_, AppState>,
    folder: String,
    picks: Vec<Pick>,
) -> Result<ImportResult, String> {
    let dir = vault::vault_dir();
    let done = state
        .store
        .apply_import(&scan_notes(&folder)?, &dir, &picks)
        .map_err(|e| e.to_string())?;
    state.store.mirror_vault(&dir);
    let _ = app.emit("graph:updated", json!({ "reason": "notes_imported" }));
    let _ = app.emit("vault:updated", json!({ "reason": "imported" }));
    Ok(done)
}

#[tauri::command]
fn list_notes() -> Result<Vec<NotebookPage>, String> {
    list_notebook_pages().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_vault_notes(state: State<AppState>) -> Result<Vec<VaultNote>, String> {
    let notes = vault::list_notes(&vault::vault_dir()).map_err(|e| e.to_string())?;
    // Reading the vault also refreshes its mirror in Relate (a no-op when
    // nothing changed), so edits made outside Lumen are picked up too.
    if let Err(e) = state.store.sync_notes(&notes) {
        eprintln!("[lumen] could not mirror the vault into Relate: {e}");
    }
    Ok(notes)
}

#[tauri::command]
fn save_vault_note(state: State<AppState>, path: String, content: String) -> Result<VaultNote, String> {
    let note = vault::write_note(&vault::vault_dir(), &path, &content).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    Ok(note)
}

/// Move a note to the vault's .trash folder; the Relate mirror forgets it.
#[tauri::command]
fn delete_vault_note(state: State<AppState>, path: String) -> Result<String, String> {
    let to = vault::trash_note(&vault::vault_dir(), &path).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    Ok(to.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string())
}

/// Undo a delete: the note comes back from the vault's .trash folder.
#[tauri::command]
fn restore_vault_note(state: State<AppState>, trashed: String) -> Result<VaultNote, String> {
    let n = vault::restore_note(&vault::vault_dir(), &trashed).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    Ok(n)
}

/// New title for a note: the file and every [[link]] to it follow.
#[tauri::command]
fn rename_vault_note(state: State<AppState>, path: String, title: String) -> Result<vault::Renamed, String> {
    let r = vault::retitle_note(&vault::vault_dir(), &path, &title).map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    Ok(r)
}

#[tauri::command]
fn create_vault_note(
    state: State<AppState>,
    title: String,
    concept: Option<String>,
    body: Option<String>,
) -> Result<VaultNote, String> {
    let note = vault::create_note(&vault::vault_dir(), &title, concept.as_deref(), body.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    state.store.mirror_vault(&vault::vault_dir());
    Ok(note)
}

/// How a note ties to the rest of the vault, answered by Relate from the
/// notes' mirror (refreshed first, a no-op when nothing changed).
#[tauri::command]
fn vault_note_ties(state: State<AppState>, path: String) -> Result<graph::notes::NoteTies, String> {
    state.store.mirror_vault(&vault::vault_dir());
    state.store.note_ties(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_vault_suggestions() -> Result<Vec<VaultSuggestion>, String> {
    vault::list_suggestions(&vault::vault_dir()).map_err(|e| e.to_string())
}

#[tauri::command]
fn resolve_vault_suggestion(state: State<AppState>, id: String, accept: bool) -> Result<Option<VaultNote>, String> {
    let note = vault::resolve_suggestion(&vault::vault_dir(), &id, accept).map_err(|e| e.to_string())?;
    if note.is_some() {
        state.store.mirror_vault(&vault::vault_dir());
    }
    Ok(note)
}

#[tauri::command]
fn get_api_key_status() -> JsonValue {
    let active = keychain::get_active_provider();
    let providers: Vec<JsonValue> = keychain::PROVIDERS
        .iter()
        .map(|p| {
            json!({
                "id": p.id,
                "label": p.label,
                "note": p.note,
                "configured": keychain::is_configured(p),
                "source": keychain::key_source(p),
                "model": keychain::model_for(p),
                "base_url": keychain::base_url_for(p),
                "env": p.env.first(),
                "takes_key": p.takes_key,
                "needs_key": p.needs_key,
                "custom_url": p.custom_url,
                "key_hint": p.key_hint,
            })
        })
        .collect();
    json!({
        "configured": keychain::active().is_some(),
        "provider": active.id,
        "model": keychain::model_for(active),
        "providers": providers,
    })
}

fn provider(id: &str) -> Result<&'static keychain::Provider, String> {
    keychain::find(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_provider_settings(
    provider_id: String,
    key: Option<String>,
    model: Option<String>,
    base_url: Option<String>,
) -> Result<(), String> {
    keychain::save_settings(provider(&provider_id)?, key.as_deref(), model.as_deref(), base_url.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn list_provider_models(provider_id: String) -> Result<Vec<String>, String> {
    agent::models::list_models(provider(&provider_id)?).await.map_err(|e| e.to_string())
}

/// Ollama or LM Studio, if one is already running on this computer.
#[tauri::command]
async fn find_local_models() -> Vec<agent::models::LocalServer> {
    agent::models::find_local().await
}

#[tauri::command]
fn delete_api_key(provider_id: String) -> Result<(), String> {
    keychain::forget_provider(provider(&provider_id)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_active_provider(provider_id: String) -> Result<(), String> {
    keychain::set_active_provider(provider(&provider_id)?).map_err(|e| e.to_string())
}

/// Let AI apps in, or hang up on them.
fn switch_mcp(app: &AppHandle, on: bool) -> anyhow::Result<()> {
    let state = app.state::<AppState>();
    let mut line = state.mcp.lock().map_err(|e| anyhow::anyhow!("{e}"))?;
    if !on {
        *line = None;
        return Ok(());
    }
    if line.is_some() {
        return Ok(());
    }
    let (app, last) = (app.clone(), state.mcp_last.clone());
    let handler = move |ask: &mcp::link::Ask| {
        if let Ok(mut l) = last.lock() {
            *l = Some((ask.app.clone(), Utc::now().to_rfc3339()));
        }
        let state = app.state::<AppState>();
        let desk = mcp::tools::Desk {
            store: state.store.clone(),
            notes: mcp::sees_notes().then(vault::vault_dir),
            instruments: state.manifests.lock().map(|m| m.clone()).unwrap_or_default(),
            showing: state.active_components.lock().map(|c| c.clone()).unwrap_or_default(),
        };
        match mcp::tools::call(&desk, &ask.app, &ask.tool, &ask.args) {
            Ok((result, events)) => {
                if ask.tool == "add_idea" {
                    // A [[link]] in a note may name this idea now.
                    desk.store.mirror_vault(&vault::vault_dir());
                }
                for (event, payload) in events {
                    let _ = app.emit(event, payload);
                }
                mcp::link::Reply { result, is_error: false }
            }
            Err(e) => mcp::link::Reply { result: json!(e.to_string()), is_error: true },
        }
    };
    *line = Some(mcp::link::open(&mcp::address_file(), Arc::new(handler))?);
    Ok(())
}

#[tauri::command]
fn get_mcp_status(state: State<AppState>) -> JsonValue {
    let last = state.mcp_last.lock().ok().and_then(|l| l.clone());
    json!({
        "on": state.mcp.lock().is_ok_and(|l| l.is_some()),
        "notes": mcp::sees_notes(),
        "setup": mcp::setup(),
        "last": last.map(|(app, at)| json!({ "app": app, "at": at })),
    })
}

#[tauri::command]
fn set_mcp(app: AppHandle, state: State<AppState>, on: bool, notes: bool) -> Result<JsonValue, String> {
    switch_mcp(&app, on).map_err(|e| e.to_string())?;
    mcp::set_switches(on, notes).map_err(|e| e.to_string())?;
    Ok(get_mcp_status(state))
}

#[tauri::command]
fn get_start_state(state: State<AppState>) -> Result<String, String> {
    state.store.start_state().map_err(|e| e.to_string())
}

/// Whether starting over would erase anything of the learner's.
#[tauri::command]
fn holds_their_work(state: State<AppState>) -> Result<bool, String> {
    state.store.holds_their_work().map_err(|e| e.to_string())
}

/// The map there was before the last "Start over", if one was kept.
#[tauri::command]
fn get_kept_map(state: State<AppState>) -> Option<graph::kept::KeptMap> {
    graph::kept::kept(std::path::Path::new(&state.store.store_path_string()))
}

/// Swap it with the map that is open. Lumen closes and opens again to do it.
#[tauri::command]
fn bring_back_map(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    graph::kept::ask_for_it(std::path::Path::new(&state.store.store_path_string())).map_err(|e| e.to_string())?;
    app.restart()
}

/// Begin as a blank learner or the sample one, erasing the map there was.
/// The learner's own notes are never touched; the sample's go when it does.
#[tauri::command]
fn start_learner(app: AppHandle, state: State<AppState>, kind: String) -> Result<FullGraphResponse, String> {
    state.store.keep_before_erasing().map_err(|e| e.to_string())?;
    state.store.start_learner(&kind).map_err(|e| e.to_string())?;
    begun(&app, &state, kind == graph::start::SAMPLE)
}

/// Begin with every idea dark, lit only by a few answers. Erases the map there was, too.
#[tauri::command]
fn start_from_answers(app: AppHandle, state: State<AppState>, levels: Vec<graph::placement::Placed>, answers: Vec<CheckSubmission>) -> Result<FullGraphResponse, String> {
    state.store.keep_before_erasing().map_err(|e| e.to_string())?;
    start_placed(&state.store, &levels, &answers).map_err(|e| e.to_string())?;
    begun(&app, &state, false)
}

/// What every new map needs, however it began.
fn begun(app: &AppHandle, state: &State<AppState>, sample: bool) -> Result<FullGraphResponse, String> {
    if sample {
        paths::install_starter_pages(&paths::data_root()).map_err(|e| e.to_string())?;
    } else if let Err(e) = paths::put_starter_pages_away(&paths::data_root()) {
        eprintln!("[lumen] could not put the sample's pages away: {e}");
    }
    state.store.mirror_vault(&vault::vault_dir());
    let full = state.store.get_full_graph(None).map_err(|e| e.to_string())?;
    let _ = app.emit("graph:updated", json!({ "reason": "store_reset" }));
    Ok(full)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let store_path = GraphStore::resolve_store_path();
    if let Err(e) = graph::kept::swap_if_asked(&store_path) {
        eprintln!("[lumen] could not bring the earlier map back: {e}");
    }
    let store = GraphStore::open_for_app(&store_path)
        .expect("Failed to open the Relate knowledge graph store");

    // Carry on the lesson that was open when Lumen last closed, if any.
    let (session, conversation) = match storage::lessons().open_id() {
        Some(id) => match storage::lessons().load(&id) {
            Some(l) => ((l.session_id, l.started_at), l.conversation),
            None => ((id, Utc::now().to_rfc3339()), Vec::new()),
        },
        None => (new_session_ids(), Vec::new()),
    };

    let app_state = AppState {
        store,
        session: Mutex::new(session),
        conversation: Mutex::new(conversation),
        swaps: Mutex::new(Vec::new()),
        manifests: Mutex::new(Vec::new()),
        active_components: Mutex::new(serde_json::Map::new()),
        recent_events: Mutex::new(Vec::new()),
        lookup: Default::default(),
        mcp: Mutex::new(None),
        mcp_last: Arc::default(),
    };

    tauri::Builder::default()
        .manage(app_state)
        .setup(|app| {
            if mcp::is_on() {
                if let Err(e) = switch_mcp(app.handle(), true) {
                    eprintln!("[lumen] could not let AI apps in: {e}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_external,
            save_share,
            open_shares,
            delete_vault_note,
            restore_vault_note,
            rename_vault_note,
            get_lesson,
            new_lesson,
            list_lessons,
            open_lesson,
            delete_lesson,
            save_lesson,
            get_full_graph,
            get_concept_detail,
            get_similar_ideas,
            get_mastery_history,
            get_learning_path,
            get_startup_recall,
            register_components,
            report_component_state,
            report_interaction_event,
            send_tutor_message,
            redraw_drawing,
            swap_drawing,
            submit_check_answer,
            list_notes,
            list_vault_notes,
            list_obsidian_vaults,
            preview_notes_import,
            import_notes,
            answer_look_up,
            document_reader,
            propose_map,
            add_proposed_ideas,
            read_map_pack,
            add_map_pack,
            save_map_pack,
            read_study,
            save_study,
            list_added_packs,
            remove_map_pack,
            open_packs_folder,
            list_plugins,
            add_plugin,
            remove_plugin,
            pause_plugin,
            set_plugins_on,
            save_for_plugin,
            load_for_plugin,
            save_vault_note,
            create_vault_note,
            list_vault_suggestions,
            vault_note_ties,
            resolve_vault_suggestion,
            explain_vault_note,
            add_concept_from_note,
            remove_learner_concept,
            get_api_key_status,
            save_provider_settings,
            list_provider_models,
            find_local_models,
            delete_api_key,
            set_active_provider,
            get_start_state,
            start_learner,
            start_from_answers,
            holds_their_work,
            mix_up_reason,
            dispute_mix_up,
            clear_mix_up,
            get_kept_map,
            bring_back_map,
            get_mcp_status,
            set_mcp,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Lumen Tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let _ = switch_mcp(app, false);
            }
        });
}
