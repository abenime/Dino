use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use url::Url;

const MAX_PENDING_REQUESTS: usize = 32;
const REQUEST_TTL: Duration = Duration::from_secs(30);
const ORIGIN_RATE_LIMIT: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PermissionKind {
    Camera,
    Microphone,
    Location,
    Notifications,
    Clipboard,
    Midi,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PermissionDecision {
    AllowOnce,
    Deny,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionPrompt {
    pub id: String,
    pub tab_id: String,
    pub origin: String,
    pub kind: PermissionKind,
    pub requested_at: u64,
}

#[derive(Debug, Clone)]
pub struct PendingPermission {
    pub origin: String,
    pub tab_id: String,
    created_at: Instant,
}

#[derive(Debug)]
pub struct PermissionResolution {
    pub tab_id: String,
    pub allow: bool,
    pub stale: bool,
}

#[derive(Debug, Default)]
struct BrokerState {
    pending: HashMap<String, PendingPermission>,
    recent_origins: HashMap<String, Instant>,
}

#[derive(Clone, Debug, Default)]
pub struct PermissionBroker {
    inner: Arc<Mutex<BrokerState>>,
}

impl PermissionBroker {
    pub fn register(
        &self,
        id: String,
        tab_id: String,
        raw_origin: &str,
        kind: PermissionKind,
    ) -> Result<PermissionPrompt, String> {
        validate_request_id(&id)?;
        validate_tab_id(&tab_id)?;
        let origin = canonical_secure_origin(raw_origin)?;
        let now = Instant::now();
        let mut state = self.inner.lock();
        state
            .recent_origins
            .retain(|_, seen| now.duration_since(*seen) <= REQUEST_TTL);
        if state
            .recent_origins
            .get(&origin)
            .is_some_and(|seen| now.duration_since(*seen) < ORIGIN_RATE_LIMIT)
        {
            return Err("permission request was rate limited".into());
        }
        if state.pending.len() >= MAX_PENDING_REQUESTS || state.pending.contains_key(&id) {
            return Err("permission request capacity exceeded".into());
        }
        state.recent_origins.insert(origin.clone(), now);
        state.pending.insert(
            id.clone(),
            PendingPermission {
                origin: origin.clone(),
                tab_id: tab_id.clone(),
                created_at: now,
            },
        );
        Ok(PermissionPrompt {
            id,
            tab_id,
            origin,
            kind,
            requested_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
                .min(u128::from(u64::MAX)) as u64,
        })
    }

    pub fn context(&self, id: &str) -> Result<(String, String), String> {
        validate_request_id(id)?;
        let state = self.inner.lock();
        let pending = state
            .pending
            .get(id)
            .ok_or_else(|| "permission request expired".to_owned())?;
        Ok((pending.tab_id.clone(), pending.origin.clone()))
    }

    pub fn decide(
        &self,
        id: &str,
        decision: PermissionDecision,
        context_is_current: bool,
    ) -> Result<PermissionResolution, String> {
        validate_request_id(id)?;
        let request = self
            .inner
            .lock()
            .pending
            .remove(id)
            .ok_or_else(|| "permission request expired".to_owned())?;
        let stale = request.created_at.elapsed() > REQUEST_TTL || !context_is_current;
        Ok(PermissionResolution {
            tab_id: request.tab_id,
            allow: decision == PermissionDecision::AllowOnce && !stale,
            stale,
        })
    }

    pub fn cancel(&self, id: &str) -> bool {
        self.inner.lock().pending.remove(id).is_some()
    }

    pub fn cancel_for_tab(&self, tab_id: &str) -> Vec<String> {
        let mut state = self.inner.lock();
        let ids: Vec<String> = state
            .pending
            .iter()
            .filter(|(_, request)| request.tab_id == tab_id)
            .map(|(id, _)| id.clone())
            .collect();
        for id in &ids {
            state.pending.remove(id);
        }
        ids
    }
}

#[cfg(windows)]
struct NativePendingPermission {
    args: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2PermissionRequestedEventArgs,
    deferral: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Deferral,
}

#[cfg(windows)]
thread_local! {
    // WebView2 permission objects are apartment-bound and intentionally never cross threads.
    static NATIVE_PENDING: std::cell::RefCell<HashMap<String, NativePendingPermission>> =
        std::cell::RefCell::new(HashMap::new());
}

#[cfg(windows)]
pub fn store_native_request(
    id: String,
    args: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2PermissionRequestedEventArgs,
    deferral: webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Deferral,
) -> Result<(), String> {
    validate_request_id(&id)?;
    NATIVE_PENDING.with(|pending| {
        let mut pending = pending.borrow_mut();
        if pending.len() >= MAX_PENDING_REQUESTS || pending.contains_key(&id) {
            return Err("native permission request capacity exceeded".into());
        }
        pending.insert(id, NativePendingPermission { args, deferral });
        Ok(())
    })
}

#[cfg(windows)]
pub fn complete_native_request(id: &str, allow: bool) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2PermissionRequestedEventArgs3, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        COREWEBVIEW2_PERMISSION_STATE_DENY,
    };
    use windows::core::Interface;

    validate_request_id(id)?;
    let request = NATIVE_PENDING
        .with(|pending| pending.borrow_mut().remove(id))
        .ok_or_else(|| "native permission request expired".to_owned())?;
    let state = if allow {
        COREWEBVIEW2_PERMISSION_STATE_ALLOW
    } else {
        COREWEBVIEW2_PERMISSION_STATE_DENY
    };
    let result = unsafe {
        if let Ok(args3) = request
            .args
            .cast::<ICoreWebView2PermissionRequestedEventArgs3>()
        {
            let _ = args3.SetSavesInProfile(false);
        }
        request.args.SetState(state)
    };
    let completion = unsafe { request.deferral.Complete() };
    result
        .and(completion)
        .map_err(|error| format!("permission completion failed: {error}"))
}

pub fn canonical_secure_origin(raw: &str) -> Result<String, String> {
    if raw.len() > 4096 || raw.chars().any(char::is_control) {
        return Err("permission origin is invalid".into());
    }
    let parsed = Url::parse(raw).map_err(|_| "permission origin is invalid")?;
    if parsed.scheme() != "https"
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("permissions are available only to secure HTTPS origins".into());
    }
    Ok(parsed.origin().ascii_serialization())
}

fn validate_request_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 100
        || !id
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '-')
    {
        return Err("invalid permission request identifier".into());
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
        return Err("invalid permission tab identifier".into());
    }
    Ok(())
}

#[cfg(windows)]
pub fn from_webview2_kind(
    kind: webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_PERMISSION_KIND,
) -> Option<PermissionKind> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PERMISSION_KIND_CAMERA, COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ,
        COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
        COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES,
        COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
    };
    match kind {
        COREWEBVIEW2_PERMISSION_KIND_CAMERA => Some(PermissionKind::Camera),
        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE => Some(PermissionKind::Microphone),
        COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION => Some(PermissionKind::Location),
        COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS => Some(PermissionKind::Notifications),
        COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ => Some(PermissionKind::Clipboard),
        COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES => Some(PermissionKind::Midi),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn insecure_or_credentialed_origins_are_rejected() {
        assert!(canonical_secure_origin("http://example.com").is_err());
        assert!(canonical_secure_origin("https://user@example.com").is_err());
        assert_eq!(
            canonical_secure_origin("https://EXAMPLE.com/path").unwrap(),
            "https://example.com"
        );
    }

    #[test]
    fn identifiers_are_bounded() {
        assert!(validate_request_id("permission-123").is_ok());
        assert!(validate_request_id("../permission").is_err());
        assert!(validate_tab_id("tab-123").is_ok());
        assert!(validate_tab_id("tab:123").is_err());
    }
}
