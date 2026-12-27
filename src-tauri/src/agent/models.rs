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

/// A model server already running on this computer.
#[derive(Debug, serde::Serialize)]
pub struct LocalServer {
    pub id: &'static str,
    pub label: &'static str,
    /// Its models that can use tools, which the tutor needs. Empty: none that can.
    pub models: Vec<String>,
}

/// Look for Ollama and LM Studio at their usual addresses here. Nothing outside
/// this computer is asked, and one that isn't running is no error.
pub async fn find_local() -> Vec<LocalServer> {
    let Ok(client) = reqwest::Client::builder().timeout(std::time::Duration::from_millis(1500)).build() else {
        return vec![];
    };
    let ask = |url: &'static str| {
        let client = client.clone();
        async move { client.get(url).send().await.ok()?.error_for_status().ok()?.json::<JsonValue>().await.ok() }
    };
    let mut found = vec![];
    if let Some(list) = ask("http://127.0.0.1:11434/api/tags").await {
        let mut models = vec![];
        for name in model_names(&list).into_iter().take(20) {
            let shown = client.post("http://127.0.0.1:11434/api/show").json(&serde_json::json!({ "model": name })).send().await;
            let about = match shown {
                Ok(r) => r.json::<JsonValue>().await.unwrap_or_default(),
                Err(_) => continue,
            };
            if can_use_tools(&about) {
                models.push(name);
            }
        }
        found.push(LocalServer { id: "ollama", label: "Ollama", models });
    }
    if let Some(list) = ask("http://127.0.0.1:1234/api/v0/models").await {
        let models = list["data"].as_array().into_iter().flatten().filter(|m| can_use_tools(m)).filter_map(|m| m["id"].as_str().map(str::to_string)).collect();
        found.push(LocalServer { id: "lmstudio", label: "LM Studio", models });
    }
    found
}

/// Ollama's list, without the ones it runs in its cloud: those aren't here.
fn model_names(list: &JsonValue) -> Vec<String> {
    list["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|m| m.get("remote_host").is_none())
        .filter_map(|m| m["name"].as_str())
        .filter(|n| !n.ends_with("cloud"))
        .map(str::to_string)
        .collect()
}

/// Ollama says `tools`, LM Studio `tool_use`.
fn can_use_tools(about: &JsonValue) -> bool {
    about["capabilities"].as_array().is_some_and(|c| c.iter().any(|x| x == "tools" || x == "tool_use"))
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
    fn only_offers_local_models_that_are_here_and_can_use_tools() {
        let list = json!({ "models": [{ "name": "a:4b" }, { "name": "big:120b-cloud" }, { "name": "far", "remote_host": "https://x" }] });
        assert_eq!(model_names(&list), ["a:4b"]);
        assert!(model_names(&json!({})).is_empty());
        assert!(can_use_tools(&json!({ "capabilities": ["completion", "tools"] })));
        assert!(can_use_tools(&json!({ "capabilities": ["tool_use"] })));
        assert!(!can_use_tools(&json!({ "capabilities": ["embedding"] })) && !can_use_tools(&json!({})));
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
