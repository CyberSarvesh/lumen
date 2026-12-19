//! Asking a provider which models it offers, so the learner can pick one
//! instead of Lumen guessing names that go out of date.

use crate::agent::keychain::{self, Provider, Wire};
use anyhow::{anyhow, Result};
use serde_json::Value as JsonValue;

pub async fn list_models(p: &'static Provider) -> Result<Vec<String>> {
    let base = keychain::base_url_for(p);
    if base.is_empty() {
        return Err(anyhow!("Add the server's address first."));
    }
    let key = keychain::key_for(p);
    if p.needs_key && key.is_none() {
        return Err(anyhow!("Add your {} key first.", p.label));
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()?;
    let req = client.get(format!("{base}/models"));
    let req = match (p.wire, key) {
        (Wire::Gemini, Some(k)) => req
            .header("x-goog-api-key", k)
            .query(&[("pageSize", "1000")]),
        (Wire::Anthropic, Some(k)) => req
            .header("x-api-key", k)
            .header("anthropic-version", "2023-06-01")
            .query(&[("limit", "1000")]),
        (Wire::OpenAi, Some(k)) => req.bearer_auth(k),
        (_, None) => req,
    };
    let resp = req.send().await.map_err(|_| {
        anyhow!(
            "Couldn't reach {}. Is it running, and is the address right?",
            p.label
        )
    })?;
    let status = resp.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            400 | 401 | 403 => anyhow!("{} didn't accept the key.", p.label),
            _ => anyhow!("{} couldn't list its models ({}).", p.label, status),
        });
    }
    let body: JsonValue = resp
        .json()
        .await
        .map_err(|_| anyhow!("{} sent something that isn't a model list.", p.label))?;
    let ids = model_ids(&body);
    if ids.is_empty() {
        return Err(anyhow!("{} listed no models.", p.label));
    }
    Ok(ids)
}

/// `{data:[{id}]}` (OpenAI and Claude), a bare list (Together), or Gemini's
/// `{models:[{name, supportedGenerationMethods}]}`.
fn model_ids(body: &JsonValue) -> Vec<String> {
    let list = body
        .get("data")
        .or_else(|| body.get("models"))
        .unwrap_or(body)
        .as_array()
        .cloned()
        .unwrap_or_default();
    let mut ids: Vec<String> = list
        .iter()
        .filter(|m| {
            m.get("supportedGenerationMethods")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().any(|x| x == "generateContent"))
                .unwrap_or(true)
        })
        // Some lists (Vercel's, Together's) say what each model is for; the
        // ones that make pictures, speech or embeddings can't hold a lesson.
        .filter(|m| {
            !matches!(
                m.get("type").and_then(|v| v.as_str()),
                Some(
                    "image" | "video" | "speech" | "embedding" | "embeddings" | "evaluation"
                        | "transcription" | "realtime" | "reranking" | "rerank" | "extraction"
                        | "audio" | "moderation"
                )
            )
        })
        // OpenCode says which API each model speaks (Lumen needs chat
        // completions), and gives its free ones only to its own tool.
        .filter(|m| {
            m.get("api")
                .and_then(|v| v.as_object())
                .map(|a| a.contains_key("chat-completions"))
                .unwrap_or(true)
        })
        .filter(|m| m.pointer("/cost/text/input/price").and_then(|v| v.as_f64()) != Some(0.0))
        .filter_map(|m| {
            m.get("id")
                .or_else(|| m.get("name"))
                .and_then(|v| v.as_str())
        })
        .map(|s| s.strip_prefix("models/").unwrap_or(s).to_string())
        .collect();
    ids.sort();
    ids.dedup();
    ids
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_every_shape_of_model_list() {
        assert_eq!(
            model_ids(&json!({ "data": [{ "id": "b" }, { "id": "a" }, { "id": "a" }] })),
            ["a", "b"]
        );
        assert_eq!(model_ids(&json!([{ "id": "m" }])), ["m"]);
        assert_eq!(
            model_ids(&json!({ "models": [
                { "name": "models/chat", "supportedGenerationMethods": ["generateContent"] },
                { "name": "models/embed", "supportedGenerationMethods": ["embedContent"] }
            ] })),
            ["chat"]
        );
        assert!(model_ids(&json!({ "error": "no" })).is_empty());
    }

    #[test]
    fn leaves_out_models_lumen_cannot_call() {
        let body = json!({ "data": [
            { "id": "paid", "type": "chat", "api": { "chat-completions": {} }, "cost": { "text": { "input": { "price": 0.15 } } } },
            { "id": "free", "type": "chat", "api": { "chat-completions": {} }, "cost": { "text": { "input": { "price": 0 } } } },
            { "id": "messages-only", "type": "chat", "api": { "messages": {} } },
            { "id": "plain" }
        ] });
        assert_eq!(model_ids(&body), vec!["paid", "plain"]);
    }

    #[test]
    fn leaves_out_models_that_say_they_are_not_for_chat() {
        assert_eq!(
            model_ids(&json!({ "data": [
                { "id": "openai/gpt-5", "type": "language" },
                { "id": "alibaba/happywan", "type": "video" },
                { "id": "openai/text-embedding-3-small", "type": "embedding" },
                { "id": "meta/llama", "type": "chat" },
                { "id": "plain" }
            ] })),
            ["meta/llama", "openai/gpt-5", "plain"]
        );
    }
}
