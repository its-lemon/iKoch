//! Local loopback HTTP/1.1 Range media server for Linux (`WebKitGTK`).
//!
//! WebKitGTK's GStreamer backend does not support HTTP `Range` requests on custom URI schemes
//! such as `asset://`, causing `NotSupportedError` (`code=4`) on `<video>` / `<audio>`.
//! On Linux, `MediaServerState` binds `127.0.0.1:0` with a random per-launch token and streams
//! authorized local media files with `206 Partial Content` / `Accept-Ranges: bytes`.

use parking_lot::RwLock;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, ErrorKind, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tracing::{info, warn};
use uuid::Uuid;

#[derive(Clone)]
pub struct MediaServerState {
    base_url: String,
    allowed_dirs: Arc<RwLock<Vec<PathBuf>>>,
}

impl MediaServerState {
    /// Starts the local HTTP Range media server on `127.0.0.1:0` in a background thread.
    #[must_use]
    pub fn start(initial_dirs: Vec<PathBuf>) -> Option<Self> {
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(l) => l,
            Err(err) => {
                warn!("Failed to bind Linux media server on 127.0.0.1:0: {err}");
                return None;
            }
        };
        let port = match listener.local_addr() {
            Ok(addr) => addr.port(),
            Err(err) => {
                warn!("Failed to read Linux media server local_addr: {err}");
                return None;
            }
        };

        let token = Uuid::new_v4().simple().to_string();
        let base_url = format!("http://127.0.0.1:{port}/media?token={token}");

        let mut canon_dirs = Vec::new();
        for dir in initial_dirs {
            let _ = fs::create_dir_all(&dir);
            if let Ok(canon) = fs::canonicalize(&dir) {
                if !canon_dirs.contains(&canon) {
                    canon_dirs.push(canon);
                }
            }
        }
        let allowed_dirs = Arc::new(RwLock::new(canon_dirs));
        let dirs_bg = Arc::clone(&allowed_dirs);
        let token_bg = token.clone();

        if let Err(err) = thread::Builder::new()
            .name("ikoch-linux-media-server".to_string())
            .spawn(move || {
                for stream_res in listener.incoming() {
                    let Ok(stream) = stream_res else {
                        continue;
                    };
                    let token_conn = token_bg.clone();
                    let dirs_conn = Arc::clone(&dirs_bg);
                    let _ = thread::Builder::new()
                        .name("ikoch-media-conn".to_string())
                        .spawn(move || {
                            handle_connection(stream, &token_conn, &dirs_conn);
                        });
                }
            })
        {
            warn!("Failed to spawn Linux media server thread: {err}");
            return None;
        }

        info!("Linux HTTP Range media server listening on 127.0.0.1:{port}");
        Some(Self {
            base_url,
            allowed_dirs,
        })
    }

    #[must_use]
    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    pub fn allow_directory(&self, dir: &Path) {
        let Ok(canon) = fs::canonicalize(dir) else {
            return;
        };
        let mut guard = self.allowed_dirs.write();
        if !guard.contains(&canon) {
            guard.push(canon);
        }
    }
}

fn handle_connection(
    mut stream: TcpStream,
    expected_token: &str,
    allowed_dirs: &Arc<RwLock<Vec<PathBuf>>>,
) {
    let Ok(cloned) = stream.try_clone() else {
        return;
    };
    let mut reader = BufReader::new(cloned);
    // A seek abandons the previous response mid-body. Without a timeout the
    // writer thread would sit blocked in `write_all` forever holding the file
    // open; a stalled connection must not accumulate.
    let _ = stream.set_nodelay(true);
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }

    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let trimmed = line.trim_end_matches(['\r', '\n']);
                if trimmed.is_empty() {
                    break;
                }
                if let Some((name, val)) = trimmed.split_once(':') {
                    if name.trim().eq_ignore_ascii_case("range") {
                        range_header = Some(val.trim().to_string());
                    }
                }
            }
        }
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");

    let is_head = method.eq_ignore_ascii_case("HEAD");
    if method.eq_ignore_ascii_case("OPTIONS") {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        let _ = stream.write_all(resp.as_bytes());
        return;
    }
    if !is_head && !method.eq_ignore_ascii_case("GET") {
        write_simple_response(&mut stream, "405 Method Not Allowed", "Method Not Allowed");
        return;
    }

    let Some((path_part, query_part)) = target.split_once('?') else {
        write_simple_response(&mut stream, "400 Bad Request", "Missing query");
        return;
    };
    if path_part != "/media" {
        write_simple_response(&mut stream, "404 Not Found", "Not Found");
        return;
    }

    let mut req_token: Option<String> = None;
    let mut req_path: Option<String> = None;
    for pair in query_part.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            match k {
                "token" => req_token = Some(percent_decode(v)),
                "path" => req_path = Some(percent_decode(v)),
                _ => {}
            }
        }
    }

    if req_token.as_deref() != Some(expected_token) {
        write_simple_response(&mut stream, "403 Forbidden", "Forbidden");
        return;
    }

    let Some(raw_path) = req_path.filter(|p| !p.is_empty()) else {
        write_simple_response(&mut stream, "400 Bad Request", "Missing path");
        return;
    };

    let Ok(canon_file) = fs::canonicalize(Path::new(&raw_path)) else {
        write_simple_response(&mut stream, "404 Not Found", "Not Found");
        return;
    };

    let is_allowed = {
        let guard = allowed_dirs.read();
        guard.iter().any(|dir| canon_file.starts_with(dir))
    };
    if !is_allowed || !canon_file.is_file() {
        write_simple_response(&mut stream, "403 Forbidden", "Forbidden");
        return;
    }

    let Ok(mut file) = File::open(&canon_file) else {
        write_simple_response(&mut stream, "404 Not Found", "Not Found");
        return;
    };
    let Ok(meta) = file.metadata() else {
        write_simple_response(&mut stream, "500 Internal Server Error", "Metadata failed");
        return;
    };
    let file_len = meta.len();
    let mime = content_type_for_path(&canon_file);

    let (status_line, start, end) = if let Some(ref rh) = range_header {
        match parse_byte_range(rh, file_len) {
            Some((s, e)) => ("206 Partial Content", s, e),
            None => {
                let hdr = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\nAccess-Control-Allow-Origin: *\r\nContent-Range: bytes */{file_len}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                );
                let _ = stream.write_all(hdr.as_bytes());
                return;
            }
        }
    } else if file_len == 0 {
        let hdr = format!(
            "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nAccept-Ranges: bytes\r\nContent-Type: {mime}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        );
        let _ = stream.write_all(hdr.as_bytes());
        return;
    } else {
        ("200 OK", 0, file_len - 1)
    };

    let content_len = end.saturating_sub(start).saturating_add(1);
    let mut headers = format!(
        "HTTP/1.1 {status_line}\r\nAccess-Control-Allow-Origin: *\r\nAccept-Ranges: bytes\r\nContent-Type: {mime}\r\nContent-Length: {content_len}\r\nCache-Control: no-cache\r\nConnection: close\r\n"
    );
    if status_line.starts_with("206") {
        headers.push_str(&format!(
            "Content-Range: bytes {start}-{end}/{file_len}\r\n"
        ));
    }
    headers.push_str("\r\n");

    if stream.write_all(headers.as_bytes()).is_err() {
        return;
    }

    if is_head || content_len == 0 {
        let _ = stream.flush();
        return;
    }

    if file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }

    let mut remaining = content_len;
    let mut buf = [0u8; 64 * 1024];
    while remaining > 0 {
        let to_read = usize::try_from(remaining.min(buf.len() as u64)).unwrap_or(buf.len());
        match file.read(&mut buf[..to_read]) {
            Ok(0) => break,
            Ok(n) => {
                if let Err(err) = stream.write_all(&buf[..n]) {
                    if !matches!(
                        err.kind(),
                        ErrorKind::BrokenPipe
                            | ErrorKind::ConnectionReset
                            | ErrorKind::ConnectionAborted
                            | ErrorKind::WouldBlock
                            | ErrorKind::TimedOut
                    ) {
                        warn!("Linux media server write error: {err}");
                    }
                    break;
                }
                remaining = remaining.saturating_sub(n as u64);
            }
            Err(err) if err.kind() == ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
    let _ = stream.flush();
}

fn write_simple_response(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\nAccess-Control-Allow-Origin: *\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
}

fn parse_byte_range(header: &str, file_len: u64) -> Option<(u64, u64)> {
    if file_len == 0 {
        return None;
    }
    let spec = header.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;

    if start_s.is_empty() {
        let suffix = end_s.trim().parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = file_len.saturating_sub(suffix);
        return Some((start, file_len - 1));
    }

    let start = start_s.trim().parse::<u64>().ok()?;
    if start >= file_len {
        return None;
    }
    let end = if end_s.trim().is_empty() {
        file_len - 1
    } else {
        end_s.trim().parse::<u64>().ok()?.min(file_len - 1)
    };
    if start > end {
        return None;
    }
    Some((start, end))
}

fn content_type_for_path(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    match ext.as_str() {
        "mp4" | "m4v" | "mov" => "video/mp4",
        "webm" => "video/webm",
        "m4a" => "audio/mp4",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}
