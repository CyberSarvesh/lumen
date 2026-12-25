//! The line between the helper an AI app starts (`lumen-cli mcp`) and the open
//! Lumen window. The map has one writer, the window, so the helper never opens
//! it: it asks here. Only this computer can reach the port, and only a program
//! that can read the learner's own files knows the one-time token.
//!
//! One question per connection: a line of JSON each way.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt};

/// The longest question the window will read.
const MAX_LINE: u64 = 256 * 1024;

#[derive(Serialize, Deserialize)]
struct Address {
    port: u16,
    token: String,
}

#[derive(Serialize, Deserialize)]
pub struct Ask {
    token: String,
    pub app: String,
    pub tool: String,
    pub args: Value,
}

#[derive(Serialize, Deserialize)]
pub struct Reply {
    pub result: Value,
    pub is_error: bool,
}

pub type Handler = Arc<dyn Fn(&Ask) -> Reply + Send + Sync>;

/// An open line. Dropping it hangs up on everyone.
pub struct Link {
    task: tauri::async_runtime::JoinHandle<()>,
    file: PathBuf,
}

impl Drop for Link {
    fn drop(&mut self) {
        self.task.abort();
        let _ = std::fs::remove_file(&self.file);
    }
}

/// Start answering, and leave the address in `file` for the helper.
pub fn open(file: &Path, handler: Handler) -> anyhow::Result<Link> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    listener.set_nonblocking(true)?;
    let token = format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple());
    let address = Address { port: listener.local_addr()?.port(), token: token.clone() };
    write_private(file, &serde_json::to_string(&address)?)?;

    let task = tauri::async_runtime::spawn(async move {
        let Ok(listener) = tokio::net::TcpListener::from_std(listener) else { return };
        // Dropped with this task, which ends every conversation still open.
        let mut open = tokio::task::JoinSet::new();
        loop {
            while open.try_join_next().is_some() {}
            match listener.accept().await {
                Ok((stream, _)) => {
                    open.spawn(answer(stream, token.clone(), handler.clone()));
                }
                Err(_) => tokio::time::sleep(Duration::from_millis(200)).await,
            }
        }
    });
    Ok(Link { task, file: file.to_path_buf() })
}

async fn answer(mut stream: tokio::net::TcpStream, token: String, handler: Handler) -> Option<()> {
    let (read, mut write) = stream.split();
    let mut line = String::new();
    let mut read = tokio::io::BufReader::new(read.take(MAX_LINE));
    tokio::time::timeout(Duration::from_secs(10), read.read_line(&mut line)).await.ok()?.ok()?;
    // Anything else, such as a web page trying ports, is hung up on.
    let ask: Ask = serde_json::from_str(&line).ok()?;
    if ask.token != token {
        return None;
    }
    let reply = tokio::task::spawn_blocking(move || handler(&ask)).await.ok()?;
    let mut out = serde_json::to_vec(&reply).ok()?;
    out.push(b'\n');
    write.write_all(&out).await.ok()
}

/// Ask the open window. `None` when no Lumen is answering.
pub fn ask(file: &Path, app: &str, tool: &str, args: &Value) -> Option<Reply> {
    // Read every time: Lumen may have been restarted since the last question.
    let address: Address = serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
    let to = SocketAddr::from((Ipv4Addr::LOCALHOST, address.port));
    let mut stream = TcpStream::connect_timeout(&to, Duration::from_secs(2)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(30))).ok()?;
    let ask = Ask { token: address.token, app: app.into(), tool: tool.into(), args: args.clone() };
    let mut line = serde_json::to_vec(&ask).ok()?;
    line.push(b'\n');
    if line.len() as u64 > MAX_LINE {
        return Some(Reply { result: json!({ "error": "That is too long for Lumen to take in at once." }), is_error: true });
    }
    stream.write_all(&line).ok()?;
    let mut reply = String::new();
    BufReader::new(stream.take(MAX_LINE * 16)).read_line(&mut reply).ok()?;
    serde_json::from_str(&reply).ok()
}

/// Write a file only this user can read.
fn write_private(file: &Path, content: &str) -> std::io::Result<()> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let _ = std::fs::remove_file(file);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(file)?.write_all(content.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn echo() -> Handler {
        Arc::new(|a: &Ask| Reply { result: json!({ "app": a.app, "tool": a.tool, "args": a.args }), is_error: false })
    }

    fn file() -> PathBuf {
        std::env::temp_dir().join(format!("lumen-link-{}.json", uuid::Uuid::new_v4()))
    }

    #[test]
    fn answers_until_it_is_closed_and_again_when_reopened() {
        let f = file();
        assert!(ask(&f, "App", "t", &json!({})).is_none());
        let link = open(&f, echo()).unwrap();
        let r = ask(&f, "App", "t", &json!({ "x": "é\n" })).unwrap();
        assert_eq!(r.result, json!({ "app": "App", "tool": "t", "args": { "x": "é\n" } }));
        drop(link);
        assert!(!f.exists());
        assert!(ask(&f, "App", "t", &json!({})).is_none());
        let _again = open(&f, echo()).unwrap();
        assert!(ask(&f, "App", "t", &json!({})).is_some());
    }

    #[test]
    fn a_stranger_gets_no_answer() {
        let f = file();
        let _link = open(&f, echo()).unwrap();
        let mut a: Address = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
        for sent in ["GET / HTTP/1.1\r\n\r\n", "{}\n", "{\"token\":\"\",\"app\":\"\",\"tool\":\"t\",\"args\":{}}\n"] {
            let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, a.port)).unwrap();
            s.write_all(sent.as_bytes()).unwrap();
            let mut got = Vec::new();
            let _ = s.read_to_end(&mut got);
            assert!(got.is_empty(), "{sent}");
        }
        a.token.push('x');
        std::fs::write(&f, serde_json::to_string(&a).unwrap()).unwrap();
        assert!(ask(&f, "App", "t", &json!({})).is_none());
    }

    #[test]
    fn closing_ends_a_conversation_already_open() {
        let f = file();
        let link = open(&f, echo()).unwrap();
        let a: Address = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, a.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        std::thread::sleep(Duration::from_millis(100));
        drop(link);
        // Hung up on well before the ten seconds it gives a slow asker.
        let e = s.read(&mut [0; 8]);
        assert!(matches!(e, Ok(0)) || e.is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset));
    }
}
