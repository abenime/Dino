use crate::{
    blocking::BlockingEngine,
    downloads::DownloadBroker,
    permissions::PermissionBroker,
    webview2_adapter::{NativeHandlerContext, WindowsWebView2Adapter},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    sync::{
        atomic::{AtomicU32, Ordering},
        Arc,
    },
};
use tauri::{
    webview::{PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl,
};
use url::Url;

const SHELL_WINDOW_LABEL: &str = "main";
const LOCAL_NEW_TAB_URL: &str = "dino://newtab";
const LOCAL_OFFLINE_URL: &str = "dino://offline";
/// Pages drawn by the trusted shell, so they never get a child webview.
const LOCAL_PAGES: [&str; 6] = [
    LOCAL_NEW_TAB_URL,
    LOCAL_OFFLINE_URL,
    "dino://settings",
    "dino://history",
    "dino://bookmarks",
    "dino://downloads",
];

#[derive(Debug, Clone)]
struct ManagedTab {
    id: String,
    url: String,
    private: bool,
    sleeping: bool,
}

#[derive(Debug)]
pub struct BrowserManager {
    tabs: HashMap<String, ManagedTab>,
    blocker: BlockingEngine,
    permissions: PermissionBroker,
    downloads: DownloadBroker,
    last_layout: HashMap<String, WebviewGeometry>,
    visible_tabs: HashSet<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewportRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebviewGeometry {
    pub tab_id: String,
    pub rect: ViewportRect,
    pub visible: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
enum BrowserEvent {
    #[serde(rename = "navigation-started")]
    NavigationStarted {
        #[serde(rename = "tabId")]
        tab_id: String,
        url: String,
    },
    #[serde(rename = "navigation-completed")]
    NavigationCompleted {
        #[serde(rename = "tabId")]
        tab_id: String,
        url: String,
        title: Option<String>,
    },
    #[serde(rename = "navigation-failed")]
    NavigationFailed {
        #[serde(rename = "tabId")]
        tab_id: String,
        url: String,
        reason: String,
    },
    #[serde(rename = "title-changed")]
    TitleChanged {
        #[serde(rename = "tabId")]
        tab_id: String,
        title: String,
    },
}

impl BrowserManager {
    pub fn new(
        blocker: BlockingEngine,
        permissions: PermissionBroker,
        downloads: DownloadBroker,
    ) -> Self {
        Self {
            tabs: HashMap::new(),
            blocker,
            permissions,
            downloads,
            last_layout: HashMap::new(),
            visible_tabs: HashSet::new(),
        }
    }

    pub fn blocker(&self) -> BlockingEngine {
        self.blocker.clone()
    }

    pub fn create_tab(
        &mut self,
        app: &AppHandle,
        tab_id: String,
        url: String,
        private: bool,
    ) -> Result<(), String> {
        validate_tab_id(&tab_id)?;
        validate_target(&url)?;
        if self.tabs.contains_key(&tab_id) {
            return Err("browser tab already exists".into());
        }
        let tab = ManagedTab {
            id: tab_id.clone(),
            url,
            private,
            sleeping: false,
        };
        if !is_local_url(&tab.url) {
            self.ensure_webview(app, &tab)?;
        }
        self.tabs.insert(tab_id, tab);
        Ok(())
    }

    pub fn close_tab(&mut self, app: &AppHandle, tab_id: &str) -> Result<(), String> {
        validate_tab_id(tab_id)?;
        if !self.tabs.contains_key(tab_id) {
            return Err("unknown browser tab".into());
        }
        self.cancel_permissions_for_tab(app, tab_id);
        self.cancel_downloads_for_tab(app, tab_id);
        if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
            webview
                .close()
                .map_err(|error| format!("webview close failed: {error}"))?;
        }
        self.tabs.remove(tab_id);
        self.last_layout.remove(tab_id);
        self.visible_tabs.remove(tab_id);
        Ok(())
    }

    pub fn navigate(
        &mut self,
        app: &AppHandle,
        tab_id: &str,
        target: String,
    ) -> Result<(), String> {
        validate_tab_id(tab_id)?;
        validate_target(&target)?;
        let existing = self
            .tabs
            .get(tab_id)
            .cloned()
            .ok_or_else(|| "unknown browser tab".to_owned())?;
        self.cancel_permissions_for_tab(app, tab_id);
        self.cancel_downloads_for_tab(app, tab_id);
        let candidate = ManagedTab {
            url: target.clone(),
            sleeping: false,
            ..existing
        };

        if is_local_url(&target) {
            if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
                webview
                    .close()
                    .map_err(|error| format!("local navigation cleanup failed: {error}"))?;
            }
            self.tabs.insert(tab_id.to_owned(), candidate);
            return Ok(());
        }

        let parsed = Url::parse(&target).map_err(|_| "invalid navigation URL".to_owned())?;
        if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
            webview
                .navigate(parsed)
                .map_err(|error| format!("navigation failed: {error}"))?;
        } else {
            self.ensure_webview(app, &candidate)?;
        }
        self.tabs.insert(tab_id.to_owned(), candidate);
        self.show_cached_geometry(app, tab_id)
    }

    pub fn wake_tab(
        &mut self,
        app: &AppHandle,
        tab_id: &str,
        url: &str,
        private: bool,
    ) -> Result<(), String> {
        validate_tab_id(tab_id)?;
        validate_target(url)?;
        let existing = self
            .tabs
            .get(tab_id)
            .cloned()
            .ok_or_else(|| "unknown browser tab".to_owned())?;
        if existing.url != url || existing.private != private {
            return Err("stale browser tab wake request".into());
        }
        if !existing.sleeping {
            return self.show_cached_geometry(app, tab_id);
        }

        let candidate = ManagedTab {
            sleeping: false,
            ..existing
        };
        if !is_local_url(&candidate.url) {
            if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
                WindowsWebView2Adapter::new(self.blocker.clone()).resume(&webview)?;
            } else {
                self.ensure_webview(app, &candidate)?;
            }
        }
        self.tabs.insert(tab_id.to_owned(), candidate);
        self.show_cached_geometry(app, tab_id)
    }

    pub fn navigation_action(
        &self,
        app: &AppHandle,
        tab_id: &str,
        action: &str,
    ) -> Result<(), String> {
        validate_tab_id(tab_id)?;
        if !matches!(action, "back" | "forward" | "reload" | "stop") {
            return Err("unknown navigation action".into());
        }
        let tab = self
            .tabs
            .get(tab_id)
            .ok_or_else(|| "unknown browser tab".to_owned())?;
        if is_local_url(&tab.url) {
            return Ok(());
        }
        if tab.sleeping {
            return Err("browser tab is sleeping".into());
        }
        let webview = app
            .get_webview(&webview_label(tab_id))
            .ok_or_else(|| "remote browser tab has no child webview".to_owned())?;
        WindowsWebView2Adapter::new(self.blocker.clone()).navigation_action(&webview, action)
    }

    pub fn set_layout(
        &mut self,
        app: &AppHandle,
        layout: Vec<WebviewGeometry>,
        visible_tab_ids: Vec<String>,
    ) -> Result<(), String> {
        if layout.len() > 30 || visible_tab_ids.len() > 2 {
            return Err("browser layout exceeds supported bounds".into());
        }

        let mut next_layout = HashMap::with_capacity(layout.len());
        for item in layout {
            validate_tab_id(&item.tab_id)?;
            validate_geometry(&item.rect)?;
            if !self.tabs.contains_key(&item.tab_id) {
                return Err("browser layout refers to an unknown tab".into());
            }
            if next_layout.insert(item.tab_id.clone(), item).is_some() {
                return Err("browser layout contains a duplicate tab".into());
            }
        }

        let mut visible = HashSet::with_capacity(visible_tab_ids.len());
        for tab_id in visible_tab_ids {
            validate_tab_id(&tab_id)?;
            if !self.tabs.contains_key(&tab_id)
                || !next_layout.get(&tab_id).is_some_and(|item| item.visible)
                || !visible.insert(tab_id)
            {
                return Err("browser layout contains an invalid visible tab".into());
            }
        }
        self.last_layout = next_layout;
        self.visible_tabs = visible;

        for tab in self.tabs.values() {
            if let Some(webview) = app.get_webview(&webview_label(&tab.id)) {
                if !self.visible_tabs.contains(&tab.id) || tab.sleeping {
                    webview
                        .hide()
                        .map_err(|error| format!("webview hide failed: {error}"))?;
                }
            }
        }

        for tab_id in self.visible_tabs.clone() {
            self.show_cached_geometry(app, &tab_id)?;
        }
        Ok(())
    }

    pub fn sleep_tabs(&mut self, app: &AppHandle, tab_ids: &[String]) -> Result<(), String> {
        if tab_ids.len() > 30 {
            return Err("sleep request exceeds supported bounds".into());
        }
        for tab_id in tab_ids {
            validate_tab_id(tab_id)?;
            if !self.tabs.contains_key(tab_id) {
                return Err("sleep request refers to an unknown tab".into());
            }
            if self.visible_tabs.contains(tab_id) {
                return Err("visible tabs cannot be put to sleep".into());
            }
        }
        let adapter = WindowsWebView2Adapter::new(self.blocker.clone());
        for tab_id in tab_ids {
            if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
                webview
                    .hide()
                    .map_err(|error| format!("sleeping webview hide failed: {error}"))?;
                adapter.suspend(&webview)?;
            }
            if let Some(tab) = self.tabs.get_mut(tab_id) {
                tab.sleeping = true;
            }
        }
        Ok(())
    }

    fn cancel_permissions_for_tab(&self, app: &AppHandle, tab_id: &str) {
        let request_ids = self.permissions.cancel_for_tab(tab_id);
        if request_ids.is_empty() {
            return;
        }
        if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
            let _ = webview.with_webview(move |_platform| {
                for request_id in request_ids {
                    let _ = crate::permissions::complete_native_request(&request_id, false);
                }
            });
        }
    }

    fn cancel_downloads_for_tab(&self, app: &AppHandle, tab_id: &str) {
        let request_ids = self.downloads.cancel_for_tab(tab_id);
        if request_ids.is_empty() {
            return;
        }
        if let Some(webview) = app.get_webview(&webview_label(tab_id)) {
            let _ = webview.with_webview(move |_platform| {
                for request_id in request_ids {
                    let _ = crate::downloads::complete_native_download(
                        &request_id,
                        false,
                        std::path::Path::new(""),
                    );
                }
            });
        }
    }

    pub fn tab_context_is_current(&self, app: &AppHandle, tab_id: &str) -> bool {
        self.tabs
            .get(tab_id)
            .is_some_and(|tab| !tab.sleeping && !is_local_url(&tab.url))
            && app.get_webview(&webview_label(tab_id)).is_some()
    }

    pub fn permission_context_is_current(
        &self,
        app: &AppHandle,
        tab_id: &str,
        origin: &str,
    ) -> bool {
        let Some(tab) = self.tabs.get(tab_id) else {
            return false;
        };
        if tab.sleeping || is_local_url(&tab.url) {
            return false;
        }
        app.get_webview(&webview_label(tab_id))
            .and_then(|webview| webview.url().ok())
            .and_then(|url| crate::permissions::canonical_secure_origin(url.as_str()).ok())
            .is_some_and(|current| current == origin)
    }

    pub fn complete_permission(
        &self,
        app: &AppHandle,
        tab_id: &str,
        request_id: String,
        allow: bool,
    ) -> Result<(), String> {
        let webview = app
            .get_webview(&webview_label(tab_id))
            .ok_or_else(|| "permission tab is no longer available".to_owned())?;
        webview
            .with_webview(move |_platform| {
                let _ = crate::permissions::complete_native_request(&request_id, allow);
            })
            .map_err(|error| format!("permission completion dispatch failed: {error}"))
    }

    pub fn complete_download(
        &self,
        app: &AppHandle,
        tab_id: &str,
        request_id: String,
        allow: bool,
        path: std::path::PathBuf,
    ) -> Result<(), String> {
        let webview = app
            .get_webview(&webview_label(tab_id))
            .ok_or_else(|| "download tab is no longer available".to_owned())?;
        webview
            .with_webview(move |_platform| {
                let _ =
                    crate::downloads::complete_native_download(&request_id, allow, path.as_path());
            })
            .map_err(|error| format!("download completion dispatch failed: {error}"))
    }

    pub fn clear_browsing_data(&self, app: &AppHandle) -> Result<(), String> {
        for tab in self.tabs.values().filter(|tab| !tab.private) {
            if let Some(webview) = app.get_webview(&webview_label(&tab.id)) {
                webview
                    .clear_all_browsing_data()
                    .map_err(|error| format!("browser data clear failed: {error}"))?;
            }
        }
        Ok(())
    }

    fn show_cached_geometry(&self, app: &AppHandle, tab_id: &str) -> Result<(), String> {
        let tab = self
            .tabs
            .get(tab_id)
            .ok_or_else(|| "unknown browser tab".to_owned())?;
        if tab.sleeping || is_local_url(&tab.url) || !self.visible_tabs.contains(tab_id) {
            return Ok(());
        }
        let item = self
            .last_layout
            .get(tab_id)
            .ok_or_else(|| "visible tab has no cached layout".to_owned())?;
        if !item.visible {
            return Err("visible tab layout is marked hidden".into());
        }
        let webview = app
            .get_webview(&webview_label(tab_id))
            .ok_or_else(|| "visible remote tab has no child webview".to_owned())?;
        webview
            .set_position(LogicalPosition::new(
                item.rect.x.max(0.0),
                item.rect.y.max(0.0),
            ))
            .map_err(|error| format!("webview position failed: {error}"))?;
        webview
            .set_size(LogicalSize::new(
                item.rect.width.max(1.0),
                item.rect.height.max(1.0),
            ))
            .map_err(|error| format!("webview size failed: {error}"))?;
        webview
            .show()
            .map_err(|error| format!("webview show failed: {error}"))?;
        Ok(())
    }

    fn ensure_webview(&self, app: &AppHandle, tab: &ManagedTab) -> Result<(), String> {
        if app.get_webview(&webview_label(&tab.id)).is_some() {
            return Ok(());
        }
        let target = Url::parse(&tab.url).map_err(|_| "invalid webview URL".to_owned())?;
        let adapter = WindowsWebView2Adapter::new(self.blocker.clone());
        let blocked_count = Arc::new(AtomicU32::new(0));
        let policy = adapter.clone();
        let policy_permissions = self.permissions.clone();
        let policy_downloads = self.downloads.clone();
        let policy_app = app.clone();
        let policy_tab_id = tab.id.clone();
        let load_app = app.clone();
        let load_tab_id = tab.id.clone();
        let load_blocked_count = blocked_count.clone();
        let title_app = app.clone();
        let title_tab_id = tab.id.clone();

        let builder = WebviewBuilder::new(webview_label(&tab.id), WebviewUrl::External(target))
            .on_navigation(move |url| {
                for request_id in policy_permissions.cancel_for_tab(&policy_tab_id) {
                    let _ = crate::permissions::complete_native_request(&request_id, false);
                }
                for request_id in policy_downloads.cancel_for_tab(&policy_tab_id) {
                    let _ = crate::downloads::complete_native_download(
                        &request_id,
                        false,
                        std::path::Path::new(""),
                    );
                }
                let outcome = policy.navigation_policy(url);
                if outcome.is_blocked() {
                    let reason = outcome
                        .matched_domain
                        .map(|domain| format!("blocked tracker host {domain}"))
                        .unwrap_or_else(|| "navigation blocked by policy".into());
                    let _ = policy_app.emit_to(
                        SHELL_WINDOW_LABEL,
                        "browser-event",
                        BrowserEvent::NavigationFailed {
                            tab_id: policy_tab_id.clone(),
                            url: url.to_string(),
                            reason,
                        },
                    );
                    false
                } else {
                    true
                }
            })
            .on_page_load(move |_webview, payload| {
                let event = match payload.event() {
                    PageLoadEvent::Started => {
                        load_blocked_count.store(0, Ordering::Relaxed);
                        BrowserEvent::NavigationStarted {
                            tab_id: load_tab_id.clone(),
                            url: payload.url().to_string(),
                        }
                    }
                    PageLoadEvent::Finished => BrowserEvent::NavigationCompleted {
                        tab_id: load_tab_id.clone(),
                        url: payload.url().to_string(),
                        title: None,
                    },
                };
                let _ = load_app.emit_to(SHELL_WINDOW_LABEL, "browser-event", event);
            })
            .on_document_title_changed(move |_webview, title| {
                let _ = title_app.emit_to(
                    SHELL_WINDOW_LABEL,
                    "browser-event",
                    BrowserEvent::TitleChanged {
                        tab_id: title_tab_id.clone(),
                        title: title.chars().take(200).collect(),
                    },
                );
            });
        let builder = adapter.harden(builder, tab.private);
        let window = app
            .get_window(SHELL_WINDOW_LABEL)
            .ok_or_else(|| "main window is unavailable".to_owned())?;
        let webview = window
            .add_child(
                builder,
                LogicalPosition::new(0.0, 118.0),
                LogicalSize::new(1.0, 1.0),
            )
            .map_err(|error| format!("child webview creation failed: {error}"))?;
        webview
            .hide()
            .map_err(|error| format!("initial webview hide failed: {error}"))?;
        adapter.install_native_handlers(
            &webview,
            NativeHandlerContext {
                app: app.clone(),
                tab_id: tab.id.clone(),
                blocked_count,
                permissions: self.permissions.clone(),
                downloads: self.downloads.clone(),
                private: tab.private,
            },
        )?;
        Ok(())
    }
}

pub(crate) fn is_local_url(url: &str) -> bool {
    LOCAL_PAGES.contains(&url)
}

fn validate_target(target: &str) -> Result<(), String> {
    if is_local_url(target) {
        return Ok(());
    }
    if target.len() > 4096 || target.chars().any(char::is_control) {
        return Err("target URL is outside supported bounds".into());
    }
    let parsed = Url::parse(target).map_err(|_| "target URL is invalid".to_owned())?;
    if !matches!(parsed.scheme(), "http" | "https")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("only non-credentialed HTTP, HTTPS, and Dino local pages are allowed".into());
    }
    Ok(())
}

fn validate_geometry(rect: &ViewportRect) -> Result<(), String> {
    let values = [rect.x, rect.y, rect.width, rect.height];
    if values
        .iter()
        .any(|value| !value.is_finite() || value.abs() > 100_000.0)
        || rect.width <= 0.0
        || rect.height <= 0.0
    {
        return Err("invalid browser view geometry".into());
    }
    Ok(())
}

fn validate_tab_id(tab_id: &str) -> Result<(), String> {
    if tab_id.is_empty()
        || tab_id.len() > 100
        || !tab_id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("invalid tab identifier".into());
    }
    Ok(())
}

fn webview_label(tab_id: &str) -> String {
    format!("page-{tab_id}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn targets_are_restricted_to_browser_safe_schemes() {
        assert!(validate_target("https://example.com/path").is_ok());
        assert!(validate_target(LOCAL_NEW_TAB_URL).is_ok());
        assert!(validate_target("dino://downloads").is_ok());
        assert!(validate_target("dino://unknown").is_err());
        assert!(validate_target("file:///C:/secret.txt").is_err());
        assert!(validate_target("javascript:alert(1)").is_err());
    }

    #[test]
    fn webview_labels_cannot_be_injected() {
        assert!(validate_tab_id("tab-deadbeef_12").is_ok());
        assert!(validate_tab_id("../main").is_err());
        assert!(validate_tab_id("page:main").is_err());
    }

    #[test]
    fn geometry_rejects_non_finite_and_unbounded_values() {
        assert!(validate_geometry(&ViewportRect {
            x: 0.0,
            y: 118.0,
            width: 800.0,
            height: 600.0
        })
        .is_ok());
        assert!(validate_geometry(&ViewportRect {
            x: f64::NAN,
            y: 0.0,
            width: 1.0,
            height: 1.0
        })
        .is_err());
        assert!(validate_geometry(&ViewportRect {
            x: 0.0,
            y: 0.0,
            width: 0.0,
            height: 1.0
        })
        .is_err());
    }
}
