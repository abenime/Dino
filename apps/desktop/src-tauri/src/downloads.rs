use parking_lot::Mutex;
use serde::Serialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use url::Url;
use uuid::Uuid;

const MAX_PENDING_DOWNLOADS: usize = 16;
const DOWNLOAD_TTL: Duration = Duration::from_secs(60);
const MAX_PATH_LENGTH: usize = 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadRecord {
    pub id: String,
    pub tab_id: String,
    pub url: String,
    pub file_name: String,
    pub is_private: bool,
    pub status: &'static str,
    pub received_bytes: u64,
    pub total_bytes: Option<u64>,
    pub created_at: u128,
}

#[derive(Debug)]
struct PendingDownload {
    tab_id: String,
    path: PathBuf,
    created_at: Instant,
}

#[derive(Debug)]
pub struct DownloadResolution {
    pub tab_id: String,
    pub path: PathBuf,
    pub allow: bool,
    pub stale: bool,
}

#[derive(Clone, Debug, Default)]
pub struct DownloadBroker {
    pending: Arc<Mutex<HashMap<String, PendingDownload>>>,
}

impl DownloadBroker {
    pub fn register(
        &self,
        tab_id: String,
        raw_url: &str,
        suggested_path: &Path,
        is_private: bool,
    ) -> Result<DownloadRecord, String> {
        validate_id(&tab_id)?;
        let url = Url::parse(raw_url).map_err(|_| "download URL is invalid")?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
        {
            return Err("download URL is not an allowed network origin".into());
        }
        let path = sanitized_download_path(suggested_path, &url)?;
        let id = format!("download-{}", Uuid::new_v4().simple());
        let mut pending = self.pending.lock();
        pending.retain(|_, item| item.created_at.elapsed() <= DOWNLOAD_TTL);
        if pending.len() >= MAX_PENDING_DOWNLOADS {
            return Err("too many pending downloads".into());
        }
        pending.insert(
            id.clone(),
            PendingDownload {
                tab_id: tab_id.clone(),
                path: path.clone(),
                created_at: Instant::now(),
            },
        );
        Ok(DownloadRecord {
            id,
            tab_id,
            url: format!("{}/", url.origin().ascii_serialization()),
            file_name: path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("download")
                .to_owned(),
            is_private,
            status: "awaiting-confirmation",
            received_bytes: 0,
            total_bytes: None,
            created_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis(),
        })
    }

    pub fn context(&self, id: &str) -> Result<String, String> {
        validate_id(id)?;
        self.pending
            .lock()
            .get(id)
            .map(|item| item.tab_id.clone())
            .ok_or_else(|| "download request expired".to_owned())
    }

    pub fn decide(
        &self,
        id: &str,
        requested_allow: bool,
        context_is_current: bool,
    ) -> Result<DownloadResolution, String> {
        validate_id(id)?;
        let request = self
            .pending
            .lock()
            .remove(id)
            .ok_or_else(|| "download request expired".to_owned())?;
        let stale = request.created_at.elapsed() > DOWNLOAD_TTL || !context_is_current;
        Ok(DownloadResolution {
            tab_id: request.tab_id,
            path: request.path,
            allow: requested_allow && !stale,
            stale,
        })
    }

    pub fn cancel(&self, id: &str) -> bool {
        self.pending.lock().remove(id).is_some()
    }

    pub fn cancel_for_tab(&self, tab_id: &str) -> Vec<String> {
        let mut pending = self.pending.lock();
        let ids = pending
            .iter()
            .filter(|(_, request)| request.tab_id == tab_id)
            .map(|(id, _)| id.clone())
            .collect::<Vec<_>>();
        for id in &ids {
            pending.remove(id);
        }
        ids
    }
}

fn sanitized_download_path(suggested: &Path, url: &Url) -> Result<PathBuf, String> {
    let parent = suggested
        .parent()
        .filter(|path| path.is_absolute())
        .ok_or_else(|| "WebView2 did not provide a safe download directory".to_owned())?;
    let suggestion = suggested
        .file_name()
        .and_then(|value| value.to_str())
        .or_else(|| {
            url.path_segments()
                .and_then(|mut segments| segments.next_back())
        })
        .unwrap_or("download");
    let path = parent.join(sanitize_file_name(suggestion));
    if path.to_string_lossy().chars().count() > MAX_PATH_LENGTH {
        return Err("download path is too long".into());
    }
    Ok(path)
}

pub fn sanitize_file_name(input: &str) -> String {
    let cleaned: String = input
        .chars()
        .map(|character| {
            if character.is_control()
                || matches!(
                    character,
                    '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'
                )
            {
                '_'
            } else {
                character
            }
        })
        .take(180)
        .collect();
    let cleaned = cleaned.trim().trim_end_matches(['.', ' ']);
    let device_stem = cleaned
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let reserved = matches!(device_stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || device_stem
            .strip_prefix("COM")
            .or_else(|| device_stem.strip_prefix("LPT"))
            .is_some_and(|number| {
                number.len() == 1 && number.as_bytes()[0].is_ascii_digit() && number != "0"
            });
    if cleaned.is_empty() || reserved {
        "download".to_owned()
    } else {
        cleaned.to_owned()
    }
}

#[cfg(windows)]
struct NativePendingDownload {
    args: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadStartingEventArgs,
    deferral: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Deferral,
}

#[cfg(windows)]
thread_local! {
    // Download deferrals belong to the WebView2 apartment and never cross threads.
    static NATIVE_PENDING: std::cell::RefCell<HashMap<String, NativePendingDownload>> =
        std::cell::RefCell::new(HashMap::new());
}

#[cfg(windows)]
pub fn store_native_download(
    id: String,
    args: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadStartingEventArgs,
    deferral: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Deferral,
) -> Result<(), String> {
    validate_id(&id)?;
    NATIVE_PENDING.with(|pending| {
        let mut pending = pending.borrow_mut();
        if pending.len() >= MAX_PENDING_DOWNLOADS || pending.contains_key(&id) {
            return Err("native download request capacity exceeded".into());
        }
        pending.insert(id, NativePendingDownload { args, deferral });
        Ok(())
    })
}

#[cfg(windows)]
pub fn complete_native_download(id: &str, allow: bool, path: &Path) -> Result<(), String> {
    use windows::core::HSTRING;

    validate_id(id)?;
    let request = NATIVE_PENDING
        .with(|pending| pending.borrow_mut().remove(id))
        .ok_or_else(|| "native download request expired".to_owned())?;
    let action = (|| -> windows::core::Result<()> {
        unsafe {
            if allow {
                let destination = HSTRING::from(path.to_string_lossy().as_ref());
                request.args.SetResultFilePath(&destination)?;
                request.args.SetCancel(false)?;
            } else {
                request.args.SetCancel(true)?;
            }
            request.args.SetHandled(true)
        }
    })();
    let completion = unsafe { request.deferral.Complete() };
    action
        .and(completion)
        .map_err(|error| format!("download completion failed: {error}"))
}

fn validate_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 100
        || !id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err("invalid download identifier".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_are_safe_on_windows() {
        assert_eq!(sanitize_file_name("report<final>.pdf"), "report_final_.pdf");
        assert_eq!(sanitize_file_name("CON"), "download");
        assert_eq!(sanitize_file_name("con.txt"), "download");
        assert_eq!(sanitize_file_name("COM1.log"), "download");
        assert_eq!(sanitize_file_name("..."), "download");
    }
}
