//! Click Clack: a toddler-safe keyboard playground.
//!
//! The Rust side is intentionally small. It is responsible for "toddler lock":
//! keeping the window fullscreen, refusing close/quit requests that do not come
//! from the parent menu, and (where the OS allows it) swallowing system
//! shortcuts such as Cmd+Tab or the Windows key while the app is focused.
//! Everything you see and hear lives in the web frontend (`../src`).

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{menu::Menu, AppHandle, Manager, RunEvent, WindowEvent};

mod lock;

/// Set only when a parent confirms "Exit" in the parent menu.
static QUIT_ALLOWED: AtomicBool = AtomicBool::new(false);

/// Set `CLICK_CLACK_WINDOWED=1` to run in a normal window without the toddler
/// lock. Handy while developing.
fn windowed_mode() -> bool {
    std::env::var("CLICK_CLACK_WINDOWED")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    QUIT_ALLOWED.store(true, Ordering::SeqCst);
    lock::disengage();
    app.exit(0);
}

#[derive(serde::Serialize)]
struct LockStatus {
    locked: bool,
    keyboard: &'static str,
    platform: &'static str,
}

#[tauri::command]
fn lock_status() -> LockStatus {
    LockStatus {
        locked: !windowed_mode(),
        keyboard: lock::status().as_str(),
        platform: std::env::consts::OS,
    }
}

/// The frontend calls this every second; the keyboard guard stands down if it
/// stops, so a frozen app can never trap the keyboard.
#[tauri::command]
fn heartbeat() {
    lock::heartbeat();
}

#[tauri::command]
fn open_accessibility_settings() {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
        .spawn();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // An empty menu removes default accelerators such as Cmd+Q, Cmd+W,
        // Cmd+H and Cmd+M on macOS.
        .menu(Menu::new)
        .invoke_handler(tauri::generate_handler![
            quit_app,
            lock_status,
            heartbeat,
            open_accessibility_settings
        ])
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("main window is defined in tauri.conf.json");

            if windowed_mode() {
                window.set_decorations(true)?;
                window.set_resizable(true)?;
            } else {
                // Uses a borderless same-Space fullscreen on macOS and regular
                // fullscreen on Windows and Linux.
                window.set_simple_fullscreen(true)?;
                lock::engage(&window);
            }

            window.show()?;
            window.set_focus()?;
            Ok(())
        })
        .on_window_event(|_window, event| match event {
            WindowEvent::CloseRequested { api, .. } => {
                if !windowed_mode() && !QUIT_ALLOWED.load(Ordering::SeqCst) {
                    api.prevent_close();
                }
            }
            WindowEvent::Focused(focused) => lock::set_focused(*focused),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building Click Clack");

    app.run(|_app, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            if !windowed_mode() && !QUIT_ALLOWED.load(Ordering::SeqCst) {
                api.prevent_exit();
            }
        }
    });
}
