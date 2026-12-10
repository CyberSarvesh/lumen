pub mod agent;
pub mod graph;
pub mod storage;

use crate::agent::assessor::{assess_explanation, assess_submission, AssessorOutcome, CheckSubmission, ExplainOutcome};
use crate::agent::keychain;
use crate::agent::prompt::{ComponentManifest, InteractionEvent};
use crate::agent::{run_agent_turn, ChatMessage};
use crate::graph::types::*;
use crate::graph::GraphStore;
use crate::storage::vault::{self, VaultNote, VaultSuggestion};
use crate::storage::{append_session_log, list_notebook_pages, AgentActionLogEntry, NotebookPage};
use chrono::Utc;
use serde_json::{json, Value as JsonValue};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

pub struct AppState {
    pub store: GraphStore,
    /// (session id, started at) of the lesson in progress; a new lesson replaces it.
    pub session: Mutex<(String, String)>,
    pub conversation: Mutex<Vec<ChatMessage>>,
    pub manifests: Mutex<Vec<ComponentManifest>>,
    pub active_components: Mutex<serde_json::Map<String, JsonValue>>,
    pub recent_events: Mutex<Vec<InteractionEvent>>,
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

/// The lesson in progress: its id (the screen keeps its own copy of the
/// lesson under it) and how many messages the tutor holds.
#[tauri::command]
fn get_lesson(state: State<AppState>) -> JsonValue {
    let n = state.conversation.lock().map(|c| c.len()).unwrap_or(0);
    json!({ "session_id": state.sid(), "started_at": state.started_at(), "messages": n })
}

/// Start a fresh lesson: the tutor forgets the conversation (each reply sends
/// the whole of it, so a long lesson grows slower and dearer), and a new
/// session id begins. Saved session notes and the map are untouched.
#[tauri::command]
fn new_lesson(state: State<AppState>) -> Result<JsonValue, String> {
    if let Ok(mut c) = state.conversation.lock() {
        c.clear();
    }
    let ids = new_session_ids();
    if let Ok(mut s) = state.session.lock() {
        *s = ids.clone();
    }
    storage::clear_current_lesson();
    Ok(json!({ "session_id": ids.0, "started_at": ids.1, "messages": 0 }))
}

#[tauri::command]
fn get_full_graph(state: State<AppState>, subject: Option<String>) -> Result<FullGraphResponse, String> {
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

    let history = {
        let mut conv = state.conversation.lock().map_err(|e| e.to_string())?;
        conv.push(ChatMessage {
            role: "user".to_string(),
            content: JsonValue::String(message),
        });
        conv.clone()
    };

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

    match updated {
        Ok(new_history) => {
            let _ = storage::save_current_lesson(&storage::CurrentLesson {
                session_id: state.sid(),
                started_at: state.started_at(),
                conversation: new_history.clone(),
            });
            if let Ok(mut conv) = state.conversation.lock() {
                *conv = new_history;
            }
            Ok(())
        }
        Err(e) => {
            let _ = app.emit("agent:error", json!({ "error": e.to_string() }));
            Err(e.to_string())
        }
    }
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
    let gemini_src = keychain::provider_key_source(keychain::LlmProvider::Gemini);
    let anthropic_src = keychain::provider_key_source(keychain::LlmProvider::Anthropic);
    let deepseek_src = keychain::provider_key_source(keychain::LlmProvider::DeepSeek);
    json!({
        "configured": keychain::get_active_api_key().is_some(),
        "provider": active.as_str(),
        "model": keychain::active_model_name(active),
        "source": keychain::provider_key_source(active),
        "gemini": { "configured": gemini_src != "none", "source": gemini_src },
        "anthropic": { "configured": anthropic_src != "none", "source": anthropic_src },
        "deepseek": { "configured": deepseek_src != "none", "source": deepseek_src }
    })
}

#[tauri::command]
fn save_api_key(provider: Option<String>, key: String) -> Result<(), String> {
    let p = match provider.as_deref() {
        Some(s) => keychain::LlmProvider::from_str(s).map_err(|e| e.to_string())?,
        None => keychain::get_active_provider(),
    };
    keychain::save_provider_key(p, &key).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_api_key(provider: Option<String>) -> Result<(), String> {
    let p = match provider.as_deref() {
        Some(s) => keychain::LlmProvider::from_str(s).map_err(|e| e.to_string())?,
        None => keychain::get_active_provider(),
    };
    keychain::delete_provider_key(p).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_active_provider(provider: String) -> Result<(), String> {
    let p = keychain::LlmProvider::from_str(&provider).map_err(|e| e.to_string())?;
    keychain::set_active_provider(p).map_err(|e| e.to_string())
}

#[tauri::command]
fn reset_graph_store(app: AppHandle, state: State<AppState>) -> Result<FullGraphResponse, String> {
    let seed_path = GraphStore::resolve_seed_cypher_path();
    let cypher = std::fs::read_to_string(&seed_path)
        .map_err(|e| format!("Failed to read seed.cypher: {}", e))?;
    // Clear existing graph and re-seed cleanly inside the active connection
    state
        .store
        .query("MATCH (n) DETACH DELETE n")
        .map_err(|e| e.to_string())?;
    // Re-apply nodes & edges (skipping CREATE CONSTRAINT if already present)
    let filtered: String = cypher
        .lines()
        .filter(|l| !l.trim().starts_with("CREATE CONSTRAINT"))
        .collect::<Vec<_>>()
        .join("\n");
    state
        .store
        .execute_cypher_script(&filtered)
        .map_err(|e| e.to_string())?;
    state
        .store
        .apply_subject_packs_from(&GraphStore::resolve_packs_dir())
        .map_err(|e| e.to_string())?;
    let full = state.store.get_full_graph(None).map_err(|e| e.to_string())?;
    let _ = app.emit("graph:updated", json!({ "reason": "store_reset" }));
    Ok(full)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let store_path = GraphStore::resolve_store_path();
    let store = GraphStore::open_or_seed(&store_path)
        .expect("Failed to open or seed Relate knowledge graph store");

    // Carry on the lesson that was open when Lumen last closed, if any.
    let (session, conversation) = match storage::load_current_lesson() {
        Some(l) if !l.session_id.is_empty() => ((l.session_id, l.started_at), l.conversation),
        _ => (new_session_ids(), Vec::new()),
    };

    let app_state = AppState {
        store,
        session: Mutex::new(session),
        conversation: Mutex::new(conversation),
        manifests: Mutex::new(Vec::new()),
        active_components: Mutex::new(serde_json::Map::new()),
        recent_events: Mutex::new(Vec::new()),
    };

    tauri::Builder::default()
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            open_external,
            delete_vault_note,
            restore_vault_note,
            rename_vault_note,
            get_lesson,
            new_lesson,
            get_full_graph,
            get_concept_detail,
            get_mastery_history,
            get_learning_path,
            get_startup_recall,
            register_components,
            report_component_state,
            report_interaction_event,
            send_tutor_message,
            submit_check_answer,
            list_notes,
            list_vault_notes,
            save_vault_note,
            create_vault_note,
            list_vault_suggestions,
            vault_note_ties,
            resolve_vault_suggestion,
            explain_vault_note,
            add_concept_from_note,
            remove_learner_concept,
            get_api_key_status,
            save_api_key,
            delete_api_key,
            set_active_provider,
            reset_graph_store,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lumen Tauri application");
}
