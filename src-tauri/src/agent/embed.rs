//! Text embeddings from Google AI Studio, for the vector index on the concept graph.
//! Used offline by `lumen-cli embed` to build `data/embeddings.json`; the app itself
//! only reads that file, so judges need no key for similar-idea search.

use anyhow::{anyhow, Result};
use serde_json::{json, Value as JsonValue};

pub const EMBED_MODEL: &str = "gemini-embedding-001";
pub const EMBED_DIMS: usize = 256;

fn normalise(mut v: Vec<f32>) -> Vec<f32> {
    let n = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if n > 0.0 {
        v.iter_mut().for_each(|x| *x /= n);
    }
    v
}

/// One embedding per text, in order, each `EMBED_DIMS` long and unit length.
pub async fn embed_texts(api_key: &str, texts: &[String]) -> Result<Vec<Vec<f32>>> {
    let client = reqwest::Client::new();
    let mut out = Vec::with_capacity(texts.len());
    for chunk in texts.chunks(50) {
        let requests: Vec<JsonValue> = chunk
            .iter()
            .map(|t| {
                json!({
                    "model": format!("models/{EMBED_MODEL}"),
                    "content": { "parts": [{ "text": t }] },
                    "taskType": "SEMANTIC_SIMILARITY",
                    "outputDimensionality": EMBED_DIMS
                })
            })
            .collect();
        let resp = client
            .post(format!(
                "https://generativelanguage.googleapis.com/v1beta/models/{EMBED_MODEL}:batchEmbedContents"
            ))
            .header("x-goog-api-key", api_key)
            .json(&json!({ "requests": requests }))
            .send()
            .await
            .map_err(|e| anyhow!("Network error calling Google AI Studio: {e}"))?;
        let status = resp.status();
        let body: JsonValue = resp.json().await.map_err(|e| anyhow!("Unreadable embedding reply: {e}"))?;
        if !status.is_success() {
            return Err(anyhow!("Google AI Studio error ({status}): {body}"));
        }
        let embeddings = body
            .get("embeddings")
            .and_then(|e| e.as_array())
            .ok_or_else(|| anyhow!("No embeddings in the reply"))?;
        if embeddings.len() != chunk.len() {
            return Err(anyhow!("Asked for {} embeddings, got {}", chunk.len(), embeddings.len()));
        }
        for e in embeddings {
            let v: Vec<f32> = e
                .get("values")
                .and_then(|v| v.as_array())
                .ok_or_else(|| anyhow!("An embedding had no values"))?
                .iter()
                .filter_map(|x| x.as_f64().map(|f| f as f32))
                .collect();
            if v.len() != EMBED_DIMS {
                return Err(anyhow!("Expected {} numbers per embedding, got {}", EMBED_DIMS, v.len()));
            }
            out.push(normalise(v));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embeddings_are_scaled_to_unit_length() {
        let v = normalise(vec![3.0, 4.0]);
        assert!((v[0] - 0.6).abs() < 1e-6 && (v[1] - 0.8).abs() < 1e-6);
        assert_eq!(normalise(vec![0.0, 0.0]), vec![0.0, 0.0]);
    }
}
