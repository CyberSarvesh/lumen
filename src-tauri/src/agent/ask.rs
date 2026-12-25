//! One question to the model, on its own: no tools, so nothing on the map can
//! change, and no lesson history.

use super::keychain::{self, Wire};
use super::{openai_body, openai_round, ChatMessage, GEMINI_FALLBACKS};
use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use std::time::Duration;

/// How long to wait for an answer, and how long it may be.
#[derive(Clone, Copy)]
pub struct Room {
    pub patience: Duration,
    pub tokens: u32,
}

/// One question, one answer, from whichever provider is the tutor.
pub async fn one_answer(system: &str, ask: String, room: Room) -> Result<String> {
    let active = keychain::active().ok_or_else(|| anyhow!("No model set up yet."))?;
    tokio::time::timeout(room.patience, answer(active, system, ask, room.tokens))
        .await
        .map_err(|_| anyhow!("The model took too long to answer."))?
}

async fn answer(active: keychain::Active, system: &str, ask: String, tokens: u32) -> Result<String> {
    let client = reqwest::Client::new();
    let keychain::Active { provider, key, model, base_url } = active;
    let text = match provider.wire {
        Wire::OpenAi => {
            let messages = [ChatMessage { role: "user".into(), content: json!(ask) }];
            let body = openai_body(provider.id, &model, system, &messages, &[], false);
            openai_round(&client, provider, &base_url, &key, &body, |_| {}).await.map_err(|(_, e)| e)?.text
        }
        Wire::Anthropic => {
            let req = client
                .post("https://api.anthropic.com/v1/messages")
                .header("x-api-key", &key)
                .header("anthropic-version", "2023-06-01")
                .json(&anthropic_body(&model, system, &ask, tokens));
            let (status, reply) = send(req).await?;
            if !status.is_success() {
                return Err(anyhow!("Claude API error ({status})"));
            }
            texts(&reply["content"])
        }
        Wire::Gemini => {
            let mut answer = Err(anyhow!("No Gemini model answered."));
            for m in std::iter::once(model.as_str()).chain(GEMINI_FALLBACKS.iter().copied()) {
                let req = client
                    .post(format!("https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent"))
                    .header("x-goog-api-key", &key)
                    .json(&gemini_body(system, &ask, tokens));
                let (status, reply) = send(req).await?;
                if status == reqwest::StatusCode::NOT_FOUND {
                    continue;
                }
                answer = if status.is_success() {
                    Ok(texts(&reply["candidates"][0]["content"]["parts"]))
                } else {
                    Err(anyhow!("Google AI Studio error ({status})"))
                };
                break;
            }
            answer?
        }
    };
    if text.trim().is_empty() {
        return Err(anyhow!("The model sent an empty answer."));
    }
    Ok(text)
}

pub fn anthropic_body(model: &str, system: &str, ask: &str, tokens: u32) -> Value {
    json!({ "model": model, "max_tokens": tokens, "system": system, "messages": [{ "role": "user", "content": ask }] })
}

pub fn gemini_body(system: &str, ask: &str, tokens: u32) -> Value {
    json!({
        "systemInstruction": { "parts": [{ "text": system }] },
        "contents": [{ "role": "user", "parts": [{ "text": ask }] }],
        "generationConfig": { "maxOutputTokens": tokens, "temperature": 0.2 }
    })
}

async fn send(req: reqwest::RequestBuilder) -> Result<(reqwest::StatusCode, Value)> {
    let resp = req.send().await.map_err(|e| anyhow!("Network error: {}", e.without_url()))?;
    Ok((resp.status(), resp.json().await.unwrap_or_default()))
}

/// The words in a list of reply parts, leaving out any private reasoning.
fn texts(parts: &Value) -> String {
    parts
        .as_array()
        .into_iter()
        .flatten()
        .filter(|p| p["thought"] != json!(true))
        .filter_map(|p| p["text"].as_str())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_reply_is_read_not_the_reasoning() {
        assert_eq!(texts(&json!([{ "text": "hmm", "thought": true }, { "text": "{\"a\"" }, { "text": ":1}" }])), "{\"a\":1}");
        assert_eq!(texts(&Value::Null), "");
    }
}
