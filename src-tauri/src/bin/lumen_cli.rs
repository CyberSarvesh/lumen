use anyhow::Result;
use lumen_lib::graph::GraphStore;

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("help");

    let store_path = GraphStore::resolve_store_path();
    let seed_path = GraphStore::resolve_seed_cypher_path();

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
        _ => {
            println!("Lumen CLI — Relate Knowledge Graph Manager");
            println!("Usage:");
            println!("  lumen-cli seed    Build data/learner.rl from data/seed.cypher");
            println!("  lumen-cli reset   Restore data/learner.rl to the initial seeded state");
            println!("  lumen-cli info    Show summary counts for the active store");
        }
    }
    Ok(())
}
