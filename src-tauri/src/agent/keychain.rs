use anyhow::{anyhow, Result};
use keyring::Entry;
use serde::{Deserialize, Serialize};

const SERVICE_NAME: &str = "ai.lumen.learninglab";
const ANTHROPIC_ACCOUNT: &str = "anthropic_api_key";
const GEMINI_ACCOUNT: &str = "gemini_api_key";
const PROVIDER_ACCOUNT: &str = "active_llm_provider";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LlmProvider {
    Anthropic,
    Gemini,
}

impl LlmProvider {
    pub fn from_str(s: &str) -> Result<Self> {
        match s.trim().to_lowercase().as_str() {
            "anthropic" | "claude" => Ok(Self::Anthropic),
            "gemini" | "google" => Ok(Self::Gemini),
            other => Err(anyhow!("Unsupported provider '{}'. Use 'gemini' or 'anthropic'.", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Anthropic => "anthropic",
            Self::Gemini => "gemini",
        }
    }
}

fn env_non_empty(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn keychain_get(account: &str) -> Option<String> {
    Entry::new(SERVICE_NAME, account)
        .ok()
        .and_then(|e| e.get_password().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn keychain_set(account: &str, value: &str) -> Result<()> {
    let entry = Entry::new(SERVICE_NAME, account)
        .map_err(|e| anyhow!("Keychain unavailable: {}", e))?;
    entry
        .set_password(value.trim())
        .map_err(|e| anyhow!("Failed to write OS keychain: {}", e))
}

fn keychain_delete(account: &str) -> Result<()> {
    let entry = Entry::new(SERVICE_NAME, account)
        .map_err(|e| anyhow!("Keychain unavailable: {}", e))?;
    let _ = entry.delete_credential();
    Ok(())
}

pub fn get_provider_key(provider: LlmProvider) -> Option<String> {
    match provider {
        LlmProvider::Anthropic => {
            env_non_empty("ANTHROPIC_API_KEY").or_else(|| keychain_get(ANTHROPIC_ACCOUNT))
        }
        LlmProvider::Gemini => env_non_empty("GEMINI_API_KEY")
            .or_else(|| env_non_empty("GOOGLE_API_KEY"))
            .or_else(|| keychain_get(GEMINI_ACCOUNT)),
    }
}

pub fn provider_key_source(provider: LlmProvider) -> &'static str {
    match provider {
        LlmProvider::Anthropic => {
            if env_non_empty("ANTHROPIC_API_KEY").is_some() {
                "env"
            } else if keychain_get(ANTHROPIC_ACCOUNT).is_some() {
                "keychain"
            } else {
                "none"
            }
        }
        LlmProvider::Gemini => {
            if env_non_empty("GEMINI_API_KEY").is_some()
                || env_non_empty("GOOGLE_API_KEY").is_some()
            {
                "env"
            } else if keychain_get(GEMINI_ACCOUNT).is_some() {
                "keychain"
            } else {
                "none"
            }
        }
    }
}

/// Determine the active provider:
/// 1. `LUMEN_PROVIDER` env var (`gemini` | `anthropic`)
/// 2. Stored preference in OS keychain
/// 3. Auto-select whichever provider has a key configured (preferring Gemini if set)
pub fn get_active_provider() -> LlmProvider {
    if let Some(p) = env_non_empty("LUMEN_PROVIDER").and_then(|s| LlmProvider::from_str(&s).ok()) {
        return p;
    }
    if let Some(p) = keychain_get(PROVIDER_ACCOUNT).and_then(|s| LlmProvider::from_str(&s).ok()) {
        if get_provider_key(p).is_some() {
            return p;
        }
    }
    if get_provider_key(LlmProvider::Gemini).is_some() {
        return LlmProvider::Gemini;
    }
    if get_provider_key(LlmProvider::Anthropic).is_some() {
        return LlmProvider::Anthropic;
    }
    LlmProvider::Gemini
}

pub fn set_active_provider(provider: LlmProvider) -> Result<()> {
    keychain_set(PROVIDER_ACCOUNT, provider.as_str())
}

pub fn get_active_api_key() -> Option<(LlmProvider, String)> {
    let active = get_active_provider();
    if let Some(k) = get_provider_key(active) {
        return Some((active, k));
    }
    let fallback = match active {
        LlmProvider::Gemini => LlmProvider::Anthropic,
        LlmProvider::Anthropic => LlmProvider::Gemini,
    };
    get_provider_key(fallback).map(|k| (fallback, k))
}

pub fn save_provider_key(provider: LlmProvider, key: &str) -> Result<()> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("API key cannot be empty"));
    }
    let account = match provider {
        LlmProvider::Anthropic => ANTHROPIC_ACCOUNT,
        LlmProvider::Gemini => GEMINI_ACCOUNT,
    };
    keychain_set(account, trimmed)?;
    let _ = set_active_provider(provider);
    Ok(())
}

pub fn delete_provider_key(provider: LlmProvider) -> Result<()> {
    let account = match provider {
        LlmProvider::Anthropic => ANTHROPIC_ACCOUNT,
        LlmProvider::Gemini => GEMINI_ACCOUNT,
    };
    keychain_delete(account)
}

pub fn active_model_name(provider: LlmProvider) -> String {
    if let Some(m) = env_non_empty("LUMEN_MODEL") {
        return m;
    }
    match provider {
        LlmProvider::Gemini => {
            env_non_empty("LUMEN_GEMINI_MODEL").unwrap_or_else(|| "gemini-2.5-flash".to_string())
        }
        LlmProvider::Anthropic => env_non_empty("LUMEN_ANTHROPIC_MODEL")
            .unwrap_or_else(|| "claude-sonnet-4-20250514".to_string()),
    }
}
