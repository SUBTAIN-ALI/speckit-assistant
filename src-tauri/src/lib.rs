use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::Manager;

struct ServerProcess(Mutex<Option<Child>>);

impl Drop for ServerProcess {
    fn drop(&mut self) {
        if let Some(mut child) = self.0.lock().unwrap().take() {
            eprintln!("[Spec Rabbit] Stopping server (PID: {})", child.id());
            let _ = child.kill();
        }
    }
}

fn find_node() -> Option<String> {
    if Command::new("node").arg("--version").output().is_ok() {
        return Some("node".to_string());
    }
    for path in &["/usr/local/bin/node", "/opt/homebrew/bin/node"] {
        if Command::new(path).arg("--version").output().is_ok() {
            return Some(path.to_string());
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        let nvm_dir = format!("{}/.nvm/versions/node", home);
        if let Ok(entries) = std::fs::read_dir(&nvm_dir) {
            let mut versions: Vec<_> = entries.filter_map(|e| e.ok()).collect();
            versions.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
            if let Some(latest) = versions.first() {
                let p = latest.path().join("bin/node");
                if p.exists() {
                    return Some(p.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

/// Spawn the Node server and read its stdout to discover the actual port.
/// Returns the child process and the port it bound to.
fn start_server(resource_dir: &std::path::Path) -> Option<(Child, u16)> {
    let node = find_node()?;

    // Production: the Tauri bundle contains a wrapper script that launches
    // the Next.js standalone server with dynamic port allocation.
    // Dev: use the custom server built from TypeScript.
    let app_dir = resource_dir.join("resources").join("app");
    let wrapper = app_dir.join("tauri-server-wrapper.js");
    let dev_server = std::env::current_dir().ok()?.join("dist").join("server").join("index.js");

    let (server_path, work_dir) = if wrapper.exists() {
        (wrapper, app_dir)
    } else if dev_server.exists() {
        let dir = std::env::current_dir().ok()?;
        (dev_server, dir)
    } else {
        eprintln!("[Spec Rabbit] No server found — dev mode requires pnpm dev");
        return None;
    };

    eprintln!("[Spec Rabbit] Starting: {} {:?}", node, server_path);

    let mut child = Command::new(&node)
        .arg(&server_path)
        .env("HOSTNAME", "127.0.0.1")
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .current_dir(&work_dir)
        .spawn()
        .map_err(|e| eprintln!("[Spec Rabbit] Failed to start: {}", e))
        .ok()?;

    let stdout = child.stdout.take()?;
    let mut lines = BufReader::new(stdout).lines();
    let deadline = std::time::Instant::now() + Duration::from_secs(30);

    while let Some(result) = lines.next() {
        if std::time::Instant::now() > deadline {
            eprintln!("[Spec Rabbit] Timed out waiting for __PORT__ from server");
            let _ = child.kill();
            return None;
        }
        let line = match result {
            Ok(l) => l,
            Err(_) => break,
        };
        eprintln!("[Spec Rabbit] server: {}", line);
        if let Some(port_str) = line.strip_prefix("__PORT__:") {
            if let Ok(port) = port_str.trim().parse::<u16>() {
                eprintln!("[Spec Rabbit] Server ready on port {}", port);
                // Drain remaining stdout in a background thread so the
                // server's writes don't block when the pipe buffer fills.
                std::thread::spawn(move || {
                    for remaining in lines {
                        if let Ok(l) = remaining {
                            eprintln!("[Spec Rabbit] server: {}", l);
                        }
                    }
                });
                return Some((child, port));
            }
        }
    }

    eprintln!("[Spec Rabbit] Server exited without reporting a port");
    let _ = child.kill();
    None
}

/// Check whether a dev server is already listening on the preferred port.
fn detect_existing_server(port: u16) -> bool {
    std::net::TcpStream::connect(("127.0.0.1", port)).is_ok()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ServerProcess(Mutex::new(None)))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let port: u16;

            if detect_existing_server(3000) {
                eprintln!("[Spec Rabbit] Dev server already running on :3000");
                port = 3000;
            } else {
                let resource_dir = app.path().resource_dir().unwrap_or_default();
                match start_server(&resource_dir) {
                    Some((child, p)) => {
                        let state = app.state::<ServerProcess>();
                        *state.0.lock().unwrap() = Some(child);
                        port = p;
                    }
                    None => {
                        eprintln!("[Spec Rabbit] Could not start server");
                        port = 3000; // fallback; window will show an error page
                    }
                }
            }

            let url = format!("http://127.0.0.1:{}", port);
            eprintln!("[Spec Rabbit] Navigating window to {}", url);

            if let Some(window) = app.get_webview_window("main") {
                let target: tauri::Url = url.parse().expect("valid URL");
                let _ = window.navigate(target);
            }

            #[cfg(debug_assertions)]
            {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
