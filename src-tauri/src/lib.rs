//! Stage 5 Tauri v2 Desktop Host:
//! - Single-instance enforcement (`tauri-plugin-single-instance`)
//! - Zero-RAM tray background lifecycle (main WebView2 destroyed cleanly on `[X]`, rebuilt on demand)
//! - Dynamic Win32 tray status icons & context menu (`tray-icon`)
//! - HTTP Range streaming (`asset://`) scoped dynamically to `output_dir` / `temp_dir`
//! - Click-through overlay Toast window, FFmpeg/FFprobe sidecar, Win32 `CF_HDROP` clipboard, Discord webhook

pub mod autostart;
pub mod clipboard;
pub mod commands;
pub mod ffmpeg_editor;
#[cfg(target_os = "linux")]
pub mod media_server;
pub mod state;
pub mod tray;
pub mod updater;
pub mod webhook;

pub use core_types::{AppSettings, ClipMetadata, DaemonStateSnapshot, RecorderEvent};
pub use ffmpeg_editor::{
    capture_frame_png, prepare_editor_media, run_advanced_export, run_discord_compress,
    run_fast_trim, PreparedEditorMedia,
};

use core_types::RecorderCommand;
use crossbeam_channel::Receiver;
use recorder_daemon::{load_clip_metadata, save_clip_metadata, RecorderDaemon};
use state::{
    allow_directory_in_asset_scope, load_or_init_settings, open_or_focus_main_window,
    resolve_settings_path, show_toast_overlay, AppState,
};
use std::path::Path;
use std::thread;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tracing::{info, warn};
use tray::TrayController;

struct TeeLogWriter {
    file: Option<std::sync::Arc<parking_lot::Mutex<std::fs::File>>>,
}

impl std::io::Write for TeeLogWriter {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let _ = std::io::stderr().write(buf);
        if let Some(f) = &self.file {
            let _ = f.lock().write_all(buf);
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        let _ = std::io::stderr().flush();
        if let Some(f) = &self.file {
            let _ = f.lock().flush();
        }
        Ok(())
    }
}

/// Action requested by a one-shot CLI flag (used by Wayland compositor keybinds).
#[derive(Debug, Clone, Copy)]
enum CliAction {
    SaveClip,
    ToggleSession,
    AddBookmark,
    ToggleMicMute,
    TogglePrivacy,
}

fn cli_action_from_args<I: IntoIterator<Item = String>>(args: I) -> Option<CliAction> {
    for arg in args {
        match arg.as_str() {
            "--save-clip" | "--save-replay" => return Some(CliAction::SaveClip),
            "--toggle-session" => return Some(CliAction::ToggleSession),
            "--add-bookmark" => return Some(CliAction::AddBookmark),
            "--toggle-mic-mute" | "--toggle-mic" => return Some(CliAction::ToggleMicMute),
            "--toggle-privacy" => return Some(CliAction::TogglePrivacy),
            _ => {}
        }
    }
    None
}

fn cli_action_command(action: CliAction) -> RecorderCommand {
    match action {
        CliAction::SaveClip => RecorderCommand::SaveReplayClip,
        CliAction::ToggleSession => RecorderCommand::ToggleSession,
        CliAction::AddBookmark => RecorderCommand::AddBookmark { label: None },
        CliAction::ToggleMicMute => RecorderCommand::ToggleMicMuted,
        CliAction::TogglePrivacy => RecorderCommand::TogglePrivacyMode,
    }
}

fn dispatch_cli_action(app: &AppHandle, action: CliAction) -> bool {
    let Some(state) = app.try_state::<AppState>() else {
        return false;
    };
    state.send_command(cli_action_command(action)).is_ok()
}

/// Starts the Tauri v2 desktop application with background recording daemon and system tray.
pub fn run() {
    let logs_dir = core_types::lemix_logs_dir();
    let _ = std::fs::create_dir_all(&logs_dir);
    let log_file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(logs_dir.join("lemix.log"))
        .ok()
        .map(|f| std::sync::Arc::new(parking_lot::Mutex::new(f)));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .with_ansi(false)
        .with_writer(move || TeeLogWriter {
            file: log_file.clone(),
        })
        .try_init();

    tracing::info!(
        "Starting Lemix v{} from '{}'",
        env!("CARGO_PKG_VERSION"),
        std::env::current_exe()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| "<unknown>".to_string())
    );

    state::migrate_legacy_cache_root();

    let start_minimized = std::env::args().any(|a| a == "--minimized" || a == "--background");

    let builder = tauri::Builder::default()
        .register_uri_scheme_protocol("lemixmedia", |ctx, request| {
            serve_lemix_media(ctx.app_handle(), &request)
        })
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // A compositor/Wayland keybind can launch `lemix --save-clip`; forward the
            // command to the already running daemon instead of opening a second window.
            if let Some(action) = cli_action_from_args(args.iter().cloned()) {
                if dispatch_cli_action(app, action) {
                    return;
                }
            }
            open_or_focus_main_window(app, None);
        }))
        .invoke_handler(tauri::generate_handler![
            commands::get_platform_info,
            commands::get_daemon_state,
            commands::get_settings,
            commands::save_settings,
            commands::allow_media_directory,
            commands::get_media_server_base_url,
            commands::list_monitors,
            commands::list_windows,
            commands::list_audio_output_devices,
            commands::list_audio_input_devices,
            commands::list_active_audio_apps,
            commands::send_recorder_command,
            commands::set_capture_target,
            commands::save_clip_now,
            commands::toggle_session_now,
            commands::add_bookmark_now,
            commands::toggle_mic_mute_now,
            commands::toggle_privacy_mode_now,
            commands::play_test_sound,
            commands::list_clips,
            commands::toggle_clip_favorite,
            commands::rename_clip,
            commands::delete_clip,
            commands::restore_trash_entry,
            commands::empty_clip_trash_now,
            commands::run_storage_cleanup_now,
            commands::prepare_editor_media,
            commands::ensure_clip_thumbnail,
            commands::capture_frame_png,
            commands::fast_trim_clip,
            commands::fast_trim_clip_copy,
            commands::replace_clip_fast_trim,
            commands::undo_clip_replace,
            commands::ensure_editor_playback_proxy,
            commands::compress_clip_for_discord,
            commands::export_advanced_clip,
            commands::export_advanced_clip_copy,
            commands::estimate_discord_export_size,
            commands::replace_clip_advanced,
            commands::copy_clip_to_clipboard,
            commands::send_to_discord_webhook,
            commands::open_clips_folder,
            commands::reveal_clip_in_explorer,
            commands::get_editor_cache_stats,
            commands::clear_editor_cache_now,
            commands::pick_audio_file,
            commands::get_supported_codecs,
            commands::poll_linux_mic_level,
            commands::check_for_updates,
            commands::download_and_install_update,
        ])
        .on_window_event(|window, event| {
            // Zero-RAM background design: destroy the main WebView2 process completely when closed.
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.destroy();
                    info!("Main WebView2 window destroyed; daemon continues headless in tray");
                    if let Some(st) = window.app_handle().try_state::<AppState>() {
                        let storage = st.current_settings().storage;
                        if storage.editor_cache.mode == core_types::CacheCleanupMode::OnClose {
                            thread::spawn(move || {
                                // Brief pause so WebView2 releases any open .m4a handles before cleanup.
                                thread::sleep(std::time::Duration::from_millis(350));
                                recorder_daemon::cleanup_temp_dir(&storage.temp_dir);
                            });
                        }
                    }
                }
            }
        })
        .setup(move |app| {
            let settings_path = resolve_settings_path();
            let settings = load_or_init_settings(&settings_path);
            commands::cleanup_expired_clip_trash(&settings.storage);
            let output_dir = settings.storage.output_dir.clone();
            let temp_dir = settings.storage.temp_dir.clone();

            #[cfg(target_os = "linux")]
            if let Some(ms) = media_server::MediaServerState::start(vec![
                output_dir.clone(),
                temp_dir.clone(),
                core_types::lemix_cache_root_dir(),
            ]) {
                app.manage(ms);
            }

            allow_directory_in_asset_scope(app.handle(), &output_dir);
            allow_directory_in_asset_scope(app.handle(), &temp_dir);
            allow_directory_in_asset_scope(app.handle(), &core_types::lemix_cache_root_dir());

            if settings.launch_at_startup {
                if let Err(err) = autostart::sync_windows_autostart(true) {
                    warn!("Failed to refresh Windows autostart registry entry: {err}");
                }
            }

            let (daemon, evt_rx) = RecorderDaemon::start(settings.clone())
                .map_err(|e| format!("Failed to start RecorderDaemon: {e}"))?;
            let state = AppState::new(daemon, settings_path);
            if settings.replay_buffer.enabled {
                let _ = state.send_command(RecorderCommand::StartBuffering);
            }
            app.manage(state);

            if let Some(action) = cli_action_from_args(std::env::args()) {
                let _ = dispatch_cli_action(app.handle(), action);
            }

            let tray = match TrayController::setup(app.handle()) {
                Ok(t) => {
                    app.manage(t.clone());
                    Some(t)
                }
                Err(err) => {
                    warn!("System tray unavailable ({err}); opening main window directly");
                    None
                }
            };
            let force_open_window = tray.is_none();

            spawn_event_dispatcher(app.handle().clone(), tray, evt_rx);

            if !start_minimized || force_open_window {
                open_or_focus_main_window(app.handle(), None);
            }
            Ok(())
        });

    let app = match builder.build(tauri::generate_context!()) {
        Ok(a) => a,
        Err(err) => {
            warn!("Tauri build failed: {err}");
            return;
        }
    };

    app.run(|app_handle, event| {
        match event {
            RunEvent::ExitRequested { api, .. } => {
                if let Some(st) = app_handle.try_state::<AppState>() {
                    if !st.is_quitting() {
                        // Keep headless event loop alive when all WebView2 windows are destroyed.
                        api.prevent_exit();
                    }
                }
            }
            RunEvent::Exit => {
                if let Some(st) = app_handle.try_state::<AppState>() {
                    st.shutdown_daemon();
                }
            }
            _ => {}
        }
    });
}

fn spawn_event_dispatcher(
    app: AppHandle,
    tray: Option<TrayController>,
    evt_rx: Receiver<RecorderEvent>,
) {
    thread::Builder::new()
        .name("lemix-tauri-events".to_string())
        .spawn(move || {
            let mut last_tray_sig: Option<(String, bool, bool, bool, bool, String)> = None;

            while let Ok(evt) = evt_rx.recv() {
                if let Some(_win) = app.get_webview_window("main") {
                    let _ = app.emit_to("main", "lemix://event", &evt);
                }

                match &evt {
                    RecorderEvent::StateChanged(snap) => {
                        let lang = app
                            .try_state::<AppState>()
                            .map_or(core_types::AppLanguage::Ru, |s| {
                                s.current_settings().language
                            });
                        let sig = (
                            format!("{:?}/{:?}", snap.tray_state, snap.capture_target),
                            snap.privacy_mode,
                            snap.mic_muted,
                            snap.active_session.is_some(),
                            snap.active_game.is_some(),
                            lang.as_str().to_string(),
                        );
                        if last_tray_sig.as_ref() != Some(&sig) {
                            last_tray_sig = Some(sig);
                            if let Some(t) = &tray {
                                t.refresh_with_language(&app, snap, lang);
                            }
                        }
                    }
                    RecorderEvent::ClipSaved(meta) => {
                        maybe_generate_background_thumbnail(&meta.file_path);
                        let st = app.state::<AppState>();
                        let cfg = st.current_settings();
                        if cfg.notifications.overlay_toast_enabled {
                            let is_en = cfg.language == core_types::AppLanguage::En;
                            show_toast_overlay(
                                &app,
                                if is_en {
                                    format!("Clip Saved ({:.1}s)", meta.duration_sec)
                                } else {
                                    format!("Клип сохранён ({:.1} сек)", meta.duration_sec)
                                },
                                meta.title.clone(),
                                cfg.notifications.overlay_duration_ms,
                            );
                        }
                    }
                    RecorderEvent::SessionStarted(_info) => {
                        let st = app.state::<AppState>();
                        let cfg = st.current_settings();
                        if cfg.notifications.overlay_toast_enabled {
                            let is_en = cfg.language == core_types::AppLanguage::En;
                            show_toast_overlay(
                                &app,
                                if is_en {
                                    "Recording Started".to_string()
                                } else {
                                    "Запись начата".to_string()
                                },
                                if is_en {
                                    format!(
                                        "Press {} to stop recording",
                                        cfg.hotkeys.toggle_session
                                    )
                                } else {
                                    format!(
                                        "Нажмите {} для остановки записи",
                                        cfg.hotkeys.toggle_session
                                    )
                                },
                                cfg.notifications.overlay_duration_ms,
                            );
                        }
                    }
                    RecorderEvent::SessionStopped(meta) => {
                        maybe_generate_background_thumbnail(&meta.file_path);
                        let st = app.state::<AppState>();
                        let cfg = st.current_settings();
                        if cfg.notifications.overlay_toast_enabled {
                            let is_en = cfg.language == core_types::AppLanguage::En;
                            show_toast_overlay(
                                &app,
                                if is_en {
                                    format!("Recording Saved ({:.1}s)", meta.duration_sec)
                                } else {
                                    format!("Запись сохранена ({:.1} сек)", meta.duration_sec)
                                },
                                meta.title.clone(),
                                cfg.notifications.overlay_duration_ms,
                            );
                        }
                    }
                    RecorderEvent::ShowOverlayToast { title, message, .. } => {
                        let st = app.state::<AppState>();
                        let notif = st.current_settings().notifications;
                        if notif.overlay_toast_enabled {
                            show_toast_overlay(
                                &app,
                                title.clone(),
                                message.clone(),
                                notif.overlay_duration_ms,
                            );
                        }
                    }
                    _ => {}
                }
            }
        })
        .ok();
}

fn maybe_generate_background_thumbnail(video_path: &Path) {
    let mp4 = video_path.to_path_buf();
    let _ = thread::Builder::new()
        .name("lemix-thumb".to_string())
        .spawn(move || {
            let thumb_path = core_types::ClipMetadata::thumbnail_path_for(&mp4);
            if ffmpeg_editor::generate_thumbnail_jpg(&mp4, &thumb_path, 0.5).is_ok() {
                let sidecar = core_types::ClipMetadata::sidecar_path_for(&mp4);
                if let Ok(mut meta) = load_clip_metadata(&sidecar) {
                    meta.thumbnail_path = Some(thumb_path);
                    let _ = save_clip_metadata(&meta);
                }
            }
        });
}

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = &input[i + 1..i + 3];
            if let Ok(b) = u8::from_str_radix(hex, 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parse_byte_range(header: &str, total_len: u64) -> Option<(u64, u64)> {
    if total_len == 0 {
        return None;
    }
    let spec = header
        .trim()
        .strip_prefix("bytes=")?
        .split(',')
        .next()?
        .trim();
    let (start_s, end_s) = spec.split_once('-')?;
    const MAX_OPEN_CHUNK: u64 = 4 * 1024 * 1024;
    if start_s.is_empty() {
        let suffix: u64 = end_s.trim().parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total_len.saturating_sub(suffix);
        return Some((start, total_len - 1));
    }
    let start: u64 = start_s.trim().parse().ok()?;
    if start >= total_len {
        return None;
    }
    let end = if end_s.trim().is_empty() {
        (start + MAX_OPEN_CHUNK - 1).min(total_len - 1)
    } else {
        let parsed: u64 = end_s.trim().parse().ok()?;
        if parsed < start {
            return None;
        }
        parsed.min(total_len - 1)
    };
    Some((start, end))
}

fn mime_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp4" | "m4v") => "video/mp4",
        Some("m4a") => "audio/mp4",
        Some("wav") => "audio/wav",
        Some("mp3") => "audio/mpeg",
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        _ => "application/octet-stream",
    }
}

fn media_error_response(
    status: tauri::http::StatusCode,
    msg: &str,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Access-Control-Allow-Origin", "*")
        .header(
            "Cache-Control",
            "no-store, no-cache, must-revalidate, max-age=0",
        )
        .header("Pragma", "no-cache")
        .body(msg.as_bytes().to_vec())
        .unwrap_or_default()
}

fn serve_lemix_media(
    app: &AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    use std::io::{Read, Seek, SeekFrom};
    use tauri::http::StatusCode;

    if request.method() == tauri::http::Method::OPTIONS {
        return tauri::http::Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header("Access-Control-Allow-Origin", "*")
            .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            .header("Access-Control-Allow-Headers", "Range")
            .header(
                "Cache-Control",
                "no-store, no-cache, must-revalidate, max-age=0",
            )
            .body(Vec::new())
            .unwrap_or_default();
    }

    let raw_path = request.uri().path().trim_start_matches('/');
    let decoded = percent_decode_utf8(raw_path);
    let req_path = std::path::PathBuf::from(&decoded);
    let Ok(canon_path) = std::fs::canonicalize(&req_path) else {
        return media_error_response(StatusCode::NOT_FOUND, "File not found");
    };

    let Some(state) = app.try_state::<AppState>() else {
        return media_error_response(StatusCode::FORBIDDEN, "AppState unavailable");
    };
    let settings = state.current_settings();
    let allowed_roots = [
        settings.storage.output_dir,
        settings.storage.temp_dir,
        core_types::lemix_cache_root_dir(),
    ];
    let is_allowed = allowed_roots.iter().any(|root| {
        std::fs::canonicalize(root)
            .map(|canon_root| canon_path.starts_with(&canon_root))
            .unwrap_or(false)
    });
    if !is_allowed {
        warn!(
            "lemixmedia blocked out-of-scope path: {}",
            canon_path.display()
        );
        return media_error_response(StatusCode::FORBIDDEN, "Path outside allowed media scope");
    }

    let Ok(mut file) = std::fs::File::open(&canon_path) else {
        return media_error_response(StatusCode::NOT_FOUND, "Cannot open file");
    };
    let Ok(meta) = file.metadata() else {
        return media_error_response(StatusCode::INTERNAL_SERVER_ERROR, "Cannot read metadata");
    };
    let total_len = meta.len();
    let mime = mime_for_path(&canon_path);

    if let Some(range_hdr) = request.headers().get("range").and_then(|v| v.to_str().ok()) {
        let Some((start, end)) = parse_byte_range(range_hdr, total_len) else {
            return tauri::http::Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header("Content-Range", format!("bytes */{total_len}"))
                .header("Access-Control-Allow-Origin", "*")
                .header(
                    "Cache-Control",
                    "no-store, no-cache, must-revalidate, max-age=0",
                )
                .header("Pragma", "no-cache")
                .body(Vec::new())
                .unwrap_or_default();
        };
        let chunk_len = usize::try_from(end - start + 1).unwrap_or(0);
        let mut buf = vec![0u8; chunk_len];
        if file.seek(SeekFrom::Start(start)).is_err() || file.read_exact(&mut buf).is_err() {
            return media_error_response(StatusCode::INTERNAL_SERVER_ERROR, "Range read failed");
        }
        return tauri::http::Response::builder()
            .status(StatusCode::PARTIAL_CONTENT)
            .header("Content-Type", mime)
            .header("Accept-Ranges", "bytes")
            .header("Content-Range", format!("bytes {start}-{end}/{total_len}"))
            .header("Content-Length", chunk_len.to_string())
            .header("Access-Control-Allow-Origin", "*")
            .header(
                "Cache-Control",
                "no-store, no-cache, must-revalidate, max-age=0",
            )
            .header("Pragma", "no-cache")
            .header("Expires", "0")
            .body(buf)
            .unwrap_or_default();
    }

    let mut buf = Vec::with_capacity(usize::try_from(total_len).unwrap_or(0));
    if file.read_to_end(&mut buf).is_err() {
        return media_error_response(StatusCode::INTERNAL_SERVER_ERROR, "Read failed");
    }
    tauri::http::Response::builder()
        .status(StatusCode::OK)
        .header("Content-Type", mime)
        .header("Accept-Ranges", "bytes")
        .header("Content-Length", buf.len().to_string())
        .header("Access-Control-Allow-Origin", "*")
        .header(
            "Cache-Control",
            "no-store, no-cache, must-revalidate, max-age=0",
        )
        .header("Pragma", "no-cache")
        .header("Expires", "0")
        .body(buf)
        .unwrap_or_default()
}
