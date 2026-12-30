//! Asking the model to correct one drawing the screen couldn't read, in a
//! request of its own (see `ask`).

use super::ask::{one_answer, Room};
use super::drawing;
use anyhow::{anyhow, Result};
use serde_json::Value;
use std::time::Duration;

const ROOM: Room = Room { patience: Duration::from_secs(60), tokens: 8192 };
/// Longer than any drawing worth correcting.
const MAX_SOURCE: usize = 12_000;

fn instructions(source: &str) -> String {
    format!(
        "You correct drawings for a learning app. A drawing is one JSON object, and the app could not read the one you are given. Reply with only the corrected drawing, in one fenced `visual` block: valid JSON, double quotes, plain numbers. Keep what it was meant to show; if it was cut short, finish it simply. This is how the app's drawings are written:\n{}",
        drawing::for_correcting(source)
    )
}

pub async fn redraw(source: &str, error: &str) -> Result<String> {
    if source.len() > MAX_SOURCE {
        return Err(anyhow!("This drawing is too long to correct."));
    }
    let ask = format!("The problem: {error}\n\nThe drawing:\n{source}");
    one_answer(&instructions(source), ask, ROOM).await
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
    use crate::agent::ask::{anthropic_body, gemini_body};
    use crate::agent::{openai_body, ChatMessage};
    use serde_json::json;

    #[test]
    fn a_correction_is_asked_for_without_tools() {
        let ask = [ChatMessage { role: "user".into(), content: json!("fix") }];
        let system = instructions("{");
        for body in [
            openai_body("openai", "m", &system, &ask, &[], false),
            anthropic_body("m", &system, "fix", 10),
            gemini_body(&system, "fix", 10),
        ] {
            assert!(body.get("tools").is_none());
            assert!(body.to_string().contains("slope field"), "it says how drawings are written");
        }
    }

    #[test]
    fn a_corrected_drawing_takes_the_broken_ones_place() {
        let mut v = json!([{ "type": "text", "text": "$^{}C$\n```visual\n{}\n```\n{}" }, { "type": "tool_use", "input": { "n": 1 } }]);
        swap(&mut v, "{}", "{good}");
        assert_eq!(v, json!([{ "type": "text", "text": "$^{}C$\n```visual\n{good}\n```\n{}" }, { "type": "tool_use", "input": { "n": 1 } }]));
    }
}
