//! Asking the model to correct one drawing the screen couldn't read. A request
//! of its own: no tools, so nothing on the map can change, and no lesson
//! history, so it is short.

use super::keychain::{self, Wire};
use super::prompt::DRAWING;
use super::{openai_body, openai_round, ChatMessage, GEMINI_FALLBACKS};
use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use std::time::Duration;

const PATIENCE: Duration = Duration::from_secs(60);
/// Longer than any drawing worth correcting.
const MAX_SOURCE: usize = 12_000;

fn instructions() -> String {
    format!(
        "You correct drawings for a learning app. A drawing is one JSON object, and the app could not read the one you are given. Reply with only the corrected drawing, in one fenced `visual` block: valid JSON, double quotes, plain numbers. Keep what it was meant to show; if it was cut short, finish it simply. These are the kinds the app can draw:\n{DRAWING}"
    )
}

pub async fn redraw(source: &str, error: &str) -> Result<String> {
    if source.len() > MAX_SOURCE {
        return Err(anyhow!("This drawing is too long to correct."));
    }
    let active = keychain::active().ok_or_else(|| anyhow!("No model set up yet."))?;
    let ask = format!("The problem: {error}\n\nThe drawing:\n{source}");
    tokio::time::timeout(PATIENCE, one_answer(active, &instructions(), ask))
        .await
        .map_err(|_| anyhow!("The model took too long to redraw it."))?
}

/// One question, one answer, from whichever provider is the tutor.
async fn one_answer(active: keychain::Active, system: &str, ask: String) -> Result<String> {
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
                .json(&anthropic_body(&model, system, &ask));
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
                    .json(&gemini_body(system, &ask));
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

fn anthropic_body(model: &str, system: &str, ask: &str) -> Value {
    json!({ "model": model, "max_tokens": 4096, "system": system, "messages": [{ "role": "user", "content": ask }] })
}

fn gemini_body(system: &str, ask: &str) -> Value {
    json!({
        "systemInstruction": { "parts": [{ "text": system }] },
        "contents": [{ "role": "user", "parts": [{ "text": ask }] }],
        "generationConfig": { "maxOutputTokens": 8192, "temperature": 0.2 }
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

/// `text` with the drawing `before` replaced: only where it opens a fence, so
/// a short one can't match something else. Mirrors `swapDrawing` in lib/fences.ts.
fn swap_text(text: &str, before: &str, after: &str) -> String {
    let mut parts = text.split(before);
    let mut out = parts.next().unwrap_or_default().to_string();
    for part in parts {
        let label = out
            .strip_suffix('\n')
            .and_then(|o| o.rsplit('\n').next())
            .and_then(|line| line.trim_start().strip_prefix("```"));
        // Up to its closing ```, or to the end of a reply that was cut off.
        let whole = label.is_some_and(|l| part.trim_start().starts_with("```") || (part.is_empty() && !l.trim().is_empty()));
        out.push_str(if whole { after } else { before });
        out.push_str(part);
    }
    out
}

/// Replace the drawing `before` with `after` in every piece of text inside `v`.
pub fn swap(v: &mut Value, before: &str, after: &str) {
    match v {
        Value::String(s) if s.contains(before) => *s = swap_text(s, before, after),
        Value::Array(a) => a.iter_mut().for_each(|x| swap(x, before, after)),
        Value::Object(o) => o.values_mut().for_each(|x| swap(x, before, after)),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_correction_is_asked_for_without_tools() {
        let ask = [ChatMessage { role: "user".into(), content: json!("fix") }];
        let system = instructions();
        for body in [
            openai_body("openai", "m", &system, &ask, &[], false),
            anthropic_body("m", &system, "fix"),
            gemini_body(&system, "fix"),
        ] {
            assert!(body.get("tools").is_none());
            assert!(body.to_string().contains("slope field"), "it says how drawings are written");
        }
    }

    #[test]
    fn only_the_reply_is_read_not_the_reasoning() {
        assert_eq!(texts(&json!([{ "text": "hmm", "thought": true }, { "text": "{\"a\"" }, { "text": ":1}" }])), "{\"a\":1}");
        assert_eq!(texts(&Value::Null), "");
    }

    #[test]
    fn a_corrected_drawing_takes_the_broken_ones_place() {
        let mut v = json!([{ "type": "text", "text": "$^{}C$\n```visual\n{}\n```\n{}" }, { "type": "tool_use", "input": { "n": 1 } }]);
        swap(&mut v, "{}", "{good}");
        assert_eq!(v, json!([{ "type": "text", "text": "$^{}C$\n```visual\n{good}\n```\n{}" }, { "type": "tool_use", "input": { "n": 1 } }]));
    }
}
