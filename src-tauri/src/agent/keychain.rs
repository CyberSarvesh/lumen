//! Which model providers Lumen can talk to, and what the learner has set for
//! each. Keys, model choices and server addresses live in the OS keychain.

use anyhow::{anyhow, Result};
use keyring::Entry;

const SERVICE_NAME: &str = "ai.lumen.learninglab";
const PROVIDER_ACCOUNT: &str = "active_llm_provider";

/// How a provider is spoken to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Wire {
    Gemini,
    Anthropic,
    /// OpenAI-style chat completions, which most other services copy.
    OpenAi,
}

/// One row of the provider table. Adding a provider is adding a row.
#[derive(Debug)]
pub struct Provider {
    pub id: &'static str,
    pub label: &'static str,
    pub note: &'static str,
    pub wire: Wire,
    pub base_url: &'static str,
    /// Empty when model names change too often to guess: the learner picks one.
    pub default_model: &'static str,
    pub env: &'static [&'static str],
    pub takes_key: bool,
    pub needs_key: bool,
    /// The learner may point this one at another address.
    pub custom_url: bool,
    pub key_hint: &'static str,
}

const fn hosted(
    id: &'static str,
    label: &'static str,
    note: &'static str,
    base_url: &'static str,
    default_model: &'static str,
    env: &'static [&'static str],
    key_hint: &'static str,
) -> Provider {
    Provider {
        id,
        label,
        note,
        wire: Wire::OpenAi,
        base_url,
        default_model,
        env,
        takes_key: true,
        needs_key: true,
        custom_url: false,
        key_hint,
    }
}

const fn local(
    id: &'static str,
    label: &'static str,
    note: &'static str,
    base_url: &'static str,
) -> Provider {
    Provider {
        id,
        label,
        note,
        wire: Wire::OpenAi,
        base_url,
        default_model: "",
        env: &[],
        takes_key: false,
        needs_key: false,
        custom_url: true,
        key_hint: "",
    }
}

/// In the order a missing key falls back through.
pub static PROVIDERS: [Provider; 14] = [
    Provider {
        id: "gemini",
        label: "Gemini",
        note: "Press Get a key, sign in with Google, press Create API key, then paste it here. Free to start with, and no card needed.",
        wire: Wire::Gemini,
        base_url: "https://generativelanguage.googleapis.com/v1beta",
        default_model: "gemini-3.5-flash",
        env: &["GEMINI_API_KEY", "GOOGLE_API_KEY"],
        takes_key: true,
        needs_key: true,
        custom_url: false,
        key_hint: "AIzaSy...",
    },
    hosted(
        "deepseek",
        "DeepSeek",
        "Prepaid and cheap for long study sessions. From platform.deepseek.com.",
        "https://api.deepseek.com",
        "deepseek-flash",
        &["DEEPSEEK_API_KEY"],
        "sk-...",
    ),
    Provider {
        id: "anthropic",
        label: "Claude",
        note: "An Anthropic key: a strong tutor, and among the more expensive.",
        wire: Wire::Anthropic,
        base_url: "https://api.anthropic.com/v1",
        default_model: "claude-sonnet-5-5",
        env: &["ANTHROPIC_API_KEY"],
        takes_key: true,
        needs_key: true,
        custom_url: false,
        key_hint: "sk-ant-api03-...",
    },
    hosted(
        "openai",
        "OpenAI",
        "Some of the newest models can't use tools this way; if one refuses, pick another.",
        "https://api.openai.com/v1",
        "",
        &["OPENAI_API_KEY"],
        "sk-...",
    ),
    hosted(
        "openrouter",
        "OpenRouter",
        "One key for many companies' models. Choose a model that supports tools.",
        "https://openrouter.ai/api/v1",
        "openrouter/auto",
        &["OPENROUTER_API_KEY"],
        "sk-or-...",
    ),
    hosted(
        "vercel",
        "Vercel AI Gateway",
        "One key for models from many companies, billed through Vercel. Lumen asks it for the cheapest provider of your model. Pick a model that supports tools; names look like anthropic/claude-sonnet-5.",
        "https://ai-gateway.vercel.sh/v1",
        "",
        &["AI_GATEWAY_API_KEY"],
        "Your AI Gateway key",
    ),
    hosted(
        "opencode",
        "OpenCode",
        "Pay as you go, from your OpenCode balance. OpenCode keeps its Go plan and free models for coding tools, so they don't work here.",
        "https://opencode.ai/inference/openai/v1",
        "",
        &["OPENCODE_API_KEY"],
        "Your OpenCode API key",
    ),
    hosted(
        "groq",
        "Groq",
        "Very fast open models, with a free tier that has tight limits.",
        "https://api.groq.com/openai/v1",
        "",
        &["GROQ_API_KEY"],
        "gsk_...",
    ),
    hosted(
        "mistral",
        "Mistral",
        "Mistral's own models.",
        "https://api.mistral.ai/v1",
        "mistral-large-latest",
        &["MISTRAL_API_KEY"],
        "Your Mistral key",
    ),
    hosted(
        "xai",
        "xAI",
        "Grok models.",
        "https://api.x.ai/v1",
        "",
        &["XAI_API_KEY"],
        "xai-...",
    ),
    hosted(
        "together",
        "Together",
        "Open models. Choose one that can use tools (also called function calling).",
        "https://api.together.ai/v1",
        "",
        &["TOGETHER_API_KEY"],
        "Your Together key",
    ),
    local(
        "ollama",
        "Ollama",
        "Runs on your computer, with no key. Choose a model whose page on ollama.com says \"tools\", and give it room for a whole lesson: in Ollama's settings, set the context length to 16k or more.",
        "http://localhost:11434/v1",
    ),
    local(
        "lmstudio",
        "LM Studio",
        "Runs on your computer, with no key. Load a model marked for tool use, set its context length to 16k or more so it can hold a whole lesson, then start the local server.",
        "http://localhost:1234/v1",
    ),
    Provider {
        id: "custom",
        label: "Custom",
        note: "Any OpenAI-compatible server: give its address (up to /v1) and a model. A key only if it asks for one.",
        wire: Wire::OpenAi,
        base_url: "",
        default_model: "",
        env: &["LUMEN_CUSTOM_API_KEY"],
        takes_key: true,
        needs_key: false,
        custom_url: true,
        key_hint: "Key, if the server needs one",
    },
];

pub fn find(id: &str) -> Result<&'static Provider> {
    let id = id.trim().to_lowercase();
    let id = match id.as_str() {
        "claude" => "anthropic",
        "google" => "gemini",
        "grok" => "xai",
        "ai-gateway" | "aigateway" | "vercel-ai-gateway" => "vercel",
        "opencode-zen" | "zen" => "opencode",
        other => other,
    };
    PROVIDERS.iter().find(|p| p.id == id).ok_or_else(|| {
        let known: Vec<&str> = PROVIDERS.iter().map(|p| p.id).collect();
        anyhow!(
            "Unsupported provider '{}'. Use one of: {}.",
            id,
            known.join(", ")
        )
    })
}

fn env_non_empty(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// Where keys and choices are kept. `LUMEN_KEYCHAIN` names another place, so a
/// test copy never reads or changes the real ones.
fn service() -> String {
    env_non_empty("LUMEN_KEYCHAIN").map(|name| format!("{SERVICE_NAME}.{name}")).unwrap_or_else(|| SERVICE_NAME.to_string())
}

fn keychain_get(account: &str) -> Option<String> {
    Entry::new(&service(), account)
        .ok()
        .and_then(|e| e.get_password().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn keychain_set(account: &str, value: &str) -> Result<()> {
    let entry =
        Entry::new(&service(), account).map_err(|e| anyhow!("Keychain unavailable: {}", e))?;
    entry
        .set_password(value.trim())
        .map_err(|e| anyhow!("Failed to write OS keychain: {}", e))
}

fn keychain_delete(account: &str) -> Result<()> {
    let entry =
        Entry::new(&service(), account).map_err(|e| anyhow!("Keychain unavailable: {}", e))?;
    let _ = entry.delete_credential();
    Ok(())
}

fn key_account(p: &Provider) -> String {
    format!("{}_api_key", p.id)
}
fn model_account(p: &Provider) -> String {
    format!("{}_model", p.id)
}
fn url_account(p: &Provider) -> String {
    format!("{}_base_url", p.id)
}

pub fn key_for(p: &Provider) -> Option<String> {
    p.env
        .iter()
        .find_map(|n| env_non_empty(n))
        .or_else(|| keychain_get(&key_account(p)))
}

pub fn key_source(p: &Provider) -> &'static str {
    if p.env.iter().any(|n| env_non_empty(n).is_some()) {
        "env"
    } else if keychain_get(&key_account(p)).is_some() {
        "keychain"
    } else {
        "none"
    }
}

/// The model set for this provider itself: its env var, else the saved choice.
fn own_model(p: &Provider) -> Option<String> {
    env_non_empty(&format!("LUMEN_{}_MODEL", p.id.to_uppercase()))
        .or_else(|| keychain_get(&model_account(p)))
        .filter(|m| !is_retired(p, m))
}

/// Names DeepSeek switched off in July 2026. One saved before then would fail
/// every lesson, so the default takes over.
fn is_retired(p: &Provider, model: &str) -> bool {
    p.id == "deepseek" && matches!(model, "deepseek-chat" | "deepseek-reasoner")
}

/// `LUMEN_MODEL`, else this provider's own choice, else its default (which may be empty).
pub fn model_for(p: &Provider) -> String {
    env_non_empty("LUMEN_MODEL")
        .or_else(|| own_model(p))
        .unwrap_or_else(|| p.default_model.to_string())
}

pub fn base_url_for(p: &Provider) -> String {
    p.custom_url
        .then(|| keychain_get(&url_account(p)))
        .flatten()
        .unwrap_or_else(|| p.base_url.to_string())
}

fn ready(p: &Provider, has_key: bool, model: &str, base_url: &str) -> bool {
    (has_key || !p.needs_key) && !model.is_empty() && !base_url.is_empty()
}

/// Whether the tutor could use this provider as things stand.
pub fn is_configured(p: &Provider) -> bool {
    // A keyless provider counts only once the learner has chosen its model, so
    // a stray LUMEN_MODEL doesn't make a server that isn't running look ready.
    let model = if p.needs_key || env_non_empty("LUMEN_PROVIDER").as_deref() == Some(p.id) {
        model_for(p)
    } else {
        own_model(p).unwrap_or_default()
    };
    ready(p, key_for(p).is_some(), &model, &base_url_for(p))
}

/// The provider to use: `LUMEN_PROVIDER`, else the learner's saved choice if it
/// is set up, else the first one that is.
pub fn get_active_provider() -> &'static Provider {
    if let Some(p) = env_non_empty("LUMEN_PROVIDER").and_then(|s| find(&s).ok()) {
        return p;
    }
    if let Some(p) = keychain_get(PROVIDER_ACCOUNT).and_then(|s| find(&s).ok()) {
        if is_configured(p) {
            return p;
        }
    }
    PROVIDERS
        .iter()
        .find(|p| is_configured(p))
        .unwrap_or(&PROVIDERS[0])
}

pub fn set_active_provider(p: &Provider) -> Result<()> {
    keychain_set(PROVIDER_ACCOUNT, p.id)
}

/// Everything a turn needs to reach the model.
pub struct Active {
    pub provider: &'static Provider,
    /// Empty for a server that takes no key.
    pub key: String,
    pub model: String,
    pub base_url: String,
}

pub fn active() -> Option<Active> {
    let chosen = get_active_provider();
    let p = if is_configured(chosen) {
        chosen
    } else {
        PROVIDERS.iter().find(|p| is_configured(p))?
    };
    Some(Active {
        provider: p,
        key: key_for(p).unwrap_or_default(),
        model: model_for(p),
        base_url: base_url_for(p),
    })
}

/// A server address the learner typed, tidied. A key is never sent unencrypted
/// to another machine.
pub fn check_base_url(raw: &str, has_key: bool) -> Result<String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let url = reqwest::Url::parse(trimmed)
        .map_err(|_| anyhow!("That isn't a web address. It should look like https://host/v1"))?;
    let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    match url.scheme() {
        "https" => {}
        "http" if loopback || !has_key => {}
        "http" => {
            return Err(anyhow!(
                "Use https: with http your key would cross the network unencrypted."
            ))
        }
        _ => return Err(anyhow!("The address must start with https:// or http://")),
    }
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() {
        return Err(anyhow!(
            "Leave names, passwords and ?query parts out of the address."
        ));
    }
    Ok(trimmed.to_string())
}

/// Save whatever was given (`None` leaves it alone, `""` forgets a model or
/// address), and make this the tutor if that leaves it ready to use.
pub fn save_settings(
    p: &'static Provider,
    key: Option<&str>,
    model: Option<&str>,
    base_url: Option<&str>,
) -> Result<()> {
    let key = key.map(str::trim).filter(|k| !k.is_empty() && p.takes_key);
    if let Some(raw) = base_url.filter(|_| p.custom_url) {
        let has_key = key.is_some() || key_for(p).is_some();
        let next = if raw.trim().is_empty() {
            String::new()
        } else {
            check_base_url(raw, has_key)?
        };
        let before = keychain_get(&url_account(p));
        // A key saved for one server is not handed to another.
        if key.is_none() && before.is_some() && before.as_deref() != Some(next.as_str()) {
            keychain_delete(&key_account(p))?;
        }
        if next.is_empty() {
            keychain_delete(&url_account(p))?;
        } else {
            keychain_set(&url_account(p), &next)?;
        }
    }
    if let Some(k) = key {
        keychain_set(&key_account(p), k)?;
    }
    if let Some(m) = model {
        if m.trim().is_empty() {
            keychain_delete(&model_account(p))?;
        } else {
            keychain_set(&model_account(p), m)?;
        }
    }
    if is_configured(p) {
        set_active_provider(p)?;
    }
    Ok(())
}

/// Forget the key; for a server that takes none, forget how to reach it.
pub fn forget_provider(p: &Provider) -> Result<()> {
    if p.takes_key {
        keychain_delete(&key_account(p))
    } else {
        keychain_delete(&model_account(p))?;
        keychain_delete(&url_account(p))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_provider_has_its_own_id_and_can_be_looked_up() {
        for p in &PROVIDERS {
            assert!(std::ptr::eq(find(p.id).unwrap(), p), "{}", p.id);
        }
        assert_eq!(find(" Claude ").unwrap().id, "anthropic");
        assert_eq!(find("grok").unwrap().id, "xai");
        assert_eq!(find("AI-Gateway").unwrap().id, "vercel");
        assert_eq!(find("vercel").unwrap().base_url, "https://ai-gateway.vercel.sh/v1");
        assert_eq!(find("Zen").unwrap().base_url, "https://opencode.ai/inference/openai/v1");
        assert!(find("nobody").is_err());
    }

    #[test]
    fn ready_means_a_model_an_address_and_a_key_where_one_is_needed() {
        let openai = find("openai").unwrap();
        assert!(!ready(openai, false, "m", openai.base_url));
        assert!(!ready(openai, true, "", openai.base_url));
        assert!(ready(openai, true, "m", openai.base_url));
        let ollama = find("ollama").unwrap();
        assert!(ready(ollama, false, "m", ollama.base_url));
        assert!(!ready(find("custom").unwrap(), false, "m", ""));
    }

    #[test]
    fn a_retired_model_name_gives_way_to_the_default() {
        let deepseek = find("deepseek").unwrap();
        assert!(is_retired(deepseek, "deepseek-chat"));
        assert!(!is_retired(deepseek, deepseek.default_model));
        assert!(!is_retired(deepseek, "deepseek-v4-pro"));
        assert!(!is_retired(find("custom").unwrap(), "deepseek-chat"));
    }

    #[test]
    fn a_key_never_goes_unencrypted_to_another_machine() {
        assert_eq!(
            check_base_url(" https://x.test/v1/ ", true).unwrap(),
            "https://x.test/v1"
        );
        assert!(check_base_url("http://localhost:8000/v1", true).is_ok());
        assert!(check_base_url("http://192.168.1.5:11434/v1", false).is_ok());
        assert!(check_base_url("http://192.168.1.5:11434/v1", true).is_err());
        assert!(check_base_url("http://localhost.evil.test/v1", true).is_err());
        assert!(check_base_url("https://me:pw@x.test/v1", true).is_err());
        assert!(check_base_url("ftp://x.test", false).is_err());
        assert!(check_base_url("localhost:1234", false).is_err());
    }
}
