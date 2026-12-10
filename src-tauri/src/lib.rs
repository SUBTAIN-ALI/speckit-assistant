use std::process::{Child, Command};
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

fn start_server(resource_dir: &std::path::Path) -> Option<Child> {
    let node = find_node()?;

    let standalone_server = resource_dir.join("resources").join("app").join("server.js");
    let dev_server = std::env::current_dir().ok()?.join("dist").join("server").join("index.js");

    let (server_path, work_dir) = if standalone_server.exists() {
        let dir = standalone_server.parent()?.to_path_buf();
        (standalone_server, dir)
    } else if dev_server.exists() {
        let dir = std::env::current_dir().ok()?;
        (dev_server, dir)
    } else {
        eprintln!("[Spec Rabbit] No server found — dev mode requires pnpm dev");
        return None;
    };

    eprintln!("[Spec Rabbit] Starting: {} {:?}", node, server_path);

    Command::new(&node)
        .arg(&server_path)
        .env("PORT", "3000")
        .env("HOSTNAME", "0.0.0.0")
        .current_dir(&work_dir)
        .spawn()
        .map_err(|e| eprintln!("[Spec Rabbit] Failed to start: {}", e))
        .ok()
}

fn wait_for_server(timeout: Duration) -> bool {
    let start = std::time::Instant::now();
    while start.elapsed() < timeout {
        if std::net::TcpStream::connect("127.0.0.1:3000").is_ok() {
            eprintln!("[Spec Rabbit] Server ready");
            return true;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    eprintln!("[Spec Rabbit] Server timeout after {:?}", timeout);
    false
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

            if std::net::TcpStream::connect("127.0.0.1:3000").is_ok() {
                eprintln!("[Spec Rabbit] Dev server already running on :3000");
            } else {
                let resource_dir = app.path().resource_dir().unwrap_or_default();
                if let Some(child) = start_server(&resource_dir) {
                    let state = app.state::<ServerProcess>();
                    *state.0.lock().unwrap() = Some(child);
                    wait_for_server(Duration::from_secs(30));
                }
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
