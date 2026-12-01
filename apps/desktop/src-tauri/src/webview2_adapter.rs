use crate::{
    blocking::{BlockingEngine, MatchDecision, MatchOutcome},
    downloads::DownloadBroker,
    permissions::PermissionBroker,
};
use std::sync::{
    atomic::{AtomicI64, AtomicU32, Ordering},
    Arc,
};
use tauri::{webview::WebviewBuilder, AppHandle, Emitter, Webview, Wry};
use url::Url;

/// Centralizes policy applied to every untrusted page webview. The shell never uses
/// this builder, so remote content receives no shell initialization scripts or ACL scope.
#[derive(Clone, Debug)]
pub struct WindowsWebView2Adapter {
    blocker: BlockingEngine,
}

#[derive(Clone)]
pub struct NativeHandlerContext {
    pub app: AppHandle,
    pub tab_id: String,
    pub blocked_count: Arc<AtomicU32>,
    pub permissions: PermissionBroker,
    pub downloads: DownloadBroker,
    pub private: bool,
}

impl WindowsWebView2Adapter {
    pub fn new(blocker: BlockingEngine) -> Self {
        Self { blocker }
    }

    pub fn harden(&self, builder: WebviewBuilder<Wry>, private: bool) -> WebviewBuilder<Wry> {
        builder
            .incognito(private)
            .devtools(cfg!(debug_assertions))
            .browser_extensions_enabled(false)
            .zoom_hotkeys_enabled(true)
    }

    /// Top-level navigation is a scheme/origin decision. Tracker policy is applied to
    /// subresources by the native WebView2 request callback, not by blocking address-bar
    /// navigation to a listed hostname.
    pub fn navigation_policy(&self, url: &Url) -> MatchOutcome {
        let normalized_host = if matches!(url.scheme(), "http" | "https") {
            url.host_str()
                .map(|host| host.trim_end_matches('.').to_ascii_lowercase())
        } else {
            None
        };
        match normalized_host {
            Some(host) if !host.is_empty() => MatchOutcome {
                decision: MatchDecision::Allow,
                normalized_host: Some(host),
                matched_domain: None,
            },
            _ => MatchOutcome {
                decision: MatchDecision::Invalid,
                normalized_host: None,
                matched_domain: None,
            },
        }
    }

    /// Installs Windows-only callbacks after Tauri has created the child WebView2.
    /// Registration is dispatched onto the WebView UI thread by `with_webview`.
    pub fn install_native_handlers(
        &self,
        webview: &Webview,
        context: NativeHandlerContext,
    ) -> Result<(), String> {
        let NativeHandlerContext {
            app,
            tab_id,
            blocked_count,
            permissions,
            downloads,
            private,
        } = context;
        #[cfg(windows)]
        {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                ICoreWebView2_4, COREWEBVIEW2_WEB_RESOURCE_CONTEXT,
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT,
            };
            use webview2_com::{
                take_pwstr, DownloadStartingEventHandler, FocusChangedEventHandler,
                PermissionRequestedEventHandler, ProcessFailedEventHandler,
                WebResourceRequestedEventHandler,
            };
            use windows::core::{Interface, HSTRING, PWSTR};

            let blocker = self.blocker.clone();
            webview
                .with_webview(move |platform| {
                    let registration = (|| -> windows::core::Result<()> {
                        let core = unsafe { platform.controller().CoreWebView2()? };
                        let environment = platform.environment();
                        let request_app = app.clone();
                        let request_tab_id = tab_id.clone();
                        let request_count = blocked_count.clone();
                        let request_handler = WebResourceRequestedEventHandler::create(Box::new(
                            move |_sender, args| {
                                let Some(args) = args else {
                                    return Ok(());
                                };
                                let mut context = COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
                                unsafe { args.ResourceContext(&mut context)? };
                                if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                                    return Ok(());
                                }

                                let request = unsafe { args.Request()? };
                                let mut raw_uri = PWSTR::null();
                                unsafe { request.Uri(&mut raw_uri)? };
                                let uri = take_pwstr(raw_uri);
                                let outcome = blocker.classify(&uri);
                                if outcome.decision != MatchDecision::Block {
                                    return Ok(());
                                }

                                let reason = HSTRING::from("No Content");
                                let headers = HSTRING::from(
                                    "Cache-Control: no-store\r\nContent-Length: 0\r\n",
                                );
                                let response = unsafe {
                                    environment
                                        .CreateWebResourceResponse(None, 204, &reason, &headers)?
                                };
                                unsafe { args.SetResponse(&response)? };
                                let count = request_count.fetch_add(1, Ordering::Relaxed) + 1;
                                let _ = request_app.emit_to(
                                    "main",
                                    "browser-event",
                                    serde_json::json!({
                                        "type": "blocked",
                                        "tabId": request_tab_id,
                                        "count": count,
                                    }),
                                );
                                Ok(())
                            },
                        ));
                        let mut request_token = 0;
                        unsafe {
                            core.AddWebResourceRequestedFilter(
                                &HSTRING::from("*"),
                                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                            )?;
                            core.add_WebResourceRequested(&request_handler, &mut request_token)?;
                        }

                        // The shell cannot see clicks inside a native page, so report focus
                        // to let split view follow the page being used.
                        let focus_app = app.clone();
                        let focus_tab_id = tab_id.clone();
                        let focus_handler =
                            FocusChangedEventHandler::create(Box::new(move |_sender, _args| {
                                let _ = focus_app.emit_to(
                                    "main",
                                    "browser-event",
                                    serde_json::json!({
                                        "type": "tab-focused",
                                        "tabId": focus_tab_id,
                                    }),
                                );
                                Ok(())
                            }));
                        let mut focus_token = 0;
                        unsafe {
                            platform
                                .controller()
                                .add_GotFocus(&focus_handler, &mut focus_token)?
                        };

                        let failure_app = app.clone();
                        let failure_tab_id = tab_id.clone();
                        let failure_handler =
                            ProcessFailedEventHandler::create(Box::new(move |_sender, args| {
                                let Some(args) = args else {
                                    return Ok(());
                                };
                                let mut kind = Default::default();
                                unsafe { args.ProcessFailedKind(&mut kind)? };
                                let _ = failure_app.emit_to(
                                    "main",
                                    "browser-event",
                                    serde_json::json!({
                                        "type": "renderer-failed",
                                        "tabId": failure_tab_id,
                                        "reason": format!("WebView2 process failure ({})", kind.0),
                                    }),
                                );
                                Ok(())
                            }));
                        let mut failure_token = 0;
                        unsafe { core.add_ProcessFailed(&failure_handler, &mut failure_token)? };

                        let permission_app = app.clone();
                        let permission_tab_id = tab_id.clone();
                        let permission_broker = permissions.clone();
                        let permission_handler = PermissionRequestedEventHandler::create(Box::new(
                            move |_sender, args| {
                                use webview2_com::Microsoft::Web::WebView2::Win32::{
                                    COREWEBVIEW2_PERMISSION_KIND,
                                    COREWEBVIEW2_PERMISSION_STATE_DENY,
                                };
                                use windows::core::BOOL;

                                let Some(args) = args else {
                                    return Ok(());
                                };
                                let mut native_kind = COREWEBVIEW2_PERMISSION_KIND::default();
                                let mut user_initiated = BOOL::default();
                                unsafe {
                                    args.PermissionKind(&mut native_kind)?;
                                    args.IsUserInitiated(&mut user_initiated)?;
                                }
                                let Some(kind) =
                                    crate::permissions::from_webview2_kind(native_kind)
                                else {
                                    unsafe { args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)? };
                                    return Ok(());
                                };
                                if !user_initiated.as_bool() {
                                    unsafe { args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)? };
                                    return Ok(());
                                }

                                let mut raw_uri = PWSTR::null();
                                unsafe { args.Uri(&mut raw_uri)? };
                                let origin = take_pwstr(raw_uri);
                                let deferral = unsafe { args.GetDeferral()? };
                                let request_id =
                                    format!("permission-{}", uuid::Uuid::new_v4().simple());
                                match permission_broker.register(
                                    request_id.clone(),
                                    permission_tab_id.clone(),
                                    &origin,
                                    kind,
                                ) {
                                    Ok(prompt) => {
                                        if crate::permissions::store_native_request(
                                            request_id.clone(),
                                            args.clone(),
                                            deferral.clone(),
                                        )
                                        .is_err()
                                        {
                                            permission_broker.cancel(&request_id);
                                            unsafe {
                                                args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
                                                deferral.Complete()?;
                                            }
                                        } else if permission_app
                                            .emit_to(
                                                "main",
                                                "browser-event",
                                                serde_json::json!({
                                                    "type": "permission-requested",
                                                    "request": prompt,
                                                }),
                                            )
                                            .is_err()
                                        {
                                            permission_broker.cancel(&request_id);
                                            let _ = crate::permissions::complete_native_request(
                                                &request_id,
                                                false,
                                            );
                                        }
                                    }
                                    Err(_) => unsafe {
                                        args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
                                        deferral.Complete()?;
                                    },
                                }
                                Ok(())
                            },
                        ));
                        let mut permission_token = 0;
                        unsafe {
                            core.add_PermissionRequested(
                                &permission_handler,
                                &mut permission_token,
                            )?
                        };

                        let download_app = app.clone();
                        let download_tab_id = tab_id.clone();
                        let download_broker = downloads.clone();
                        let download_handler =
                            DownloadStartingEventHandler::create(Box::new(move |_sender, args| {
                                let Some(args) = args else {
                                    return Ok(());
                                };
                                let operation = unsafe { args.DownloadOperation()? };
                                let mut raw_uri = PWSTR::null();
                                let mut raw_path = PWSTR::null();
                                unsafe {
                                    operation.Uri(&mut raw_uri)?;
                                    args.ResultFilePath(&mut raw_path)?;
                                }
                                let uri = take_pwstr(raw_uri);
                                let path = std::path::PathBuf::from(take_pwstr(raw_path));
                                let deferral = unsafe { args.GetDeferral()? };
                                unsafe { args.SetHandled(true)? };
                                match download_broker.register(
                                    download_tab_id.clone(),
                                    &uri,
                                    path.as_path(),
                                    private,
                                ) {
                                    Ok(record) => {
                                        let request_id = record.id.clone();
                                        if crate::downloads::store_native_download(
                                            request_id.clone(),
                                            args.clone(),
                                            deferral.clone(),
                                        )
                                        .is_err()
                                        {
                                            download_broker.cancel(&request_id);
                                            unsafe {
                                                args.SetCancel(true)?;
                                                deferral.Complete()?;
                                            }
                                        } else {
                                            let _ = attach_download_observers(
                                                &operation,
                                                download_app.clone(),
                                                request_id.clone(),
                                            );
                                            if download_app
                                                .emit_to(
                                                    "main",
                                                    "browser-event",
                                                    serde_json::json!({
                                                        "type": "download-created",
                                                        "download": record,
                                                    }),
                                                )
                                                .is_err()
                                            {
                                                download_broker.cancel(&request_id);
                                                let _ = crate::downloads::complete_native_download(
                                                    &request_id,
                                                    false,
                                                    std::path::Path::new(""),
                                                );
                                            }
                                        }
                                    }
                                    Err(_) => unsafe {
                                        args.SetCancel(true)?;
                                        deferral.Complete()?;
                                    },
                                }
                                Ok(())
                            }));
                        let core4 = core.cast::<ICoreWebView2_4>()?;
                        let mut download_token = 0;
                        unsafe {
                            core4.add_DownloadStarting(&download_handler, &mut download_token)?
                        };
                        Ok(())
                    })();

                    if let Err(error) = registration {
                        let _ = app.emit_to(
                            "main",
                            "browser-event",
                            serde_json::json!({
                                "type": "navigation-failed",
                                "tabId": tab_id,
                                "url": "dino://offline",
                                "reason": format!("native WebView2 handler setup failed: {error}"),
                            }),
                        );
                    }
                })
                .map_err(|error| format!("native WebView2 handler dispatch failed: {error}"))?;
        }

        #[cfg(not(windows))]
        {
            let _ = (
                webview,
                app,
                tab_id,
                blocked_count,
                permissions,
                downloads,
                private,
            );
        }
        Ok(())
    }

    pub fn suspend(&self, webview: &Webview) -> Result<(), String> {
        #[cfg(windows)]
        webview
            .with_webview(move |platform| {
                use webview2_com::{
                    Microsoft::Web::WebView2::Win32::ICoreWebView2_3, TrySuspendCompletedHandler,
                };
                use windows::core::Interface;

                let result = unsafe {
                    platform
                        .controller()
                        .CoreWebView2()
                        .and_then(|core| core.cast::<ICoreWebView2_3>())
                        .and_then(|core| {
                            core.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(
                                |operation, _suspended| operation,
                            )))
                        })
                };
                let _ = result;
            })
            .map_err(|error| format!("WebView2 suspend dispatch failed: {error}"))?;

        #[cfg(not(windows))]
        let _ = webview;
        Ok(())
    }

    pub fn resume(&self, webview: &Webview) -> Result<(), String> {
        #[cfg(windows)]
        webview
            .with_webview(move |platform| {
                use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
                use windows::core::Interface;

                let result = unsafe {
                    platform
                        .controller()
                        .CoreWebView2()
                        .and_then(|core| core.cast::<ICoreWebView2_3>())
                        .and_then(|core| core.Resume())
                };
                let _ = result;
            })
            .map_err(|error| format!("WebView2 resume dispatch failed: {error}"))?;

        #[cfg(not(windows))]
        let _ = webview;
        Ok(())
    }

    pub fn navigation_action(&self, webview: &Webview, action: &str) -> Result<(), String> {
        let action = action.to_owned();
        #[cfg(windows)]
        webview
            .with_webview(move |platform| {
                let result = unsafe {
                    platform
                        .controller()
                        .CoreWebView2()
                        .and_then(|core| match action.as_str() {
                            "back" => core.GoBack(),
                            "forward" => core.GoForward(),
                            "reload" => core.Reload(),
                            "stop" => core.Stop(),
                            _ => Ok(()),
                        })
                };
                let _ = result;
            })
            .map_err(|error| format!("WebView2 navigation dispatch failed: {error}"))?;

        #[cfg(not(windows))]
        {
            let _ = (webview, action);
            return Err("native navigation is available only on Windows".into());
        }
        Ok(())
    }
}

#[cfg(windows)]
fn attach_download_observers(
    operation: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2DownloadOperation,
    app: AppHandle,
    download_id: String,
) -> windows::core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_DOWNLOAD_STATE, COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED,
        COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED,
    };
    use webview2_com::{BytesReceivedChangedEventHandler, StateChangedEventHandler};

    const NO_TOKEN: i64 = i64::MIN;
    let bytes_token = Arc::new(AtomicI64::new(NO_TOKEN));
    let state_token = Arc::new(AtomicI64::new(NO_TOKEN));

    let progress_app = app.clone();
    let progress_id = download_id.clone();
    let progress_handler =
        BytesReceivedChangedEventHandler::create(Box::new(move |sender, _args| {
            let Some(operation) = sender else {
                return Ok(());
            };
            let mut received = 0_i64;
            let mut total = -1_i64;
            unsafe {
                operation.BytesReceived(&mut received)?;
                operation.TotalBytesToReceive(&mut total)?;
            }
            let total = (total >= 0).then_some(total as u64);
            let _ = progress_app.emit_to(
                "main",
                "browser-event",
                serde_json::json!({
                    "type": "download-progress",
                    "downloadId": progress_id,
                    "receivedBytes": received.max(0) as u64,
                    "totalBytes": total,
                }),
            );
            Ok(())
        }));
    let mut progress_registration = NO_TOKEN;
    unsafe { operation.add_BytesReceivedChanged(&progress_handler, &mut progress_registration)? };
    bytes_token.store(progress_registration, Ordering::Relaxed);

    let state_app = app;
    let state_id = download_id;
    let state_bytes_token = bytes_token.clone();
    let state_state_token = state_token.clone();
    let state_handler = StateChangedEventHandler::create(Box::new(move |sender, _args| {
        let Some(operation) = sender else {
            return Ok(());
        };
        let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
        unsafe { operation.State(&mut state)? };
        let (status, terminal) = if state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
            ("complete", true)
        } else if state == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
            ("failed", true)
        } else {
            ("downloading", false)
        };
        let _ = state_app.emit_to(
            "main",
            "browser-event",
            serde_json::json!({
                "type": "download-updated",
                "downloadId": state_id,
                "status": status,
                "error": (status == "failed").then_some("WebView2 interrupted the download"),
            }),
        );
        if terminal {
            let progress_token = state_bytes_token.swap(NO_TOKEN, Ordering::Relaxed);
            let current_state_token = state_state_token.swap(NO_TOKEN, Ordering::Relaxed);
            unsafe {
                if progress_token != NO_TOKEN {
                    let _ = operation.remove_BytesReceivedChanged(progress_token);
                }
                if current_state_token != NO_TOKEN {
                    let _ = operation.remove_StateChanged(current_state_token);
                }
            }
        }
        Ok(())
    }));
    let mut state_registration = NO_TOKEN;
    unsafe { operation.add_StateChanged(&state_handler, &mut state_registration)? };
    state_token.store(state_registration, Ordering::Relaxed);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adapter_rejects_privileged_and_local_schemes() {
        let adapter = WindowsWebView2Adapter::new(BlockingEngine::default());
        assert!(adapter
            .navigation_policy(&Url::parse("file:///windows/system.ini").unwrap())
            .is_blocked());
        assert!(adapter
            .navigation_policy(&Url::parse("javascript:alert(1)").unwrap())
            .is_blocked());
        assert!(!adapter
            .navigation_policy(&Url::parse("https://example.com").unwrap())
            .is_blocked());
    }
}
