use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::OnceLock,
};
use tauri::{AppHandle, Manager};
use url::Url;

const MAX_STATE_BYTES: usize = 2 * 1024 * 1024;
const STATE_FILE: &str = "browser-state.json";
const BACKUP_FILE: &str = "browser-state.backup.json";
const MAX_TABS: usize = 30;
const MAX_HISTORY: usize = 500;
const MAX_BOOKMARKS: usize = 250;
const MAX_DOWNLOADS: usize = 100;
const MAX_URL: usize = 4096;
const MAX_TITLE: usize = 200;
const VALID_THEMES: &[&str] = &[
    "haunted-graveyard",
    "cursed-jungle",
    "meteor-wasteland",
    "fossil-laboratory",
    "midnight-museum",
];
const VALID_DINOS: &[&str] = &[
    "tyrannosaurus",
    "triceratops",
    "velociraptor",
    "stegosaurus",
    "ankylosaurus",
    "spinosaurus",
    "parasaurolophus",
    "brachiosaurus",
];
static SAVE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct BrowserSnapshot {
    schema_version: u8,
    onboarding_complete: bool,
    settings: BrowserSettings,
    tabs: Vec<StoredTab>,
    active_tab_id: String,
    bookmarks: Vec<StoredBookmark>,
    history: Vec<StoredHistory>,
    downloads: Vec<StoredDownload>,
    /// Read from sessions saved before split pairs. The shell no longer writes it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    split: Option<StoredSplit>,
    #[serde(default)]
    splits: Vec<StoredSplitPair>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct BrowserSettings {
    theme_id: String,
    dino_id: String,
    search_engine: String,
    homepage: String,
    reduced_motion: bool,
    muted: bool,
    blocking_enabled: bool,
    sleep_after_minutes: f64,
    restore_session: bool,
    show_favorites: bool,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredTab {
    id: String,
    title: String,
    url: String,
    display_url: String,
    favicon: Option<String>,
    is_private: bool,
    is_pinned: bool,
    loading: bool,
    can_go_back: bool,
    can_go_forward: bool,
    lifecycle: String,
    created_at: u64,
    last_active_at: u64,
    last_backgrounded_at: Option<u64>,
    zoom: f64,
    blocked_count: u32,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredBookmark {
    id: String,
    title: String,
    url: String,
    created_at: u64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredHistory {
    id: String,
    title: String,
    url: String,
    visited_at: u64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredDownload {
    id: String,
    tab_id: String,
    url: String,
    file_name: String,
    is_private: bool,
    destination: Option<String>,
    status: String,
    received_bytes: f64,
    total_bytes: Option<f64>,
    created_at: u64,
    error: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredSplit {
    enabled: bool,
    secondary_tab_id: Option<String>,
    ratio: f64,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredSplitPair {
    left_id: String,
    right_id: String,
    ratio: f64,
}

fn state_directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| format!("app data path unavailable: {error}"))
}

pub fn load(app: &AppHandle) -> Result<Option<Value>, String> {
    load_from_directory(&state_directory(app)?)
}

fn load_from_directory(directory: &Path) -> Result<Option<Value>, String> {
    let primary = directory.join(STATE_FILE);
    let backup = directory.join(BACKUP_FILE);
    match read_document(&primary) {
        Ok(Some(snapshot)) => serialize_snapshot(snapshot).map(Some),
        Ok(None) | Err(_) => match read_document(&backup) {
            Ok(Some(snapshot)) => serialize_snapshot(snapshot).map(Some),
            Ok(None) => Ok(None),
            Err(error) => Err(format!("saved state and backup are unavailable: {error}")),
        },
    }
}

fn read_document(path: &Path) -> Result<Option<BrowserSnapshot>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let metadata = fs::metadata(path).map_err(|error| format!("state metadata failed: {error}"))?;
    if metadata.len() as usize > MAX_STATE_BYTES {
        return Err("saved state exceeds the safety limit".into());
    }
    let bytes = fs::read(path).map_err(|error| format!("state read failed: {error}"))?;
    let snapshot: BrowserSnapshot = serde_json::from_slice(&bytes)
        .map_err(|error| format!("state does not match the supported schema: {error}"))?;
    validate_snapshot(&snapshot)?;
    Ok(Some(snapshot))
}

pub fn save(app: &AppHandle, document: &Value) -> Result<(), String> {
    let snapshot: BrowserSnapshot = serde_json::from_value(document.clone())
        .map_err(|error| format!("state does not match the supported schema: {error}"))?;
    validate_snapshot(&snapshot)?;
    let bytes = serde_json::to_vec(&snapshot)
        .map_err(|error| format!("state serialization failed: {error}"))?;
    if bytes.len() > MAX_STATE_BYTES {
        return Err("state exceeds the 2 MiB safety limit".into());
    }

    let directory = state_directory(app)?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("state directory creation failed: {error}"))?;
    let _guard = SAVE_LOCK.get_or_init(|| Mutex::new(())).lock();
    save_to_directory(&directory, &bytes)
}

fn serialize_snapshot(snapshot: BrowserSnapshot) -> Result<Value, String> {
    serde_json::to_value(snapshot).map_err(|error| format!("state serialization failed: {error}"))
}

fn validate_snapshot(snapshot: &BrowserSnapshot) -> Result<(), String> {
    if snapshot.schema_version != 2 {
        return Err("unsupported browser-state schema version".into());
    }
    if !VALID_THEMES.contains(&snapshot.settings.theme_id.as_str())
        || !VALID_DINOS.contains(&snapshot.settings.dino_id.as_str())
        || !matches!(
            snapshot.settings.search_engine.as_str(),
            "google" | "duckduckgo" | "brave" | "bing"
        )
        || !snapshot.settings.sleep_after_minutes.is_finite()
        || !(1.0..=120.0).contains(&snapshot.settings.sleep_after_minutes)
    {
        return Err("browser settings are outside supported bounds".into());
    }
    validate_browser_url(&snapshot.settings.homepage, true)?;

    if snapshot.tabs.is_empty() || snapshot.tabs.len() > MAX_TABS {
        return Err("saved tab count is outside supported bounds".into());
    }
    let mut tab_ids = HashSet::with_capacity(snapshot.tabs.len());
    for tab in &snapshot.tabs {
        validate_identifier(&tab.id)?;
        if !tab_ids.insert(tab.id.as_str()) || tab.is_private {
            return Err("saved tabs contain duplicates or private data".into());
        }
        validate_bounded_text(&tab.title, MAX_TITLE, "tab title")?;
        validate_bounded_text(&tab.display_url, MAX_URL, "display URL")?;
        validate_browser_url(&tab.url, true)?;
        if let Some(favicon) = &tab.favicon {
            validate_browser_url(favicon, false)?;
        }
        if !matches!(
            tab.lifecycle.as_str(),
            "active" | "background" | "sleeping" | "discarded"
        ) || !tab.zoom.is_finite()
            || !(0.25..=5.0).contains(&tab.zoom)
        {
            return Err("saved tab state is invalid".into());
        }
    }
    if !tab_ids.contains(snapshot.active_tab_id.as_str()) {
        return Err("active tab is not present in saved tabs".into());
    }

    if snapshot.bookmarks.len() > MAX_BOOKMARKS
        || snapshot.history.len() > MAX_HISTORY
        || snapshot.downloads.len() > MAX_DOWNLOADS
    {
        return Err("saved collection exceeds supported bounds".into());
    }
    validate_unique_records(
        snapshot.bookmarks.iter().map(|entry| entry.id.as_str()),
        "bookmark",
    )?;
    validate_unique_records(
        snapshot.history.iter().map(|entry| entry.id.as_str()),
        "history",
    )?;
    validate_unique_records(
        snapshot.downloads.iter().map(|entry| entry.id.as_str()),
        "download",
    )?;
    for bookmark in &snapshot.bookmarks {
        validate_identifier(&bookmark.id)?;
        validate_bounded_text(&bookmark.title, MAX_TITLE, "bookmark title")?;
        validate_browser_url(&bookmark.url, false)?;
    }
    for history in &snapshot.history {
        validate_identifier(&history.id)?;
        validate_bounded_text(&history.title, MAX_TITLE, "history title")?;
        validate_browser_url(&history.url, false)?;
    }
    for download in &snapshot.downloads {
        validate_identifier(&download.id)?;
        validate_identifier(&download.tab_id)?;
        validate_browser_url(&download.url, false)?;
        if download.is_private {
            return Err("private download metadata cannot be persisted".into());
        }
        validate_bounded_text(&download.file_name, 180, "download filename")?;
        if download
            .file_name
            .chars()
            .any(|character| character.is_control() || matches!(character, '/' | '\\'))
        {
            return Err("download filename is unsafe".into());
        }
        if let Some(destination) = &download.destination {
            validate_bounded_text(destination, 1024, "download destination")?;
        }
        if let Some(error) = &download.error {
            validate_bounded_text(error, 500, "download error")?;
        }
        if !matches!(
            download.status.as_str(),
            "pending"
                | "awaiting-confirmation"
                | "downloading"
                | "complete"
                | "cancelled"
                | "failed"
        ) || !download.received_bytes.is_finite()
            || download.received_bytes < 0.0
            || download
                .total_bytes
                .is_some_and(|bytes| !bytes.is_finite() || bytes < 0.0)
        {
            return Err("download metadata is invalid".into());
        }
    }

    if let Some(split) = &snapshot.split {
        validate_split_ratio(split.ratio)?;
        if split.enabled {
            let secondary = split
                .secondary_tab_id
                .as_deref()
                .ok_or_else(|| "split view has no secondary tab".to_owned())?;
            if secondary == snapshot.active_tab_id || !tab_ids.contains(secondary) {
                return Err("split view refers to an invalid secondary tab".into());
            }
        }
    }
    let mut paired = HashSet::with_capacity(snapshot.splits.len() * 2);
    for split in &snapshot.splits {
        validate_split_ratio(split.ratio)?;
        for tab_id in [split.left_id.as_str(), split.right_id.as_str()] {
            if !tab_ids.contains(tab_id) || !paired.insert(tab_id) {
                return Err("split view refers to a missing or reused tab".into());
            }
        }
    }
    Ok(())
}

fn validate_split_ratio(ratio: f64) -> Result<(), String> {
    if !ratio.is_finite() || !(0.25..=0.75).contains(&ratio) {
        return Err("split ratio is invalid".into());
    }
    Ok(())
}

fn validate_unique_records<'a>(
    ids: impl Iterator<Item = &'a str>,
    label: &str,
) -> Result<(), String> {
    let mut seen = HashSet::new();
    for id in ids {
        if !seen.insert(id) {
            return Err(format!("saved {label} records contain duplicate IDs"));
        }
    }
    Ok(())
}

fn validate_identifier(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 100
        || !id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("saved record contains an invalid identifier".into());
    }
    Ok(())
}

fn validate_bounded_text(value: &str, max: usize, label: &str) -> Result<(), String> {
    if value.chars().count() > max || value.chars().any(char::is_control) {
        return Err(format!("{label} is outside supported bounds"));
    }
    Ok(())
}

fn validate_browser_url(value: &str, allow_local: bool) -> Result<(), String> {
    if value.len() > MAX_URL || value.chars().any(char::is_control) {
        return Err("saved URL is outside supported bounds".into());
    }
    if allow_local && crate::browser_manager::is_local_url(value) {
        return Ok(());
    }
    let url = Url::parse(value).map_err(|_| "saved URL is malformed")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("saved URL uses an unsupported or credentialed origin".into());
    }
    Ok(())
}

fn save_to_directory(directory: &Path, bytes: &[u8]) -> Result<(), String> {
    let primary = directory.join(STATE_FILE);
    let backup = directory.join(BACKUP_FILE);
    let temporary = directory.join(format!("{STATE_FILE}.tmp"));
    {
        let mut file = fs::File::create(&temporary)
            .map_err(|error| format!("temporary state creation failed: {error}"))?;
        file.write_all(bytes)
            .map_err(|error| format!("temporary state write failed: {error}"))?;
        file.sync_all()
            .map_err(|error| format!("temporary state sync failed: {error}"))?;
    }

    if backup.exists() {
        fs::remove_file(&backup).map_err(|error| format!("old backup removal failed: {error}"))?;
    }
    if primary.exists() {
        fs::rename(&primary, &backup).map_err(|error| format!("state backup failed: {error}"))?;
    }
    if let Err(error) = fs::rename(&temporary, &primary) {
        if backup.exists() {
            let _ = fs::rename(&backup, &primary);
        }
        return Err(format!("state commit failed: {error}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_snapshot() -> Value {
        serde_json::json!({
            "schemaVersion": 2,
            "onboardingComplete": true,
            "settings": {
                "themeId": "haunted-graveyard",
                "dinoId": "tyrannosaurus",
                "searchEngine": "duckduckgo",
                "homepage": "dino://newtab",
                "reducedMotion": false,
                "muted": false,
                "blockingEnabled": true,
                "sleepAfterMinutes": 15,
                "restoreSession": true,
                "showFavorites": true
            },
            "tabs": [{
                "id": "tab-one",
                "title": "Example",
                "url": "https://example.com/",
                "displayUrl": "example.com",
                "isPrivate": false,
                "isPinned": false,
                "loading": false,
                "canGoBack": false,
                "canGoForward": false,
                "lifecycle": "active",
                "createdAt": 1,
                "lastActiveAt": 1,
                "zoom": 1,
                "blockedCount": 0
            }],
            "activeTabId": "tab-one",
            "bookmarks": [],
            "history": [],
            "downloads": [],
            "split": { "enabled": false, "secondaryTabId": null, "ratio": 0.5 }
        })
    }

    #[test]
    fn typed_state_accepts_the_supported_envelope() {
        let snapshot: BrowserSnapshot = serde_json::from_value(valid_snapshot()).unwrap();
        validate_snapshot(&snapshot).unwrap();
    }

    #[test]
    fn split_pairs_need_two_distinct_saved_tabs() {
        let mut value = valid_snapshot();
        value.as_object_mut().unwrap().remove("split");
        value["settings"]["searchEngine"] = Value::from("google");
        let mut second = value["tabs"][0].clone();
        second["id"] = Value::from("tab-two");
        value["tabs"].as_array_mut().unwrap().push(second);

        let pair = serde_json::json!({ "leftId": "tab-one", "rightId": "tab-two", "ratio": 0.5 });
        value["splits"] = serde_json::json!([pair]);
        let snapshot: BrowserSnapshot = serde_json::from_value(value.clone()).unwrap();
        validate_snapshot(&snapshot).unwrap();
        let saved = serde_json::to_value(&snapshot).unwrap();
        assert!(saved.get("split").is_none());
        assert_eq!(saved["splits"], value["splits"]);

        value["splits"] = serde_json::json!([pair, pair]);
        let reused: BrowserSnapshot = serde_json::from_value(value.clone()).unwrap();
        assert!(validate_snapshot(&reused).is_err());

        value["splits"] =
            serde_json::json!([{ "leftId": "tab-one", "rightId": "tab-gone", "ratio": 0.5 }]);
        let missing: BrowserSnapshot = serde_json::from_value(value).unwrap();
        assert!(validate_snapshot(&missing).is_err());
    }

    #[test]
    fn private_or_unknown_state_is_rejected() {
        let mut private = valid_snapshot();
        private["tabs"][0]["isPrivate"] = Value::Bool(true);
        let snapshot: BrowserSnapshot = serde_json::from_value(private).unwrap();
        assert!(validate_snapshot(&snapshot).is_err());

        let mut unknown = valid_snapshot();
        unknown["unexpected"] = Value::Bool(true);
        assert!(serde_json::from_value::<BrowserSnapshot>(unknown).is_err());
    }

    #[test]
    fn writes_replaceable_json_with_backup_and_recovers_missing_primary() {
        let directory = tempfile::tempdir().unwrap();
        let bytes = serde_json::to_vec(&valid_snapshot()).unwrap();
        save_to_directory(directory.path(), &bytes).unwrap();
        save_to_directory(directory.path(), &bytes).unwrap();
        fs::remove_file(directory.path().join(STATE_FILE)).unwrap();
        assert!(load_from_directory(directory.path()).unwrap().is_some());
    }
}
