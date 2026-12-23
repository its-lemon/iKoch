//! Tauri IPC command handlers exposed to the Stage 6 frontend.

use crate::clipboard::copy_file_to_clipboard_cf_hdrop;
use crate::ffmpeg_editor::{
    capture_frame_png as capture_frame_png_impl, ensure_clip_thumbnail as ensure_clip_thumbnail_impl,
    ensure_editor_playback_proxy as ensure_editor_playback_proxy_impl,
    prepare_editor_media as prepare_editor_media_impl, replace_clip_with_advanced_preserve,
    replace_clip_with_fast_trim_preserve, run_advanced_export, run_advanced_export_copy,
    run_discord_compress, run_fast_trim, run_fast_trim_copy, PreparedEditorMedia,
};
use crate::state::{allow_directory_in_asset_scope, AppState};
use crate::webhook::send_file_to_discord_webhook;
use core_audio::{
    enumerate_capture_devices, enumerate_render_devices,
    list_active_audio_apps as list_active_audio_apps_impl,
};
use core_capture::{enumerate_monitors, enumerate_windows};
use core_types::{
    estimate_limited_export, ActiveAudioAppInfo, AdvancedExportRequest, AppSettings,
    AudioDeviceInfo, CaptureTarget, ClipMetadata, DaemonStateSnapshot, DiscordCompressRequest,
    DiscordPreset, EditorCacheStats, ExportSizeEstimate, FrameScreenshotRequest, GalleryFilter,
    MonitorInfo, RecorderCommand, SoundNotificationKind, TrimRequest, WindowInfo,
};
use recorder_daemon::{
    cleanup_temp_dir, list_clip_metadata, load_clip_metadata, measure_editor_cache,
    save_clip_metadata,
};
use std::fs;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Clone, serde::Serialize)]
pub struct PlatformInfo {
    pub os: String,
    pub display_server: String,
    pub settings_path: String,
    pub output_dir: String,
    pub autostart_description: String,
}

#[tauri::command]
pub fn get_platform_info(state: State<'_, AppState>) -> PlatformInfo {
    let settings = state.current_settings();
    let os = if cfg!(windows) { "windows" } else { "linux" }.to_string();
    let display_server = if cfg!(windows) {
        "windows".to_string()
    } else if std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v.eq_ignore_ascii_case("wayland"))
    {
        "wayland".to_string()
    } else {
        "x11".to_string()
    };
    let autostart_description = if cfg!(windows) {
        "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run".to_string()
    } else {
        "~/.config/autostart/ikoch.desktop".to_string()
    };
    PlatformInfo {
        os,
        display_server,
        settings_path: state.settings_path().to_string_lossy().to_string(),
        output_dir: settings.storage.output_dir.to_string_lossy().to_string(),
        autostart_description,
    }
}

#[tauri::command]
pub fn get_daemon_state(state: State<'_, AppState>) -> DaemonStateSnapshot {
    state.state_snapshot()
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.current_settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut settings: AppSettings,
) -> Result<AppSettings, String> {
    settings.normalize();
    crate::autostart::sync_windows_autostart(settings.launch_at_startup).map_err(|e| {
        tracing::error!("save_settings autostart sync failed: {e}");
        e
    })?;
    state.persist_settings(&settings).map_err(|e| {
        tracing::error!("save_settings persist_settings failed: {e}");
        e
    })?;
    allow_directory_in_asset_scope(&app, &settings.storage.output_dir);
    allow_directory_in_asset_scope(&app, &settings.storage.temp_dir);
    let lang = settings.language;
    tracing::info!(
        "save_settings: bitrate={} kbps, rate_control={:?}, codec={:?}, fps={}, gop_seconds={}",
        settings.video.bitrate_kbps,
        settings.video.rate_control,
        settings.video.codec,
        settings.video.fps,
        settings.video.gop_seconds
    );
    state
        .send_command(RecorderCommand::UpdateSettings(Box::new(settings.clone())))
        .map_err(|e| {
            tracing::error!("save_settings UpdateSettings failed: {e}");
            e
        })?;
    if let Some(tray) = app.try_state::<crate::tray::TrayController>() {
        tray.refresh_with_language(&app, &state.state_snapshot(), lang);
    }
    Ok(settings)
}

#[tauri::command]
pub fn allow_media_directory(app: AppHandle, dir: String) -> Result<(), String> {
    allow_directory_in_asset_scope(&app, Path::new(&dir));
    Ok(())
}

#[tauri::command]
pub fn get_media_server_base_url(app: AppHandle) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        app.try_state::<crate::media_server::MediaServerState>()
            .map(|ms| ms.base_url().to_string())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        None
    }
}

#[tauri::command]
pub fn list_monitors() -> Result<Vec<MonitorInfo>, String> {
    #[allow(unused_mut)]
    let mut monitors = enumerate_monitors().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    reconcile_gsr_monitor_ids(&mut monitors);
    Ok(monitors)
}

/// Queries `gpu-screen-recorder --list-capture-options` with a short timeout.
///
/// Returns `None` on any command error so callers keep the previously enumerated list.
#[cfg(target_os = "linux")]
fn gsr_capture_options() -> Option<Vec<(String, u32, u32)>> {
    use std::process::Stdio;

    let mut cmd = Command::new("gpu-screen-recorder");
    recorder_daemon::gsr_linux::clean_appimage_env(&mut cmd);
    cmd.arg("--list-capture-options")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().ok()?;
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < deadline => {
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }

    let out = child.wait_with_output().ok()?;
    if !out.status.success() {
        return None;
    }
    let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
    if text.trim().is_empty() {
        text = String::from_utf8_lossy(&out.stderr).into_owned();
    }

    let mut options = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        let Some((name, size)) = line.rsplit_once('|') else {
            continue;
        };
        let name = name.trim();
        let lower = name.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "window" | "screen" | "screen-direct" | "portal"
        ) {
            continue;
        }
        let Some((width, height)) = size.trim().split_once('x') else {
            continue;
        };
        let (Ok(width), Ok(height)) = (width.trim().parse::<u32>(), height.trim().parse::<u32>())
        else {
            continue;
        };
        if width > 0 && height > 0 {
            options.push((name.to_string(), width, height));
        }
    }
    Some(options)
}

/// Aligns sysfs connector ids with the names reported by gpu-screen-recorder.
#[cfg(target_os = "linux")]
fn reconcile_gsr_monitor_ids(monitors: &mut [MonitorInfo]) {
    if monitors.is_empty() {
        return;
    }
    let Some(options) = gsr_capture_options() else {
        return;
    };
    for monitor in monitors.iter_mut() {
        if options
            .iter()
            .any(|(name, _, _)| name == &monitor.monitor_id)
        {
            continue;
        }
        let mut by_size = options
            .iter()
            .filter(|(_, width, height)| *width == monitor.width && *height == monitor.height);
        let Some((name, _, _)) = by_size.next() else {
            continue;
        };
        if by_size.next().is_some() {
            continue;
        }
        monitor.monitor_id = name.clone();
        monitor.name = format!("{name} ({}x{})", monitor.width, monitor.height);
    }
}

#[tauri::command]
pub fn list_windows() -> Result<Vec<WindowInfo>, String> {
    enumerate_windows().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_audio_output_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    enumerate_render_devices().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_audio_input_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    enumerate_capture_devices().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_active_audio_apps() -> Result<Vec<ActiveAudioAppInfo>, String> {
    list_active_audio_apps_impl().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn send_recorder_command(
    state: State<'_, AppState>,
    command: RecorderCommand,
) -> Result<(), String> {
    state.send_command(command)
}

#[tauri::command]
pub fn set_capture_target(state: State<'_, AppState>, target: CaptureTarget) -> Result<(), String> {
    let mut cfg = state.current_settings();
    cfg.capture.target = target.clone();
    let _ = state.persist_settings(&cfg);
    state.send_command(RecorderCommand::SetCaptureTarget(target))
}

#[tauri::command]
pub fn save_clip_now(state: State<'_, AppState>) -> Result<(), String> {
    state.send_command(RecorderCommand::SaveReplayClip)
}

#[tauri::command]
pub fn toggle_session_now(state: State<'_, AppState>) -> Result<(), String> {
    state.send_command(RecorderCommand::ToggleSession)
}

#[tauri::command]
pub fn add_bookmark_now(state: State<'_, AppState>, label: Option<String>) -> Result<(), String> {
    state.send_command(RecorderCommand::AddBookmark { label })
}

#[tauri::command]
pub fn toggle_mic_mute_now(state: State<'_, AppState>) -> Result<(), String> {
    state.send_command(RecorderCommand::ToggleMicMuted)
}

#[tauri::command]
pub fn toggle_privacy_mode_now(state: State<'_, AppState>) -> Result<(), String> {
    state.send_command(RecorderCommand::TogglePrivacyMode)
}

#[tauri::command]
pub fn play_test_sound(
    state: State<'_, AppState>,
    kind: SoundNotificationKind,
) -> Result<(), String> {
    state.send_command(RecorderCommand::PlayTestSound { kind })
}

#[tauri::command]
pub async fn list_clips(
    state: State<'_, AppState>,
    filter: Option<GalleryFilter>,
) -> Result<Vec<ClipMetadata>, String> {
    let dir = state.current_settings().storage.output_dir;
    tauri::async_runtime::spawn_blocking(move || {
        let mut items = list_clip_metadata(&dir);
        // External/imported clips can lack duration and resolution. Probing them serially
        // blocked the library for seconds on large folders, so probe up to four at a time.
        let probe_indices: Vec<usize> = items
            .iter()
            .enumerate()
            .filter(|(_, meta)| {
                meta.duration_sec <= 0.0 || meta.width == 0 || meta.height == 0
            })
            .map(|(idx, _)| idx)
            .collect();
        if !probe_indices.is_empty() {
            let cursor = std::sync::atomic::AtomicUsize::new(0);
            let probes = std::sync::Mutex::new(Vec::with_capacity(probe_indices.len()));
            let worker_count = probe_indices.len().min(4);
            std::thread::scope(|scope| {
                for _ in 0..worker_count {
                    scope.spawn(|| loop {
                        let next =
                            cursor.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(&idx) = probe_indices.get(next) else {
                            break;
                        };
                        let path = items[idx].file_path.clone();
                        if let Ok(probed) =
                            crate::ffmpeg_editor::probe_media_streams(&path)
                        {
                            if let Ok(mut guard) = probes.lock() {
                                guard.push((idx, probed));
                            }
                        }
                    });
                }
            });
            if let Ok(results) = probes.into_inner() {
                for (idx, probed) in results {
                    let meta = &mut items[idx];
                    meta.duration_sec = probed.duration_sec;
                    meta.width = probed.width;
                    meta.height = probed.height;
                    meta.video_codec = match probed.video_codec.to_ascii_lowercase().as_str() {
                        "hevc" | "h265" => core_types::VideoCodec::Hevc,
                        "av1" => core_types::VideoCodec::Av1,
                        _ => core_types::VideoCodec::H264,
                    };
                    meta.audio_tracks = probed
                        .audio_streams
                        .into_iter()
                        .map(|s| core_types::AudioTrackMetadata {
                            track_index: u8::try_from(s.ordinal + 1).unwrap_or(u8::MAX),
                            kind: s.track_kind,
                            label: s.label,
                            codec: s.codec_name,
                            sample_rate: s.sample_rate,
                            channels: s.channels,
                            default_volume: 1.0,
                            cached_audio_path: None,
                        })
                        .collect();
                    let _ = save_clip_metadata(meta);
                }
            }
        }
        let Some(f) = filter else {
            return items;
        };
        items
            .into_iter()
            .filter(|m| {
                if let Some(kind) = f.kind {
                    if m.kind != kind {
                        return false;
                    }
                }
                if f.favorites_only && !m.favorite {
                    return false;
                }
                if let Some(g) = &f.game_name {
                    if !m
                        .game_name
                        .to_ascii_lowercase()
                        .contains(&g.to_ascii_lowercase())
                    {
                        return false;
                    }
                }
                if let Some(q) = &f.search_query {
                    let ql = q.trim().to_ascii_lowercase();
                    if !ql.is_empty() {
                        let hay = format!("{} {} {}", m.title, m.game_name, m.tags.join(" "))
                            .to_ascii_lowercase();
                        if !hay.contains(&ql) {
                            return false;
                        }
                    }
                }
                true
            })
            .collect()
    })
    .await
    .map_err(|e| format!("Join error: {e}"))
}

#[tauri::command]
pub fn toggle_clip_favorite(video_path: String) -> Result<ClipMetadata, String> {
    let sidecar = ClipMetadata::sidecar_path_for(Path::new(&video_path));
    let mut meta = load_clip_metadata(&sidecar)?;
    meta.favorite = !meta.favorite;
    save_clip_metadata(&meta)?;
    Ok(meta)
}

#[tauri::command]
pub fn rename_clip(video_path: String, new_title: String) -> Result<ClipMetadata, String> {
    let sidecar = ClipMetadata::sidecar_path_for(Path::new(&video_path));
    let mut meta = load_clip_metadata(&sidecar)?;
    let trimmed = new_title.trim();
    if trimmed.is_empty() {
        return Err("Title cannot be empty".to_string());
    }
    meta.title = trimmed.to_string();
    save_clip_metadata(&meta)?;
    Ok(meta)
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct TrashFileEntry {
    stored_name: String,
    original_path: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct TrashManifest {
    created_at_unix: u64,
    files: Vec<TrashFileEntry>,
}

fn trash_retention_secs(days: u32) -> u64 {
    u64::from(days) * 24 * 60 * 60
}

fn now_unix_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn move_file_with_retry(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create '{}': {e}", parent.display()))?;
    }
    let mut last_err = String::new();
    for attempt in 0..8 {
        match fs::rename(src, dst) {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = err.to_string();
                if err.kind() == std::io::ErrorKind::PermissionDenied && attempt < 7 {
                    std::thread::sleep(std::time::Duration::from_millis(80));
                    continue;
                }
                break;
            }
        }
    }
    // Cross-device moves (e.g. /tmp tmpfs <-> home disk) fail rename with EXDEV; copy + unlink.
    fs::copy(src, dst).map_err(|e| {
        format!(
            "Failed to move '{}' to '{}': {last_err}; copy fallback: {e}",
            src.display(),
            dst.display()
        )
    })?;
    if let Err(e) = fs::remove_file(src) {
        let _ = fs::remove_file(dst);
        return Err(format!("Failed to remove '{}': {e}", src.display()));
    }
    Ok(())
}

fn clip_delete_candidates(mp4: &Path) -> Vec<PathBuf> {
    let sidecar = ClipMetadata::sidecar_path_for(mp4);
    let legacy_sidecar = ClipMetadata::legacy_sidecar_path_for(mp4);
    let mut candidates = Vec::new();
    let mut push_unique = |p: PathBuf| {
        if !candidates.iter().any(|existing| existing == &p) {
            candidates.push(p);
        }
    };
    push_unique(mp4.to_path_buf());
    push_unique(sidecar.clone());
    push_unique(legacy_sidecar.clone());
    push_unique(ClipMetadata::thumbnail_path_for(mp4));
    push_unique(ClipMetadata::legacy_thumbnail_path_for(mp4));
    if let Ok(meta) = load_clip_metadata(&sidecar).or_else(|_| load_clip_metadata(&legacy_sidecar))
    {
        if let Some(t) = meta.thumbnail_path {
            push_unique(t);
        }
        if let Some(w) = meta.waveform_path {
            push_unique(w);
        }
    }
    candidates.retain(|p| p.is_file());
    candidates
}

fn path_stats(path: &Path) -> (usize, u64) {
    let Ok(meta) = fs::metadata(path) else {
        return (0, 0);
    };
    if meta.is_file() {
        return (1, meta.len());
    }
    let mut files = 0usize;
    let mut bytes = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let (n, b) = path_stats(&entry.path());
            files += n;
            bytes = bytes.saturating_add(b);
        }
    }
    (files, bytes)
}

/// Purges trash entries older than `retention_days` (`None` keeps them forever).
/// Returns `(deleted_file_count, freed_bytes)`.
fn cleanup_expired_trash_entries(
    trash_root: &Path,
    retention_days: Option<u32>,
) -> (usize, u64) {
    let Some(days) = retention_days else {
        return (0, 0);
    };
    let max_age_secs = trash_retention_secs(days);
    let Ok(entries) = fs::read_dir(trash_root) else {
        return (0, 0);
    };
    let now = now_unix_secs();
    let mut removed_files = 0usize;
    let mut freed_bytes = 0u64;
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let manifest_path = dir.join("manifest.json");
        let created = fs::read_to_string(&manifest_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<TrashManifest>(&raw).ok())
            .map(|m| m.created_at_unix);
        let Some(created) = created else {
            continue;
        };
        if now.saturating_sub(created) > max_age_secs {
            let (files, bytes) = path_stats(&dir);
            if fs::remove_dir_all(&dir).is_ok() {
                removed_files += files;
                freed_bytes = freed_bytes.saturating_add(bytes);
            }
        }
    }
    (removed_files, freed_bytes)
}

/// Permanently removes every entry inside the app trash folder.
/// Returns `(deleted_file_count, freed_bytes)`.
fn clear_trash_entries(trash_root: &Path) -> (usize, u64) {
    let Ok(entries) = fs::read_dir(trash_root) else {
        return (0, 0);
    };
    let mut removed_files = 0usize;
    let mut freed_bytes = 0u64;
    for entry in entries.flatten() {
        let path = entry.path();
        let (files, bytes) = path_stats(&path);
        let removed = if path.is_dir() {
            fs::remove_dir_all(&path).is_ok()
        } else {
            fs::remove_file(&path).is_ok()
        };
        if removed {
            removed_files += files;
            freed_bytes = freed_bytes.saturating_add(bytes);
        }
    }
    (removed_files, freed_bytes)
}

/// Permanently deletes expired trash entries according to the user's retention setting.
pub(crate) fn cleanup_expired_clip_trash(
    storage: &core_types::StorageSettings,
) -> (usize, u64) {
    cleanup_expired_trash_entries(
        &core_types::ikoch_clip_trash_dir(),
        storage.trash_retention_days,
    )
}

/// Moves a clip (video, sidecars, thumbnail, waveform) into the app trash folder.
/// Returns the trash entry id that can later be passed to `restore_clip_files_from_trash`.
fn move_clip_files_to_trash(
    video_path: &Path,
    trash_root: &Path,
    retention_days: Option<u32>,
) -> Result<String, String> {
    let files = clip_delete_candidates(video_path);
    if files.is_empty() {
        return Err(format!("Clip file not found: '{}'", video_path.display()));
    }
    move_file_list_to_trash(&files, trash_root, retention_days)
}

fn move_file_list_to_trash(
    files: &[PathBuf],
    trash_root: &Path,
    retention_days: Option<u32>,
) -> Result<String, String> {
    if files.is_empty() {
        return Err("No files to move to trash".to_string());
    }
    let trash_id = uuid::Uuid::new_v4().to_string();
    let entry_dir = trash_root.join(&trash_id);
    fs::create_dir_all(&entry_dir)
        .map_err(|e| format!("Failed to create trash folder '{}': {e}", entry_dir.display()))?;

    let mut moved: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(files.len());
    for (idx, src) in files.iter().enumerate() {
        let dst = entry_dir.join(format!("file_{idx}"));
        if let Err(err) = move_file_with_retry(src, &dst) {
            for (orig, stored) in moved.iter().rev() {
                let _ = move_file_with_retry(stored, orig);
            }
            let _ = fs::remove_dir_all(&entry_dir);
            return Err(err);
        }
        moved.push((src.clone(), dst));
    }

    let manifest = TrashManifest {
        created_at_unix: now_unix_secs(),
        files: files
            .iter()
            .enumerate()
            .map(|(idx, original)| TrashFileEntry {
                stored_name: format!("file_{idx}"),
                original_path: original.to_string_lossy().into_owned(),
            })
            .collect(),
    };
    let manifest_json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("Failed to serialize trash manifest: {e}"))?;
    if let Err(err) = fs::write(entry_dir.join("manifest.json"), manifest_json) {
        for (orig, stored) in moved.iter().rev() {
            let _ = move_file_with_retry(stored, orig);
        }
        let _ = fs::remove_dir_all(&entry_dir);
        return Err(format!("Failed to write trash manifest: {err}"));
    }

    let _ = cleanup_expired_trash_entries(trash_root, retention_days);
    Ok(trash_id)
}

fn restore_clip_files_from_trash(trash_root: &Path, trash_id: &str) -> Result<Vec<PathBuf>, String> {
    if trash_id.is_empty()
        || !trash_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid trash entry id".to_string());
    }
    let entry_dir = trash_root.join(trash_id);
    let manifest_path = entry_dir.join("manifest.json");
    let raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Trash entry not found: {e}"))?;
    let manifest: TrashManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid trash manifest: {e}"))?;

    let mut moves: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(manifest.files.len());
    for file in &manifest.files {
        let original = PathBuf::from(&file.original_path);
        if original.exists() {
            return Err(format!(
                "Cannot restore: '{}' already exists",
                original.display()
            ));
        }
        let stored = entry_dir.join(&file.stored_name);
        if !stored.is_file() {
            return Err(format!(
                "Trash entry is missing '{}'",
                stored.display()
            ));
        }
        moves.push((stored, original));
    }

    let mut restored: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(moves.len());
    for (stored, original) in &moves {
        if let Err(err) = move_file_with_retry(stored, original) {
            for (was_stored, was_original) in restored.iter().rev() {
                let _ = move_file_with_retry(was_original, was_stored);
            }
            return Err(err);
        }
        restored.push((stored.clone(), original.clone()));
    }
    let _ = fs::remove_file(&manifest_path);
    let _ = fs::remove_dir_all(&entry_dir);
    Ok(moves.into_iter().map(|(_, original)| original).collect())
}

/// Moves a clip to the app trash folder instead of deleting it permanently.
/// Returns a trash id that can be restored via `restore_trash_entry`.
#[tauri::command]
pub fn delete_clip(state: State<'_, AppState>, video_path: String) -> Result<String, String> {
    let retention = state.current_settings().storage.trash_retention_days;
    let trash_root = core_types::ikoch_clip_trash_dir();
    move_clip_files_to_trash(Path::new(&video_path), &trash_root, retention)
}

/// Restores a clip previously moved to trash by `delete_clip` back to its original paths.
#[tauri::command]
pub fn restore_trash_entry(trash_id: String) -> Result<(), String> {
    let trash_root = core_types::ikoch_clip_trash_dir();
    restore_clip_files_from_trash(&trash_root, &trash_id)?;
    Ok(())
}

/// Result of replacing a clip while keeping the old bundle in trash for Undo.
#[derive(Debug, Clone, serde::Serialize)]
pub struct ReplacedClipResult {
    pub clip: ClipMetadata,
    pub trash_id: String,
}

fn stash_replaced_old_files(files: Vec<PathBuf>, retention_days: Option<u32>) -> String {
    if files.is_empty() {
        return String::new();
    }
    let trash_root = core_types::ikoch_clip_trash_dir();
    match move_file_list_to_trash(&files, &trash_root, retention_days) {
        Ok(id) => id,
        Err(err) => {
            tracing::warn!("Failed to move replaced clip files to trash (undo unavailable): {err}");
            for path in files {
                let _ = fs::remove_file(path);
            }
            String::new()
        }
    }
}

/// Undoes a clip replacement: restores the old clip from trash and removes the replacement.
#[tauri::command]
pub async fn undo_clip_replace(
    state: State<'_, AppState>,
    trash_id: String,
    new_video_path: String,
) -> Result<ClipMetadata, String> {
    let cache_dir = state
        .current_settings()
        .storage
        .temp_dir
        .join("editor_cache");
    tauri::async_runtime::spawn_blocking(move || {
        let trash_root = core_types::ikoch_clip_trash_dir();
        let restored = restore_clip_files_from_trash(&trash_root, &trash_id)?;
        let restored_mp4 = restored
            .iter()
            .find(|p| {
                p.extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| e.eq_ignore_ascii_case("mp4"))
            })
            .cloned()
            .ok_or_else(|| "Restored trash entry has no video file".to_string())?;
        let new_path = PathBuf::from(&new_video_path);
        for path in clip_delete_candidates(&new_path) {
            let _ = fs::remove_file(&path);
        }
        // Best-effort cleanup of replacement editor cache entries.
        if let Ok(entries) = fs::read_dir(&cache_dir) {
            let new_stem = new_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            if !new_stem.is_empty() {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.file_name()
                        .and_then(|n| n.to_str())
                        .is_some_and(|n| n.contains(new_stem))
                    {
                        let _ = fs::remove_file(p);
                    }
                }
            }
        }
        let sidecar = ClipMetadata::sidecar_path_for(&restored_mp4);
        load_clip_metadata(&sidecar)
            .or_else(|_| load_clip_metadata(&ClipMetadata::legacy_sidecar_path_for(&restored_mp4)))
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

/// Permanently empties the app trash folder.
#[tauri::command]
pub fn empty_clip_trash_now() -> (usize, u64) {
    clear_trash_entries(&core_types::ikoch_clip_trash_dir())
}

#[tauri::command]
pub fn run_storage_cleanup_now(state: State<'_, AppState>) -> Result<(usize, u64), String> {
    state.run_storage_cleanup_now()
}

#[tauri::command]
pub async fn prepare_editor_media(
    app: AppHandle,
    state: State<'_, AppState>,
    video_path: String,
    buckets: Option<usize>,
) -> Result<PreparedEditorMedia, String> {
    let cache_dir = state
        .current_settings()
        .storage
        .temp_dir
        .join("editor_cache");
    allow_directory_in_asset_scope(&app, &cache_dir);
    let path = PathBuf::from(video_path);
    let b = buckets.unwrap_or(140);
    tauri::async_runtime::spawn_blocking(move || prepare_editor_media_impl(&path, &cache_dir, b))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn ensure_clip_thumbnail(
    video_path: String,
    timestamp_sec: Option<f64>,
) -> Result<String, String> {
    let path = PathBuf::from(video_path);
    tauri::async_runtime::spawn_blocking(move || {
        ensure_clip_thumbnail_impl(&path, timestamp_sec).map(|p| p.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn capture_frame_png(req: FrameScreenshotRequest) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || capture_frame_png_impl(&req))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn fast_trim_clip(req: TrimRequest) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || run_fast_trim(&req))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

/// Lossless trim saved as `<name>_copy.mp4` next to the original; the source stays untouched.
#[tauri::command]
pub async fn fast_trim_clip_copy(req: TrimRequest) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || run_fast_trim_copy(&req))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn compress_clip_for_discord(
    req: DiscordCompressRequest,
    duration_sec: f64,
) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || run_discord_compress(&req, duration_sec))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn export_advanced_clip(req: AdvancedExportRequest) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || run_advanced_export(&req))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn export_advanced_clip_copy(req: AdvancedExportRequest) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || run_advanced_export_copy(&req))
        .await
        .map_err(|e| format!("Join error: {e}"))?
}

/// Preview of a size-limited (Discord/custom MB) export: estimated file size, bitrate and the
/// resolution that will actually be encoded after automatic downscaling.
#[tauri::command]
pub fn estimate_discord_export_size(
    preset: DiscordPreset,
    duration_sec: f64,
    width: u32,
    height: u32,
    has_audio: bool,
) -> ExportSizeEstimate {
    let audio_kbps = if has_audio { 128 } else { 0 };
    estimate_limited_export(
        preset.target_bytes(),
        duration_sec,
        width,
        height,
        audio_kbps,
    )
}

#[tauri::command]
pub async fn replace_clip_fast_trim(
    state: State<'_, AppState>,
    req: TrimRequest,
) -> Result<ReplacedClipResult, String> {
    let storage = state.current_settings().storage;
    let cache_dir = storage.temp_dir.join("editor_cache");
    tauri::async_runtime::spawn_blocking(move || {
        let (clip, old_files) = replace_clip_with_fast_trim_preserve(&req, &cache_dir)?;
        let trash_id = stash_replaced_old_files(old_files, storage.trash_retention_days);
        Ok(ReplacedClipResult { clip, trash_id })
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn replace_clip_advanced(
    state: State<'_, AppState>,
    req: AdvancedExportRequest,
) -> Result<ReplacedClipResult, String> {
    let storage = state.current_settings().storage;
    let cache_dir = storage.temp_dir.join("editor_cache");
    tauri::async_runtime::spawn_blocking(move || {
        let (clip, old_files) = replace_clip_with_advanced_preserve(&req, &cache_dir)?;
        let trash_id = stash_replaced_old_files(old_files, storage.trash_retention_days);
        Ok(ReplacedClipResult { clip, trash_id })
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

/// Ensures a WebView-compatible playback copy exists for the editor (fixes black video
/// for imported clips whose codec/container is not directly playable in WebView2/WebKitGTK).
#[tauri::command]
pub async fn ensure_editor_playback_proxy(
    app: AppHandle,
    state: State<'_, AppState>,
    video_path: String,
    force_transcode: Option<bool>,
) -> Result<String, String> {
    let cache_dir = state
        .current_settings()
        .storage
        .temp_dir
        .join("editor_cache");
    allow_directory_in_asset_scope(&app, &cache_dir);
    let force = force_transcode.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        ensure_editor_playback_proxy_impl(&PathBuf::from(video_path), &cache_dir, force)
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub fn copy_clip_to_clipboard(path: String) -> Result<(), String> {
    copy_file_to_clipboard_cf_hdrop(Path::new(&path))
}

#[tauri::command]
pub async fn send_to_discord_webhook(
    webhook_url: String,
    file_path: String,
    content: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        send_file_to_discord_webhook(&webhook_url, Path::new(&file_path), content.as_deref())
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub fn open_clips_folder(state: State<'_, AppState>) -> Result<(), String> {
    let dir = state.current_settings().storage.output_dir;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        Command::new("explorer.exe")
            .creation_flags(0x0800_0000)
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }
    #[cfg(target_os = "linux")]
    {
        let mut cmd = Command::new("xdg-open");
        recorder_daemon::gsr_linux::clean_appimage_env(&mut cmd);
        cmd.arg(&dir)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .map_err(|e| format!("Failed to launch xdg-open: {e}"))?;
    }
    Ok(())
}

/// Percent-encodes a filesystem path for the `file://` URI scheme so DBus
/// file-manager helpers accept paths containing spaces or non-ASCII characters.
#[cfg(target_os = "linux")]
fn path_to_file_uri(path: &Path) -> String {
    use std::fmt::Write as _;

    let mut uri = String::from("file://");
    for &byte in path.to_string_lossy().as_bytes() {
        match byte {
            b'/' | b'-' | b'.' | b'_' | b'~' | b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' => {
                uri.push(byte as char);
            }
            _ => {
                let _ = write!(uri, "%{byte:02X}");
            }
        }
    }
    uri
}

#[tauri::command]
pub fn reveal_clip_in_explorer(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("Файл '{}' не найден", target.display()));
    }
    let resolved = fs::canonicalize(&target).unwrap_or(target);
    #[cfg(windows)]
    {
        let mut display = resolved.to_string_lossy().to_string();
        if let Some(stripped) = display.strip_prefix(r"\\?\") {
            display = stripped.to_string();
        }
        let escaped = display.replace('"', "");
        Command::new("explorer.exe")
            .creation_flags(0x0800_0000)
            .raw_arg(format!("/select,\"{escaped}\""))
            .spawn()
            .map_err(|e| format!("Failed to launch Explorer: {e}"))?;
    }
    #[cfg(target_os = "linux")]
    {
        let uri = path_to_file_uri(&resolved);
        let mut gdbus = Command::new("gdbus");
        recorder_daemon::gsr_linux::clean_appimage_env(&mut gdbus);
        let gdbus_ok = gdbus
            .args([
                "call",
                "--session",
                "--dest",
                "org.freedesktop.FileManager1",
                "--object-path",
                "/org/freedesktop/FileManager1",
                "--method",
                "org.freedesktop.FileManager1.ShowItems",
            ])
            .arg(format!("['{uri}']"))
            .arg("")
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success());
        if !gdbus_ok {
            let folder = resolved.parent().unwrap_or(&resolved);
            let mut cmd = Command::new("xdg-open");
            recorder_daemon::gsr_linux::clean_appimage_env(&mut cmd);
            cmd.arg(folder)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|e| format!("Failed to open folder via xdg-open: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_editor_cache_stats(state: State<'_, AppState>) -> EditorCacheStats {
    let temp_dir = state.current_settings().storage.temp_dir;
    measure_editor_cache(&temp_dir)
}

#[tauri::command]
pub fn clear_editor_cache_now(state: State<'_, AppState>) -> (usize, u64) {
    let temp_dir = state.current_settings().storage.temp_dir;
    cleanup_temp_dir(&temp_dir)
}

#[tauri::command]
pub async fn pick_audio_file() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(windows)]
        {
            let script = r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = 'Select Notification Sound'
$dlg.Filter = 'Audio Files (*.wav;*.mp3;*.ogg;*.flac)|*.wav;*.mp3;*.ogg;*.flac|All Files (*.*)|*.*'
$dlg.Multiselect = $false
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output $dlg.FileName
}
"#;
            let out = Command::new("powershell")
                .creation_flags(0x0800_0000)
                .args(["-NoProfile", "-STA", "-Command", script])
                .output()
                .map_err(|e| format!("Failed to open file dialog: {e}"))?;
            if !out.status.success() {
                return Ok(None);
            }
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
        #[cfg(not(windows))]
        {
            let Ok(out) = Command::new("zenity")
                .args([
                    "--file-selection",
                    "--title=Select Notification Sound",
                    "--file-filter=Audio Files | *.wav *.mp3 *.ogg *.flac",
                    "--file-filter=All Files | *",
                ])
                .output()
            else {
                return Ok(None);
            };
            if !out.status.success() {
                return Ok(None);
            }
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn get_supported_codecs() -> Result<Vec<core_types::VideoCodec>, String> {
    tauri::async_runtime::spawn_blocking(core_encode::detect_available_hardware_codecs)
        .await
        .map_err(|e| format!("Join error: {e}"))
}

#[tauri::command]
pub async fn poll_linux_mic_level() -> Result<u8, String> {
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            use std::io::Read;
            use std::process::Stdio;

            let mut cmd = Command::new("parec");
            recorder_daemon::gsr_linux::clean_appimage_env(&mut cmd);
            let Ok(mut child) = cmd
                .args([
                    "--raw",
                    "--format=s16le",
                    "--channels=1",
                    "--rate=16000",
                    "--latency-msec=40",
                ])
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
            else {
                return 0;
            };

            // 120 ms @ 16 kHz mono s16le = 3840 bytes
            let mut buf = [0u8; 3840];
            let mut read_total = 0usize;
            if let Some(mut stdout) = child.stdout.take() {
                while read_total < buf.len() {
                    match stdout.read(&mut buf[read_total..]) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => read_total += n,
                    }
                }
            }
            let _ = child.kill();
            let _ = child.wait();

            let mut peak = 0.0_f32;
            for chunk in buf[..read_total].chunks_exact(2) {
                let sample = i16::from_le_bytes([chunk[0], chunk[1]]);
                let norm = (f32::from(sample) / 32768.0).abs();
                if norm > peak {
                    peak = norm;
                }
            }
            let pct = (peak * 180.0).clamp(0.0, 100.0).round();
            pct as u8
        })
        .await
        .map_err(|e| format!("Join error: {e}"))
    }
    #[cfg(not(target_os = "linux"))]
    {
        Ok(0)
    }
}

#[tauri::command]
pub async fn check_for_updates() -> Result<crate::updater::UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        crate::updater::check_for_updates(env!("CARGO_PKG_VERSION"))
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    download_url: String,
    installer_name: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::updater::download_and_install_update(&app, &download_url, installer_name.as_deref())
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trash_move_and_restore_roundtrip() -> Result<(), String> {
        let base = std::env::temp_dir().join(format!(
            "ikoch_trash_test_{}",
            uuid::Uuid::new_v4()
        ));
        let clips = base.join("clips");
        let trash = base.join("trash");
        fs::create_dir_all(&clips).map_err(|e| e.to_string())?;
        let mp4 = clips.join("Clip.mp4");
        let sidecar = ClipMetadata::sidecar_path_for(&mp4);
        let thumb = ClipMetadata::thumbnail_path_for(&mp4);
        for path in [&sidecar, &thumb] {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
        }
        fs::write(&mp4, b"video").map_err(|e| e.to_string())?;
        fs::write(&sidecar, b"{}").map_err(|e| e.to_string())?;
        fs::write(&thumb, b"jpg").map_err(|e| e.to_string())?;

        let id = move_clip_files_to_trash(&mp4, &trash, Some(7))?;
        assert!(!mp4.exists());
        assert!(!sidecar.exists());
        assert!(!thumb.exists());
        assert!(trash.join(&id).join("manifest.json").is_file());

        let restored = restore_clip_files_from_trash(&trash, &id)?;
        assert!(restored.contains(&mp4));
        assert_eq!(fs::read(&mp4).map_err(|e| e.to_string())?, b"video");
        assert_eq!(fs::read(&sidecar).map_err(|e| e.to_string())?, b"{}");
        assert_eq!(fs::read(&thumb).map_err(|e| e.to_string())?, b"jpg");
        assert!(!trash.join(&id).exists());

        // Path traversal / invalid ids are rejected.
        assert!(restore_clip_files_from_trash(&trash, "../evil").is_err());

        // Restoring into an occupied path fails without dropping the trash entry.
        let id2 = move_clip_files_to_trash(&mp4, &trash, Some(7))?;
        fs::write(&mp4, b"new").map_err(|e| e.to_string())?;
        assert!(restore_clip_files_from_trash(&trash, &id2).is_err());
        assert!(trash.join(&id2).join("manifest.json").is_file());

        // Retention `None` keeps old entries; `Some(days)` purges expired ones.
        let manifest_path = trash.join(&id2).join("manifest.json");
        let mut manifest: TrashManifest = serde_json::from_str(
            &fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        manifest.created_at_unix = 0;
        fs::write(
            &manifest_path,
            serde_json::to_string(&manifest).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        assert_eq!(cleanup_expired_trash_entries(&trash, None), (0, 0));
        assert!(trash.join(&id2).exists());
        assert!(cleanup_expired_trash_entries(&trash, Some(7)).0 > 0);
        assert!(!trash.join(&id2).exists());

        // Emptying removes remaining entries and reports freed bytes.
        let (files, bytes) = clear_trash_entries(&trash);
        assert_eq!((files, bytes), (0, 0));

        let _ = fs::remove_dir_all(&base);
        Ok(())
    }
}
