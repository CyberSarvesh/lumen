pub mod notes;
pub mod packs;
pub mod tools;
pub mod types;

use anyhow::{anyhow, Context, Result};
use relate::{Database, QueryResult, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

/// Embedded Relate graph database wrapper.
/// Holds an `Arc<Database>` so multiple agents (Tutor & Assessor) can open
/// independent connections and run concurrent Relate transactions.
#[derive(Clone)]
pub struct GraphStore {
    db: Arc<Database>,
    path: PathBuf,
}

impl GraphStore {
    /// Resolve the Relate store path:
    /// 1. `LUMEN_STORE` env var if set
    /// 2. `<repo_root>/data/learner.rl`
    pub fn resolve_store_path() -> PathBuf {
        if let Ok(env_path) = std::env::var("LUMEN_STORE") {
            if !env_path.trim().is_empty() {
                return PathBuf::from(env_path);
            }
        }
        Self::find_repo_root().join("data").join("learner.rl")
    }

    pub fn resolve_seed_cypher_path() -> PathBuf {
        Self::find_repo_root().join("data").join("seed.cypher")
    }

    pub fn find_repo_root() -> PathBuf {
        if let Ok(cwd) = std::env::current_dir() {
            for candidate in cwd.ancestors() {
                if candidate.join("data").join("seed.cypher").exists()
                    || candidate.join("data").join("learner.rl").exists()
                {
                    return candidate.to_path_buf();
                }
            }
            return cwd;
        }
        PathBuf::from(".")
    }

    /// Open an existing Relate `.rl` single-file store, or seed it if missing.
    pub fn open_or_seed(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let needs_seed = !path.exists();
        let path_str = path.to_string_lossy().to_string();
        let db = Database::open(&path_str)
            .map_err(|e| anyhow!("Failed to open Relate store at {}: {}", path_str, e))?;
        let store = Self {
            db: Arc::new(db),
            path,
        };
        if needs_seed {
            let seed_path = Self::resolve_seed_cypher_path();
            if seed_path.exists() {
                let cypher = std::fs::read_to_string(&seed_path)
                    .with_context(|| format!("Reading seed script {}", seed_path.display()))?;
                store.execute_cypher_script(&cypher)?;
            }
        }
        // New subjects reach existing stores too, without touching what's there.
        store.apply_subject_packs();
        Ok(store)
    }

    /// Open an in-memory Relate database (great for fast unit tests).
    pub fn open_memory() -> Result<Self> {
        let db = Database::open(":memory:")
            .map_err(|e| anyhow!("Failed to open in-memory Relate DB: {}", e))?;
        Ok(Self {
            db: Arc::new(db),
            path: PathBuf::from(":memory:"),
        })
    }

    /// Rebuild a `.rl` store cleanly from a Cypher seed script.
    pub fn rebuild_from_seed(store_path: impl AsRef<Path>, seed_path: impl AsRef<Path>) -> Result<Self> {
        let store_path = store_path.as_ref();
        if store_path.exists() {
            std::fs::remove_file(store_path)
                .with_context(|| format!("Removing existing store {}", store_path.display()))?;
        }
        if let Some(parent) = store_path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let cypher = std::fs::read_to_string(seed_path.as_ref())
            .with_context(|| format!("Reading seed file {}", seed_path.as_ref().display()))?;
        let path_str = store_path.to_string_lossy().to_string();
        let db = Database::open(&path_str)
            .map_err(|e| anyhow!("Failed to create Relate store at {}: {}", path_str, e))?;
        let store = Self {
            db: Arc::new(db),
            path: store_path.to_path_buf(),
        };
        store.execute_cypher_script(&cypher)?;
        store.apply_subject_packs_from(&Self::resolve_packs_dir())?;
        Ok(store)
    }

    pub fn store_path_string(&self) -> String {
        self.path.to_string_lossy().to_string()
    }

    /// Run a single Cypher query without parameters.
    pub fn query(&self, cypher: &str) -> Result<QueryResult> {
        let mut conn = self
            .db
            .connect()
            .map_err(|e| anyhow!("Relate connect error: {}", e))?;
        conn.query(cypher)
            .map_err(|e| anyhow!("{}", e))
    }

    /// Run a parameterized Cypher query. Errors are preserved verbatim for agent self-correction.
    pub fn query_params(
        &self,
        cypher: &str,
        params: BTreeMap<String, Value>,
    ) -> Result<QueryResult> {
        let mut conn = self
            .db
            .connect()
            .map_err(|e| anyhow!("Relate connect error: {}", e))?;
        conn.query_with_params(cypher, params)
            .map_err(|e| anyhow!("{}", e))
    }

    /// Execute a closure inside an explicit Relate transaction (`BEGIN` / `COMMIT` / `ROLLBACK`),
    /// retrying automatically on transient write conflicts (enabling concurrent Tutor + Assessor writes).
    pub fn with_transaction<T, F>(&self, mut op: F) -> Result<T>
    where
        F: FnMut(&mut relate::Connection) -> Result<T>,
    {
        const MAX_RETRIES: usize = 5;
        let mut last_err = None;

        for attempt in 0..MAX_RETRIES {
            let mut conn = self
                .db
                .connect()
                .map_err(|e| anyhow!("Relate connect error: {}", e))?;

            conn.begin().map_err(|e| anyhow!("{}", e))?;
            match op(&mut conn) {
                Ok(val) => match conn.commit() {
                    Ok(_) => return Ok(val),
                    Err(e) => {
                        let msg = e.to_string();
                        let _ = conn.rollback();
                        if msg.to_lowercase().contains("conflict") && attempt + 1 < MAX_RETRIES {
                            std::thread::sleep(std::time::Duration::from_millis(15 * (attempt as u64 + 1)));
                            last_err = Some(anyhow!("{}", msg));
                            continue;
                        }
                        return Err(anyhow!("{}", msg));
                    }
                },
                Err(e) => {
                    let msg = e.to_string();
                    let _ = conn.rollback();
                    if msg.to_lowercase().contains("conflict") && attempt + 1 < MAX_RETRIES {
                        std::thread::sleep(std::time::Duration::from_millis(15 * (attempt as u64 + 1)));
                        last_err = Some(e);
                        continue;
                    }
                    return Err(e);
                }
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("Transaction failed after retries")))
    }

    /// Execute a multi-statement `;`-delimited Cypher script (stripping `//` comments & UTF-8 BOM).
    pub fn execute_cypher_script(&self, script: &str) -> Result<usize> {
        let statements = split_cypher(script);
        let mut conn = self
            .db
            .connect()
            .map_err(|e| anyhow!("Relate connect error: {}", e))?;
        let mut count = 0;
        for stmt in &statements {
            conn.query(stmt)
                .map_err(|e| anyhow!("Seed statement failed:\n{}\nError: {}", stmt, e))?;
            count += 1;
        }
        Ok(count)
    }
}

/// Split a Cypher script into statements on `;`, skipping `//` comment lines
/// and leaving quoted text alone.
pub fn split_cypher(script: &str) -> Vec<String> {
    let cleaned = script.strip_prefix('\u{feff}').unwrap_or(script);
    let mut statements = Vec::new();
    let mut current = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut prev_backslash = false;

    for line in cleaned.lines() {
        let trimmed = line.trim();
        if !in_single && !in_double && trimmed.starts_with("//") {
            continue;
        }
        for ch in line.chars() {
            if ch == '\'' && !in_double && !prev_backslash {
                in_single = !in_single;
            } else if ch == '"' && !in_single && !prev_backslash {
                in_double = !in_double;
            }
            if ch == ';' && !in_single && !in_double {
                let stmt = current.trim().to_string();
                if !stmt.is_empty() {
                    statements.push(stmt);
                }
                current.clear();
                prev_backslash = false;
                continue;
            }
            prev_backslash = ch == '\\' && !prev_backslash;
            current.push(ch);
        }
        current.push('\n');
    }
    let tail = current.trim().to_string();
    if !tail.is_empty() {
        statements.push(tail);
    }

    statements
}

/// Constructors for `relate::Value` parameters.
pub fn v_str(s: &str) -> Value {
    Value::String(Arc::from(s))
}

pub fn v_list(items: Vec<Value>) -> Value {
    Value::List(Arc::new(items))
}

/// Helpers for extracting typed fields from `relate::Value`.
pub fn val_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.to_string(),
        Value::Int(i) => i.to_string(),
        Value::Float(f) => f.to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Null => String::new(),
        other => format!("{:?}", other),
    }
}

pub fn val_f64(v: &Value) -> f64 {
    match v {
        Value::Float(f) => *f,
        Value::Int(i) => *i as f64,
        _ => 0.0,
    }
}

pub fn val_i64(v: &Value) -> i64 {
    match v {
        Value::Int(i) => *i,
        Value::Float(f) => *f as i64,
        _ => 0,
    }
}

pub fn val_bool(v: &Value) -> bool {
    match v {
        Value::Bool(b) => *b,
        _ => false,
    }
}

pub fn val_str_list(v: &Value) -> Vec<String> {
    match v {
        Value::List(items) => items
            .iter()
            .filter_map(|item| match item {
                Value::Null => None,
                other => {
                    let s = val_str(other);
                    if s.is_empty() { None } else { Some(s) }
                }
            })
            .collect(),
        _ => Vec::new(),
    }
}
