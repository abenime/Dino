mod blocking;
mod browser_manager;
mod downloads;
mod permissions;
mod persistence;
mod webview2_adapter;

use blocking::{BlockingEngine, TrackerEntry};
use browser_manager::{BrowserManager, WebviewGeometry};
use downloads::DownloadBroker;
use parking_lot::Mutex;
use permissions::{PermissionBroker, PermissionDecision};
use serde_json::Value;
use tauri::{AppHandle, State};

struct AppState {
    browser: Mutex<BrowserManager>,
    permissions: PermissionBroker,
    downloads: DownloadBroker,
}

impl Default for AppState {
    fn default() -> Self {
        let blocker = BlockingEngine::default();
        let permissions = PermissionBroker::default();
        let downloads = DownloadBroker::default();
        Self {
            browser: Mutex::new(BrowserManager::new(
                blocker,
                permissions.clone(),
                downloads.clone(),
            )),
            permissions,
            downloads,
        }
    }
}

#[tauri::command]
async fn load_state(app: AppHandle) -> Result<Option<Value>, String> {
    persistence::load(&app)
}

#[tauri::command]
async fn save_state(app: AppHandle, snapshot: Value) -> Result<(), String> {
    persistence::save(&app, &snapshot)
}

#[tauri::command]
async fn create_browser_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    url: String,
    is_private: bool,
) -> Result<(), String> {
    state
        .browser
        .lock()
        .create_tab(&app, tab_id, url, is_private)
}

#[tauri::command]
async fn close_browser_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
) -> Result<(), String> {
    state.browser.lock().close_tab(&app, &tab_id)
}

#[tauri::command]
async fn navigate_browser_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    url: String,
) -> Result<(), String> {
    state.browser.lock().navigate(&app, &tab_id, url)
}

#[tauri::command]
async fn browser_navigation_action(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    action: String,
) -> Result<(), String> {
    state
        .browser
        .lock()
        .navigation_action(&app, &tab_id, &action)
}

#[tauri::command]
async fn set_browser_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    layout: Vec<WebviewGeometry>,
    visible_tab_ids: Vec<String>,
) -> Result<(), String> {
    state
        .browser
        .lock()
        .set_layout(&app, layout, visible_tab_ids)
}

#[tauri::command]
async fn sleep_browser_tabs(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_ids: Vec<String>,
) -> Result<(), String> {
    state.browser.lock().sleep_tabs(&app, &tab_ids)
}

#[tauri::command]
async fn wake_browser_tab(
    app: AppHandle,
    state: State<'_, AppState>,
    tab_id: String,
    url: String,
    is_private: bool,
) -> Result<(), String> {
    state
        .browser
        .lock()
        .wake_tab(&app, &tab_id, &url, is_private)
}

#[tauri::command]
async fn configure_blocking(
    state: State<'_, AppState>,
    enabled: bool,
    entries: Vec<TrackerEntry>,
) -> Result<(), String> {
    state.browser.lock().blocker().configure(enabled, entries)
}

#[tauri::command]
async fn decide_permission(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    decision: PermissionDecision,
) -> Result<(), String> {
    let (tab_id, origin) = state.permissions.context(&request_id)?;
    let context_is_current = state
        .browser
        .lock()
        .permission_context_is_current(&app, &tab_id, &origin);
    let resolution = state
        .permissions
        .decide(&request_id, decision, context_is_current)?;
    state.browser.lock().complete_permission(
        &app,
        &resolution.tab_id,
        request_id,
        resolution.allow,
    )?;
    if resolution.stale && decision == PermissionDecision::AllowOnce {
        return Err("stale permission request was denied".into());
    }
    Ok(())
}

#[tauri::command]
async fn decide_download(
    app: AppHandle,
    state: State<'_, AppState>,
    download_id: String,
    allow: bool,
) -> Result<(), String> {
    let tab_id = state.downloads.context(&download_id)?;
    let context_is_current = state.browser.lock().tab_context_is_current(&app, &tab_id);
    let resolution = state
        .downloads
        .decide(&download_id, allow, context_is_current)?;
    state.browser.lock().complete_download(
        &app,
        &resolution.tab_id,
        download_id,
        resolution.allow,
        resolution.path,
    )?;
    if resolution.stale && allow {
        return Err("stale download request was cancelled".into());
    }
    Ok(())
}

#[tauri::command]
async fn clear_browser_data(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.browser.lock().clear_browsing_data(&app)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            create_browser_tab,
            close_browser_tab,
            navigate_browser_tab,
            browser_navigation_action,
            set_browser_layout,
            sleep_browser_tabs,
            wake_browser_tab,
            configure_blocking,
            decide_permission,
            decide_download,
            clear_browser_data,
        ])
        .run(tauri::generate_context!())
        .expect("Dino desktop runtime failed");
}
