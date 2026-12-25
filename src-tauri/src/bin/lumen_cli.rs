use anyhow::Result;
use lumen_lib::graph::GraphStore;

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("help");

    // An AI app is on the other end: nothing else may be printed, and the map
    // belongs to the open window.
    if cmd == "mcp" {
        return Ok(lumen_lib::mcp::serve()?);
    }

    let store_path = GraphStore::resolve_store_path();
    let seed_path = lumen_lib::paths::data_root().join("data").join("seed.cypher");

    match cmd {
        "seed" | "reset" => {
            println!(
                "Rebuilding Relate store at {} from {}...",
                store_path.display(),
                seed_path.display()
            );
            let store = GraphStore::rebuild_from_seed(&store_path, &seed_path)?;
            let full = store.get_full_graph(None)?;
            println!(
                "Done! Seeded {} concepts, {} edges, {} misconceptions, {} sessions.",
                full.concepts.len(),
                full.edges.len(),
                full.misconceptions.len(),
                full.sessions.len()
            );
        }
        "info" => {
            let store = GraphStore::open_or_seed(&store_path)?;
            let full = store.get_full_graph(None)?;
            println!("Store: {}", full.store_path);
            println!("Concepts: {}", full.concepts.len());
            println!("Edges: {}", full.edges.len());
            println!("Misconceptions: {}", full.misconceptions.len());
            println!("Sessions: {}", full.sessions.len());
        }
        "embed" => {
            // Embed every idea in the sample graph with Gemini and write data/embeddings.json.
            // Works on an in-memory copy, so the real store is never touched.
            use lumen_lib::agent::{embed, keychain};
            let key = keychain::key_for(keychain::find("gemini")?)
                .ok_or_else(|| anyhow::anyhow!("No Gemini key: add one in Settings or set GEMINI_API_KEY"))?;
            let store = GraphStore::open_memory()?;
            store.execute_cypher_script(lumen_lib::graph::SEED_CYPHER)?;
            store.add_missing_subjects()?;
            let texts = store.concept_texts()?;
            println!("Embedding {} ideas with {} ({} numbers each)...", texts.len(), embed::EMBED_MODEL, embed::EMBED_DIMS);
            let rt = tokio::runtime::Runtime::new()?;
            let vecs = rt.block_on(embed::embed_texts(&key, &texts.iter().map(|(_, t)| t.clone()).collect::<Vec<_>>()))?;
            let vectors: serde_json::Map<String, serde_json::Value> = texts
                .iter()
                .zip(vecs)
                .map(|((id, _), v)| {
                    let rounded: Vec<f64> = v.iter().map(|x| (*x as f64 * 1e5).round() / 1e5).collect();
                    (id.clone(), serde_json::json!(rounded))
                })
                .collect();
            let out = lumen_lib::paths::data_root().join("data").join("embeddings.json");
            let doc = serde_json::json!({ "model": embed::EMBED_MODEL, "dims": embed::EMBED_DIMS, "vectors": vectors });
            std::fs::write(&out, serde_json::to_string(&doc)?)?;
            println!("Wrote {}", out.display());
        }
        "export-demo" => {
            // Seed an in-memory store (never touches data/learner.rl) and dump what the
            // UI reads, so the frontend can run in a plain browser for design work and demos.
            let out = args
                .get(2)
                .cloned()
                .unwrap_or_else(|| "public/demo/lumen-demo.json".to_string());
            let store = GraphStore::open_memory()?;
            store.execute_cypher_script(lumen_lib::graph::SEED_CYPHER)?;
            store.add_missing_subjects()?;
            let graph = store.get_full_graph(None)?;
            let details: serde_json::Map<String, serde_json::Value> = graph
                .concepts
                .iter()
                .map(|c| Ok((c.id.clone(), serde_json::to_value(store.get_concept_detail(&c.id)?)?)))
                .collect::<Result<_>>()?;
            let paths: serde_json::Map<String, serde_json::Value> = graph
                .concepts
                .iter()
                .filter_map(|c| store.learning_path(&c.id).ok().map(|p| (c.id.clone(), p)))
                .map(|(id, p)| Ok((id, serde_json::to_value(p)?)))
                .collect::<Result<_>>()?;
            let demo = serde_json::json!({
                "graph": graph,
                "recall": store.get_startup_recall()?,
                "details": details,
                "paths": paths,
                "notes": lumen_lib::storage::list_notebook_pages()?,
            });
            if let Some(parent) = std::path::Path::new(&out).parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::write(&out, serde_json::to_string(&demo)?)?;
            println!("Wrote browser demo data to {}", out);
        }
        _ => {
            println!("Lumen CLI — Relate Knowledge Graph Manager");
            println!("Usage:");
            println!("  lumen-cli seed         Build data/learner.rl from data/seed.cypher");
            println!("  lumen-cli reset        Restore data/learner.rl to the initial seeded state");
            println!("  lumen-cli info         Show summary counts for the active store");
            println!("  lumen-cli mcp          Let an AI app use the open Lumen window (MCP on stdin/stdout)");
            println!("  lumen-cli export-demo  Write seeded graph JSON for the browser demo mode");
        }
    }
    Ok(())
}
