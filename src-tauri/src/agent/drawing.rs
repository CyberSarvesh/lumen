//! What a model is told about drawing. Every kind has a section in
//! `data/drawings.md`. The tutor always sees one line on each and a short example.
//! The rest, and the kinds too long for an example, it looks up with `how_to_draw`,
//! so a new kind costs two lines in every request instead of a page. Looking
//! everything up was tried: each look-up is another request, and cheap models did worse.

use serde_json::{json, Value};
use std::sync::OnceLock;

const GUIDE: &str = include_str!("../../../data/drawings.md");
pub const TOOL: &str = "how_to_draw";
/// An example no longer than this is shown in every request.
const SHORT: usize = 250;

pub struct Kind {
    pub id: String,
    pub when: String,
    pub how: String,
    pub examples: Vec<Value>,
}

pub fn kinds() -> &'static [Kind] {
    static KINDS: OnceLock<Vec<Kind>> = OnceLock::new();
    KINDS.get_or_init(|| {
        let text = GUIDE.replace("\r\n", "\n");
        text.split("\n## ")
            .skip(1)
            .map(|section| {
                let (id, rest) = section.split_once('\n').unwrap_or((section, ""));
                let (when, rest) = rest.split_once('\n').unwrap_or((rest, ""));
                let mut how = String::new();
                let mut examples = vec![];
                for (i, part) in rest.split("```").enumerate() {
                    match part.strip_prefix("json\n") {
                        Some(body) if i % 2 == 1 => examples.push(serde_json::from_str(body).unwrap_or_else(|e| panic!("data/drawings.md, {id}: {e}"))),
                        _ => how.push_str(part),
                    }
                }
                Kind { id: id.trim().into(), when: when.trim().into(), how: how.trim().into(), examples }
            })
            .collect()
    })
}

impl Kind {
    fn shown(&self) -> Option<String> {
        self.examples.first().map(Value::to_string).filter(|e| e.len() <= SHORT)
    }
}

fn find(id: &str) -> Option<&'static Kind> {
    // A polar curve is written up with the other curves.
    let id = if id == "polar" { "parametric" } else { id };
    kinds().iter().find(|k| k.id == id)
}

/// One kind in full, as text.
fn written(k: &Kind) -> String {
    let examples: Vec<String> = k.examples.iter().map(Value::to_string).collect();
    [k.how.as_str(), &examples.join("\n")].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join("\n")
}

/// For the tutor's instructions: every kind, with an example where it is short.
pub fn short() -> String {
    let list: Vec<String> = kinds()
        .iter()
        .map(|k| match k.shown() {
            Some(e) => format!("   - `{}`: {}. {e}", k.id, k.when),
            None => format!("   - `{}`: {}. Look up how to write it.", k.id, k.when),
        })
        .collect();
    let formulas = find("function").map(|k| k.how.as_str()).unwrap_or_default();
    format!(
        "{}\n   Formulas in any of them: {formulas}\n   Copy the example's form. Call `{TOOL}` first for a type that says to look it up, or when you need more than its example shows; once in a conversation is enough. Don't invent fields.",
        list.join("\n")
    )
}

/// For correcting one drawing: its own kind, or all of them if that can't be told.
pub fn for_correcting(source: &str) -> String {
    let named = source.split("\"type\"").nth(1).and_then(|s| s.split('"').nth(1)).and_then(find);
    let all = kinds().iter().map(|k| format!("## {}\n{}\n{}", k.id, k.when, written(k)));
    match named {
        Some(k) => format!("## {}\n{}\n{}", k.id, k.when, written(k)),
        None => all.collect::<Vec<_>>().join("\n\n"),
    }
}

pub fn definition() -> Value {
    let ids: Vec<&str> = kinds().iter().map(|k| k.id.as_str()).collect();
    json!({
        "name": TOOL,
        "description": "How to write a kind of drawing, with examples to copy. Needed for simulation and circuit. Not needed for a type whose example is already in your instructions, unless you want something that example does not show. It only reads; draw afterwards, in your reply.",
        "input_schema": {
            "type": "object",
            "properties": {
                "types": { "type": "array", "items": { "type": "string", "enum": ids }, "description": "One type, or a few if you will draw several" }
            },
            "required": ["types"]
        }
    })
}

/// The examples go back as JSON, not as text, so the model never sees them with
/// every quote escaped and copies that.
pub fn look_up(input: &Value) -> anyhow::Result<Value> {
    let asked: Vec<&str> = match &input["types"] {
        Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
        Value::String(s) => vec![s.as_str()],
        _ => input["type"].as_str().into_iter().collect(),
    };
    let found: Vec<Value> = asked.iter().filter_map(|id| find(&id.to_lowercase())).take(4).map(|k| json!({ "type": k.id, "how": k.how, "examples": k.examples })).collect();
    if found.is_empty() {
        let ids: Vec<&str> = kinds().iter().map(|k| k.id.as_str()).collect();
        anyhow::bail!("There is no such type. The types are: {}.", ids.join(", "));
    }
    Ok(json!({ "drawings": found, "next": "Write it in your reply as one JSON object in a fenced block tagged visual." }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_kind_is_whole() {
        assert!(kinds().len() >= 13);
        for k in kinds() {
            assert!(!k.when.is_empty() && k.when.len() < 110, "{}: one short line on when to use it", k.id);
            assert!(!k.examples.is_empty(), "{} needs an example", k.id);
            assert!(!k.how.contains("```"), "{}", k.id);
        }
    }

    #[test]
    fn the_tutor_sees_every_kind_with_an_example_or_where_to_find_one() {
        let s = short();
        for k in kinds() {
            assert!(s.contains(&format!("`{}`: {}", k.id, k.when)));
            assert_eq!(s.contains(&k.examples[0].to_string()), k.examples[0].to_string().len() <= SHORT, "{}", k.id);
        }
        assert_eq!(s.matches("Look up how").count(), 2, "only simulation and circuit are too long to show");
        assert!(s.len() < 5000, "{} letters in every request", s.len());
    }

    #[test]
    fn a_kind_can_be_looked_up() {
        let v = look_up(&json!({ "types": ["circuit", "polar", "nonsense"] })).unwrap();
        assert_eq!(v["drawings"].as_array().unwrap().len(), 2);
        assert!(v["drawings"][0]["examples"][0]["parts"].is_array(), "JSON, not text");
        assert_eq!(look_up(&json!({ "types": "grid" })).unwrap()["drawings"][0]["type"], "grid");
        assert!(look_up(&json!({ "types": ["pie"] })).unwrap_err().to_string().contains("circuit"));
    }

    #[test]
    fn a_correction_gets_the_kind_it_needs() {
        let one = for_correcting(r#"{"type": "field", "dy": }"#);
        assert!(one.contains("slope field") && !one.contains("battery"));
        let all = for_correcting("{ oops");
        assert!(all.contains("slope field") && all.contains("battery"));
    }
}
