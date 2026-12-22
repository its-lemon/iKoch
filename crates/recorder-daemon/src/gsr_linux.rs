//! Vice-style priority Linux capture backend using `gpu-screen-recorder` when present in `PATH`.
//!
//! When `gpu-screen-recorder` is installed, it provides low-overhead Wayland/X11 replay buffering
//! (`SIGUSR1` to save replay) and session recording (`SIGINT` to finalize), while `iKoch` manages
//! `Clips/` / `Sessions/` output paths, `.json` sidecar metadata, hotkeys, and storage quotas.

use core_types::{
    AudioTrackMetadata, CaptureTarget, RateControlMode, ResolutionPreset, TrackKind, VideoCodec,
};
use parking_lot::Mutex;
use std::collections::HashSet;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStderr, Command, Stdio};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::{Duration, Instant};
use tracing::{error, info, warn};

use crate::AppSettings;

/// Strips AppImage runtime library overrides so system tools (`gpu-screen-recorder`, `ffmpeg`,
/// `pactl`, `wpctl`) do not load incompatible bundled `.AppImage` shared libraries.
pub fn clean_appimage_env(cmd: &mut Command) {
    let appdir = std::env::var("APPDIR").ok().filter(|s| !s.is_empty());
    if let Ok(orig_ld) = std::env::var("APPIMAGE_ORIGINAL_LD_LIBRARY_PATH") {
        if orig_ld.trim().is_empty() {
            cmd.env_remove("LD_LIBRARY_PATH");
        } else {
            cmd.env("LD_LIBRARY_PATH", orig_ld);
        }
    } else if let (Some(ref dir), Ok(cur_ld)) = (&appdir, std::env::var("LD_LIBRARY_PATH")) {
        let filtered: Vec<&str> = cur_ld
            .split(':')
            .filter(|seg| !seg.is_empty() && !seg.starts_with(dir.as_str()))
            .collect();
        if filtered.is_empty() {
            cmd.env_remove("LD_LIBRARY_PATH");
        } else {
            cmd.env("LD_LIBRARY_PATH", filtered.join(":"));
        }
    }
    if let Some(ref dir) = appdir {
        for var in [
            "QT_PLUGIN_PATH",
            "GDK_PIXBUF_MODULE_FILE",
            "GIO_EXTRA_MODULES",
            "GTK_PATH",
        ] {
            if std::env::var(var).is_ok_and(|v| v.contains(dir.as_str())) {
                cmd.env_remove(var);
            }
        }
    }
}

/// Checks whether `gpu-screen-recorder` exists as an executable in `PATH`.
#[must_use]
pub fn is_gpu_screen_recorder_available() -> bool {
    let Some(path_var) = std::env::var_os("PATH") else {
        return false;
    };
    std::env::split_paths(&path_var).any(|dir| dir.join("gpu-screen-recorder").is_file())
}

fn send_signal(pid: u32, sig: &str) -> Result<(), String> {
    let mut cmd = Command::new("kill");
    clean_appimage_env(&mut cmd);
    let status = cmd
        .args([sig, &pid.to_string()])
        .status()
        .map_err(|e| format!("Failed to invoke kill {sig} {pid}: {e}"))?;
    if !status.success() {
        return Err(format!("kill {sig} {pid} exited with {status}"));
    }
    Ok(())
}

fn has_audio_endpoint(is_input: bool) -> bool {
    let pactl_cmd = if is_input {
        "get-default-source"
    } else {
        "get-default-sink"
    };
    let mut cmd = Command::new("pactl");
    clean_appimage_env(&mut cmd);
    if let Ok(out) = cmd.arg(pactl_cmd).output() {
        if out.status.success() {
            let name = String::from_utf8_lossy(&out.stdout)
                .trim()
                .to_ascii_lowercase();
            return !name.is_empty()
                && !name.contains("auto_null")
                && name != "@default_sink@"
                && name != "@default_source@";
        }
    }

    let wpctl_target = if is_input {
        "@DEFAULT_AUDIO_SOURCE@"
    } else {
        "@DEFAULT_AUDIO_SINK@"
    };
    let mut wp = Command::new("wpctl");
    clean_appimage_env(&mut wp);
    if let Ok(out) = wp.args(["inspect", wpctl_target]).output() {
        return out.status.success();
    }

    // If neither pactl nor wpctl is present, allow default_output safely (skip mic if uncertain).
    !is_input
}

fn spawn_stderr_reader(stderr: ChildStderr, label: &'static str, tail: Arc<Mutex<Vec<String>>>) {
    let _ = thread::Builder::new()
        .name(format!("ikoch-gsr-stderr-{label}"))
        .spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim().to_string();
                if trimmed.is_empty() {
                    continue;
                }
                let lower = trimmed.to_ascii_lowercase();
                if lower.contains("error") || lower.contains("failed") || lower.contains("fatal") {
                    error!("[gsr {label}] {trimmed}");
                } else {
                    warn!("[gsr {label}] {trimmed}");
                }
                let mut guard = tail.lock();
                if guard.len() >= 10 {
                    guard.remove(0);
                }
                guard.push(trimmed);
            }
        });
}

fn move_file_cross_fs(src: &Path, dst: &Path) -> Result<u64, String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("create_dir_all {}: {e}", parent.display()))?;
    }
    if fs::rename(src, dst).is_ok() {
        return fs::metadata(dst)
            .map(|m| m.len())
            .map_err(|e| format!("stat {}: {e}", dst.display()));
    }
    let bytes = fs::copy(src, dst)
        .map_err(|e| format!("copy {} -> {}: {e}", src.display(), dst.display()))?;
    let _ = fs::remove_file(src);
    Ok(bytes)
}

/// Probes actual `(duration_sec, width, height)` of a saved MP4 via `ffprobe`.
#[must_use]
pub fn probe_mp4_metadata(path: &Path) -> Option<(f64, u32, u32)> {
    let mut cmd = Command::new("ffprobe");
    clean_appimage_env(&mut cmd);
    let out = cmd
        .stdin(Stdio::null())
        .args([
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "format=duration:stream=width,height",
            "-of",
            "json",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let json: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    let duration_sec = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| {
            d.as_f64()
                .or_else(|| d.as_str().and_then(|s| s.parse::<f64>().ok()))
        })
        .filter(|d| d.is_finite() && *d > 0.0)
        .unwrap_or(0.0);
    let stream0 = json
        .get("streams")
        .and_then(|s| s.as_array())
        .and_then(|a| a.first());
    let width = stream0
        .and_then(|s| s.get("width"))
        .and_then(serde_json::Value::as_u64)
        .and_then(|v| u32::try_from(v).ok())
        .unwrap_or(0);
    let height = stream0
        .and_then(|s| s.get("height"))
        .and_then(serde_json::Value::as_u64)
        .and_then(|v| u32::try_from(v).ok())
        .unwrap_or(0);
    if duration_sec > 0.0 || (width > 0 && height > 0) {
        Some((duration_sec, width, height))
    } else {
        None
    }
}

/// Counts actual audio streams present in a saved MP4 via `ffprobe`.
#[must_use]
pub fn probe_mp4_audio_stream_count(path: &Path) -> Option<usize> {
    let mut cmd = Command::new("ffprobe");
    clean_appimage_env(&mut cmd);
    let out = cmd
        .stdin(Stdio::null())
        .args([
            "-v",
            "error",
            "-select_streams",
            "a",
            "-show_entries",
            "stream=index",
            "-of",
            "json",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let json: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    json.get("streams")
        .and_then(serde_json::Value::as_array)
        .map(Vec::len)
}

fn is_wayland_session() -> bool {
    std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE").is_ok_and(|v| v.eq_ignore_ascii_case("wayland"))
}

fn find_gsr_kms_server() -> Option<PathBuf> {
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join("gsr-kms-server");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    let fallback = PathBuf::from("/usr/bin/gsr-kms-server");
    fallback.is_file().then_some(fallback)
}

/// Returns whether direct KMS monitor capture may be attempted.
///
/// `gsr-kms-server` needs `cap_sys_admin`; without it `gpu-screen-recorder` can block on a polkit
/// prompt, so the portal is preferred. If the helper or `getcap` is missing, the attempt is
/// allowed and the existing replay-exit fallback takes over.
fn kms_direct_capture_allowed() -> bool {
    static ALLOWED: OnceLock<bool> = OnceLock::new();
    *ALLOWED.get_or_init(|| {
        let Some(server) = find_gsr_kms_server() else {
            return true;
        };
        let mut cmd = Command::new("getcap");
        clean_appimage_env(&mut cmd);
        match cmd.arg(&server).output() {
            Ok(out) => {
                let caps = format!(
                    "{}{}",
                    String::from_utf8_lossy(&out.stdout),
                    String::from_utf8_lossy(&out.stderr)
                );
                caps.to_ascii_lowercase().contains("cap_sys_admin")
            }
            // getcap is not installed: keep the previous behaviour and rely on the fallback.
            Err(_) => true,
        }
    })
}

/// Resolves the `gpu-screen-recorder -w` argument for `target`.
///
/// On Wayland a concrete monitor connector (for example `DP-1`) is captured directly via KMS,
/// while windows and placeholder ids have to go through the xdg-desktop-portal picker (`portal`).
/// On X11 the existing `screen` fallback is preserved.
fn resolve_gsr_window_arg_for(is_wayland: bool, target: &CaptureTarget) -> String {
    match target {
        CaptureTarget::Monitor { monitor_id, .. } => {
            let monitor_id = monitor_id.trim();
            if !is_wayland {
                // Preserve the legacy X11 mapping: only the generic ids fall back to `screen`.
                if monitor_id.is_empty() || monitor_id == "DISPLAY-0" || monitor_id == "wayland-0" {
                    "screen".to_string()
                } else {
                    monitor_id.to_string()
                }
            } else {
                let placeholder = monitor_id.is_empty()
                    || monitor_id == "wayland-0"
                    || monitor_id == "DISPLAY-0"
                    || monitor_id == "screen"
                    || monitor_id == "portal";
                if placeholder {
                    "portal".to_string()
                } else {
                    monitor_id.to_string()
                }
            }
        }
        CaptureTarget::SpecificWindow { .. } | CaptureTarget::AutoGame => {
            if is_wayland {
                "portal".to_string()
            } else {
                "screen".to_string()
            }
        }
    }
}

fn is_portal_restore_error(msg: &str) -> bool {
    let lower = msg.to_ascii_lowercase();
    lower.contains("start failed")
        || lower.contains("restore_token")
        || lower.contains("exit status: 50")
        || lower.contains("status: 50")
}

fn clear_portal_restore_token_cache() {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(cfg) = std::env::var_os("XDG_CONFIG_HOME") {
        dirs.push(PathBuf::from(cfg).join("gpu-screen-recorder"));
    } else if let Some(home) = std::env::var_os("HOME") {
        dirs.push(
            PathBuf::from(home)
                .join(".config")
                .join("gpu-screen-recorder"),
        );
    }
    if let Some(cache) = std::env::var_os("XDG_CACHE_HOME") {
        dirs.push(PathBuf::from(cache).join("gpu-screen-recorder"));
    } else if let Some(home) = std::env::var_os("HOME") {
        dirs.push(
            PathBuf::from(home)
                .join(".cache")
                .join("gpu-screen-recorder"),
        );
    }
    if let Some(data) = std::env::var_os("XDG_DATA_HOME") {
        dirs.push(PathBuf::from(data).join("gpu-screen-recorder"));
    } else if let Some(home) = std::env::var_os("HOME") {
        dirs.push(
            PathBuf::from(home)
                .join(".local")
                .join("share")
                .join("gpu-screen-recorder"),
        );
    }
    if let Some(state) = std::env::var_os("XDG_STATE_HOME") {
        dirs.push(PathBuf::from(state).join("gpu-screen-recorder"));
    } else if let Some(home) = std::env::var_os("HOME") {
        dirs.push(
            PathBuf::from(home)
                .join(".local")
                .join("state")
                .join("gpu-screen-recorder"),
        );
    }

    for dir in dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if (name.contains("restore") || name.contains("token") || name.contains("portal"))
                && fs::remove_file(&path).is_ok()
            {
                info!(
                    "Removed stale gpu-screen-recorder portal token cache: {}",
                    path.display()
                );
            }
        }
    }
}

/// Planned GStreamer/GSR `-a` audio track specification: `(gsr_arg, track_kind, label, default_volume)`.
type PlannedAudioTrack = (String, TrackKind, String, f32);

fn build_gsr_audio_plan(
    settings: &AppSettings,
    has_output: bool,
    has_input: bool,
) -> Vec<PlannedAudioTrack> {
    let mut tracks = Vec::new();
    let want_game = settings.audio.game_enabled && has_output;
    let want_mic = settings.audio.mic_enabled && has_input;

    // Separate tracks are the only reason to carve app audio out of the default sink: when
    // separation is off there are no `app:` stems, so the mix must stay complete.
    let separate_tracks = settings.audio.separate_tracks;
    let inverse_source = |names: &[&str]| {
        names
            .iter()
            .map(|name| format!("app-inverse:{name}"))
            .collect::<Vec<_>>()
            .join("|")
    };

    // Every enabled slot is captured on its own `app:` track; keep all of them out of the
    // Game stem so it contains game audio only.
    let mut game_excluded_names: Vec<&str> = if separate_tracks {
        settings
            .audio
            .app_audio_slots
            .iter()
            .filter(|slot| slot.enabled && !slot.process_names.is_empty())
            .flat_map(|slot| slot.process_names.iter().map(|p| p.trim()))
            .filter(|p| !p.is_empty())
            .collect()
    } else {
        Vec::new()
    };
    game_excluded_names.sort_unstable();
    game_excluded_names.dedup();

    // Music / muted channels must also stay out of the first "all sounds" mixdown;
    // voice channels (Discord) remain in it, matching the user-facing expectation.
    let mut mix_excluded_names: Vec<&str> = if separate_tracks {
        settings
            .audio
            .app_audio_slots
            .iter()
            .filter(|slot| {
                slot.enabled && (slot.muted || slot.exclude_from_mix == Some(true))
            })
            .flat_map(|slot| slot.process_names.iter().map(|p| p.trim()))
            .filter(|p| !p.is_empty())
            .collect()
    } else {
        Vec::new()
    };
    mix_excluded_names.sort_unstable();
    mix_excluded_names.dedup();

    let game_source = if game_excluded_names.is_empty() {
        "default_output".to_string()
    } else {
        inverse_source(&game_excluded_names)
    };
    let mix_source = if mix_excluded_names.is_empty() {
        "default_output".to_string()
    } else {
        inverse_source(&mix_excluded_names)
    };

    if want_game {
        // Track 1 is the complete mix (music excluded when the user asked for it); the mic is
        // folded in only when it is enabled, matching the Windows mixed stem.
        let mut mix_track_source = mix_source;
        if want_mic {
            mix_track_source.push_str("|default_input");
        }
        tracks.push((
            mix_track_source,
            TrackKind::AudioMixed,
            "Mixed Audio".to_string(),
            1.0,
        ));
        if separate_tracks {
            tracks.push((
                game_source,
                TrackKind::AudioGame,
                "Game Audio".to_string(),
                settings.audio.game_volume,
            ));
            if want_mic {
                tracks.push((
                    "default_input".to_string(),
                    TrackKind::AudioMic,
                    "Microphone".to_string(),
                    settings.audio.mic_volume,
                ));
            }
        }
    } else if want_mic {
        tracks.push((
            "default_input".to_string(),
            TrackKind::AudioMic,
            "Microphone".to_string(),
            settings.audio.mic_volume,
        ));
    }

    if !separate_tracks {
        // Without stem tracks everything already lives in Track 1; extra `app:` tracks would
        // duplicate audio and desynchronise the saved track metadata.
        return tracks;
    }

    for (slot_idx, slot) in settings.audio.app_audio_slots.iter().enumerate() {
        if !slot.enabled || slot.muted || slot.process_names.is_empty() {
            continue;
        }
        let app_sources: Vec<String> = slot
            .process_names
            .iter()
            .map(|p| p.trim())
            .filter(|p| !p.is_empty())
            .map(|p| format!("app:{p}"))
            .collect();
        if app_sources.is_empty() {
            continue;
        }
        let label = if slot.label.trim().is_empty() {
            slot.process_names[0].trim().to_string()
        } else {
            slot.label.trim().to_string()
        };
        let Ok(idx_u8) = u8::try_from(slot_idx) else {
            continue;
        };
        tracks.push((
            app_sources.join("|"),
            TrackKind::AudioApp(idx_u8),
            label,
            slot.volume,
        ));
    }

    tracks
}

/// Converts planned GSR audio tracks into [`AudioTrackMetadata`] trimmed to `actual_stream_count`.
#[must_use]
pub fn build_gsr_audio_tracks_metadata(
    planned: &[(TrackKind, String, f32)],
    actual_stream_count: Option<usize>,
) -> Vec<AudioTrackMetadata> {
    let limit = actual_stream_count.map_or(planned.len(), |n| n.min(planned.len()));
    planned
        .iter()
        .take(limit)
        .enumerate()
        .map(|(i, (kind, label, default_volume))| AudioTrackMetadata {
            track_index: u8::try_from(i + 1).unwrap_or(u8::MAX),
            kind: *kind,
            label: label.clone(),
            codec: "aac".to_string(),
            sample_rate: 48_000,
            channels: 2,
            default_volume: *default_volume,
            cached_audio_path: None,
        })
        .collect()
}

#[cfg(test)]
fn build_gsr_common_args_with_audio(
    is_wayland: bool,
    target: &CaptureTarget,
    settings: &AppSettings,
    has_output: bool,
    has_input: bool,
) -> Vec<String> {
    build_gsr_common_args_full(
        is_wayland, target, settings, has_output, has_input, true, false,
    )
    .0
}

fn build_gsr_common_args_full(
    is_wayland: bool,
    target: &CaptureTarget,
    settings: &AppSettings,
    has_output: bool,
    has_input: bool,
    restore_portal_session: bool,
    force_portal: bool,
) -> (Vec<String>, String) {
    let quality = match settings.video.bitrate_kbps {
        0..=8_000 => "medium",
        8_001..=18_000 => "high",
        18_001..=35_000 => "very_high",
        _ => "ultra",
    };
    // gpu-screen-recorder only accepts a numeric bitrate in CBR mode; its VBR mode picks from
    // fixed quality presets and ignores the requested kbps (e.g. 8 Mbps -> "high" ~20 Mbps).
    // Use CBR with the exact target bitrate for both CBR and VBR so the selected bitrate in
    // settings matches the saved clip's bitrate. CQP keeps its quality-preset mapping.
    let (bm, q) = match settings.video.rate_control {
        RateControlMode::Cbr | RateControlMode::Vbr => (
            "cbr",
            settings.video.bitrate_kbps.clamp(1000, 150_000).to_string(),
        ),
        RateControlMode::Cqp => ("qp", quality.to_string()),
    };
    // `-s` is an output resolution limit (no upscaling, aspect preserved); 0x0 = native.
    let resolution_arg = match settings.video.resolution {
        ResolutionPreset::Native => "0x0".to_string(),
        ResolutionPreset::P1080 => "1920x1080".to_string(),
        ResolutionPreset::P720 => "1280x720".to_string(),
        ResolutionPreset::Custom { width, height } => {
            format!("{}x{}", width.max(2) & !1, height.max(2) & !1)
        }
    };

    let window_arg = if force_portal {
        "portal".to_string()
    } else {
        resolve_gsr_window_arg_for(is_wayland, target)
    };

    let mut args = vec![
        "-w".to_string(),
        window_arg.clone(),
        "-f".to_string(),
        settings.video.fps.clamp(15, 240).to_string(),
        "-s".to_string(),
        resolution_arg,
        "-c".to_string(),
        "mp4".to_string(),
        "-k".to_string(),
        match settings.video.codec {
            VideoCodec::Hevc => "hevc".to_string(),
            VideoCodec::Av1 => "av1".to_string(),
            _ => "h264".to_string(),
        },
        "-bm".to_string(),
        bm.to_string(),
        "-q".to_string(),
        q,
        "-ac".to_string(),
        "aac".to_string(),
    ];
    if restore_portal_session && window_arg == "portal" {
        args.extend(["-restore-portal-session".to_string(), "yes".to_string()]);
    }
    args.extend(["-fallback-cpu-encoding".to_string(), "yes".to_string()]);

    for (gsr_arg, _, _, _) in build_gsr_audio_plan(settings, has_output, has_input) {
        args.push("-a".to_string());
        args.push(gsr_arg);
    }

    (args, window_arg)
}

fn build_gsr_common_args(
    is_wayland: bool,
    target: &CaptureTarget,
    settings: &AppSettings,
    restore_portal_session: bool,
    force_portal: bool,
) -> (Vec<String>, String, Vec<(TrackKind, String, f32)>) {
    let has_output = if settings.audio.game_enabled {
        has_audio_endpoint(false)
    } else {
        false
    };
    let has_input = if settings.audio.mic_enabled {
        has_audio_endpoint(true)
    } else {
        false
    };
    let (args, window_arg) = build_gsr_common_args_full(
        is_wayland,
        target,
        settings,
        has_output,
        has_input,
        restore_portal_session,
        force_portal,
    );
    let planned_tracks = build_gsr_audio_plan(settings, has_output, has_input)
        .into_iter()
        .map(|(_, kind, label, vol)| (kind, label, vol))
        .collect();
    (args, window_arg, planned_tracks)
}

/// Manages `gpu-screen-recorder` replay buffer and session recording processes on Linux.
pub struct GsrBackend {
    replay_staging_dir: PathBuf,
    replay_child: Option<Child>,
    replay_started_at: Option<Instant>,
    replay_spawned_at: Option<Instant>,
    replay_duration_secs: f64,
    replay_stderr_tail: Arc<Mutex<Vec<String>>>,
    replay_window_arg: Option<String>,
    last_replay_request: Option<(CaptureTarget, AppSettings)>,
    last_replay_audio_tracks: Vec<(TrackKind, String, f32)>,
    last_save_completed_at: Option<Instant>,
    restore_portal_session: bool,
    portal_retry_attempted: bool,
    portal_fallback_for: Option<CaptureTarget>,
    portal_fallback_notice: Option<CaptureTarget>,
    session_child: Option<(Child, PathBuf, Instant)>,
    last_session_audio_tracks: Vec<(TrackKind, String, f32)>,
    session_stderr_tail: Arc<Mutex<Vec<String>>>,
}

impl GsrBackend {
    /// Creates a new [`GsrBackend`] using `temp_dir/gsr_replay` as staging folder.
    #[must_use]
    pub fn new(temp_dir: &Path) -> Self {
        let replay_staging_dir = temp_dir.join("gsr_replay");
        let _ = fs::create_dir_all(&replay_staging_dir);
        Self {
            replay_staging_dir,
            replay_child: None,
            replay_started_at: None,
            replay_spawned_at: None,
            replay_duration_secs: 30.0,
            replay_stderr_tail: Arc::new(Mutex::new(Vec::new())),
            replay_window_arg: None,
            last_replay_request: None,
            last_replay_audio_tracks: Vec::new(),
            last_save_completed_at: None,
            restore_portal_session: true,
            portal_retry_attempted: false,
            portal_fallback_for: None,
            portal_fallback_notice: None,
            session_child: None,
            last_session_audio_tracks: Vec::new(),
            session_stderr_tail: Arc::new(Mutex::new(Vec::new())),
        }
    }

    #[must_use]
    pub fn last_replay_audio_tracks(&self) -> &[(TrackKind, String, f32)] {
        &self.last_replay_audio_tracks
    }

    #[must_use]
    pub fn last_session_audio_tracks(&self) -> &[(TrackKind, String, f32)] {
        &self.last_session_audio_tracks
    }

    #[must_use]
    pub fn is_replay_active(&self) -> bool {
        self.replay_child.is_some()
    }

    #[must_use]
    pub fn replay_buffer_fill_sec(&self) -> f64 {
        match (self.replay_child.is_some(), self.replay_started_at) {
            (true, Some(started)) => started
                .elapsed()
                .as_secs_f64()
                .min(self.replay_duration_secs),
            _ => 0.0,
        }
    }

    /// Resets the replay buffer fill timer after `-restart-replay-on-save yes` saves a clip.
    pub fn reset_replay_timer(&mut self) {
        if self.replay_child.is_some() {
            self.replay_started_at = Some(Instant::now());
        }
    }

    /// Reads the private anonymous RSS (`RssAnon`, falling back to `VmRSS`) of the
    /// `gpu-screen-recorder` replay process in bytes, excluding shared GPU/driver mappings.
    #[must_use]
    pub fn replay_memory_bytes(&self) -> usize {
        let Some(child) = self.replay_child.as_ref() else {
            return 0;
        };
        let status_path = format!("/proc/{}/status", child.id());
        let Ok(contents) = fs::read_to_string(status_path) else {
            return 0;
        };
        let mut vm_rss_kb: Option<u64> = None;
        for line in contents.lines() {
            if let Some(kb) = line
                .strip_prefix("RssAnon:")
                .and_then(|rest| rest.split_whitespace().next())
                .and_then(|kb_str| kb_str.parse::<u64>().ok())
            {
                return usize::try_from(kb.saturating_mul(1024)).unwrap_or(usize::MAX);
            }
            if vm_rss_kb.is_none() {
                vm_rss_kb = line
                    .strip_prefix("VmRSS:")
                    .and_then(|rest| rest.split_whitespace().next())
                    .and_then(|kb_str| kb_str.parse::<u64>().ok());
            }
        }
        vm_rss_kb
            .map(|kb| usize::try_from(kb.saturating_mul(1024)).unwrap_or(usize::MAX))
            .unwrap_or(0)
    }

    fn format_stderr_tail(tail: &Arc<Mutex<Vec<String>>>) -> String {
        let guard = tail.lock();
        if guard.is_empty() {
            String::new()
        } else {
            format!(": {}", guard.join(" | "))
        }
    }

    /// Returns (once) the capture target for which direct KMS capture fell back to the portal.
    pub fn take_portal_fallback_notice(&mut self) -> Option<CaptureTarget> {
        self.portal_fallback_notice.take()
    }

    /// Returns whether the portal must be used for `target`, remembering targets that cannot be
    /// captured directly (no KMS capability) so a later target change also clears the portal token.
    fn force_portal_for_target(&mut self, is_wayland: bool, target: &CaptureTarget) -> bool {
        if is_wayland
            && matches!(target, CaptureTarget::Monitor { .. })
            && !kms_direct_capture_allowed()
        {
            self.portal_fallback_for = Some(target.clone());
        }
        self.portal_fallback_for.as_ref() == Some(target)
    }

    /// Drops the portal fallback state when the user selects a different capture target,
    /// clearing the cached portal token so the picker is shown instead of the old source.
    fn sync_portal_fallback_target(&mut self, target: &CaptureTarget) {
        if let Some(fallback_target) = self.portal_fallback_for.clone() {
            if &fallback_target != target {
                warn!(
                    "Capture target changed while using the portal fallback; clearing the cached portal token"
                );
                clear_portal_restore_token_cache();
                self.portal_fallback_for = None;
            }
        }
    }

    /// Checks whether active `gpu-screen-recorder` child processes exited unexpectedly.
    ///
    /// If a direct Wayland monitor capture exits within a few seconds, retries once through the
    /// xdg-desktop-portal (clearing the cached token so the picker is shown). If the replay process
    /// exited due to a stale portal `restore_token` (`Start failed` / `exit status: 50`) while
    /// `-restore-portal-session yes` was enabled, clears the cached portal token and retries once
    /// without `-restore-portal-session yes`.
    pub fn poll_health(&mut self) -> Option<String> {
        if let Some(child) = self.replay_child.as_mut() {
            match child.try_wait() {
                Ok(None) => {}
                Ok(Some(status)) => {
                    let lived = self.replay_spawned_at.map(|started| started.elapsed());
                    self.replay_child = None;
                    self.replay_started_at = None;
                    self.replay_spawned_at = None;
                    let window_arg = self.replay_window_arg.take();
                    let detail = Self::format_stderr_tail(&self.replay_stderr_tail);
                    let msg = format!("gpu-screen-recorder replay exited ({status}){detail}");
                    warn!("{msg}");

                    if let Some((target, settings)) = self.last_replay_request.clone() {
                        let quick_direct_monitor_failure = is_wayland_session()
                            && matches!(target, CaptureTarget::Monitor { .. })
                            && window_arg.as_deref() != Some("portal")
                            && lived.is_some_and(|d| d < Duration::from_secs(5))
                            && self.portal_fallback_for.as_ref() != Some(&target);
                        if quick_direct_monitor_failure {
                            warn!(
                                "Direct monitor capture exited within 5s; clearing the portal token and retrying through the xdg-desktop-portal"
                            );
                            clear_portal_restore_token_cache();
                            self.portal_fallback_for = Some(target.clone());
                            match self.ensure_replay_running(&target, &settings) {
                                Ok(()) => {
                                    self.portal_fallback_notice = Some(target);
                                    return None;
                                }
                                Err(fallback_err) => {
                                    return Some(format!(
                                        "{msg}; portal fallback failed: {fallback_err}"
                                    ));
                                }
                            }
                        }
                    }

                    if self.restore_portal_session
                        && !self.portal_retry_attempted
                        && self.portal_fallback_for.is_none()
                        && is_portal_restore_error(&msg)
                    {
                        warn!("Detected stale portal restore token; clearing cache and retrying without -restore-portal-session yes");
                        clear_portal_restore_token_cache();
                        self.restore_portal_session = false;
                        self.portal_retry_attempted = true;
                        if let Some((target, settings)) = self.last_replay_request.clone() {
                            match self.ensure_replay_running(&target, &settings) {
                                Ok(()) => return None,
                                Err(retry_err) => {
                                    return Some(format!(
                                        "{msg}; retry without restore-portal-session failed: {retry_err}"
                                    ));
                                }
                            }
                        }
                    }
                    return Some(msg);
                }
                Err(err) => {
                    self.replay_child = None;
                    self.replay_started_at = None;
                    self.replay_spawned_at = None;
                    self.replay_window_arg = None;
                    let msg = format!("gpu-screen-recorder replay wait failed: {err}");
                    warn!("{msg}");
                    return Some(msg);
                }
            }
        }
        if let Some((child, _, _)) = self.session_child.as_mut() {
            match child.try_wait() {
                Ok(None) => {}
                Ok(Some(status)) => {
                    self.session_child = None;
                    let detail = Self::format_stderr_tail(&self.session_stderr_tail);
                    let msg = format!("gpu-screen-recorder session exited ({status}){detail}");
                    warn!("{msg}");
                    return Some(msg);
                }
                Err(err) => {
                    self.session_child = None;
                    let msg = format!("gpu-screen-recorder session wait failed: {err}");
                    warn!("{msg}");
                    return Some(msg);
                }
            }
        }
        None
    }

    #[must_use]
    pub fn is_replay_running(&mut self) -> bool {
        let _ = self.poll_health();
        self.replay_child.is_some()
    }

    /// Starts the `gpu-screen-recorder` circular replay buffer process if not already running.
    pub fn ensure_replay_running(
        &mut self,
        target: &CaptureTarget,
        settings: &AppSettings,
    ) -> Result<(), String> {
        self.sync_portal_fallback_target(target);
        if self.is_replay_running() {
            return Ok(());
        }
        fs::create_dir_all(&self.replay_staging_dir)
            .map_err(|e| format!("create gsr staging dir failed: {e}"))?;

        let is_wayland = is_wayland_session();
        let force_portal = self.force_portal_for_target(is_wayland, target);
        self.last_replay_request = Some((target.clone(), settings.clone()));
        let dur_secs = settings.replay_buffer.duration_secs.clamp(15, 300);
        let (mut args, window_arg, planned_tracks) = build_gsr_common_args(
            is_wayland,
            target,
            settings,
            self.restore_portal_session,
            force_portal,
        );
        self.last_replay_audio_tracks = planned_tracks;
        args.push("-r".to_string());
        args.push(dur_secs.to_string());
        args.push("-restart-replay-on-save".to_string());
        args.push(if settings.replay_buffer.reset_buffer_on_clip {
            "yes".to_string()
        } else {
            "no".to_string()
        });
        args.push("-o".to_string());
        args.push(self.replay_staging_dir.to_string_lossy().to_string());

        self.replay_stderr_tail.lock().clear();
        let mut cmd = Command::new("gpu-screen-recorder");
        clean_appimage_env(&mut cmd);
        let mut child = cmd
            .args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("spawn gpu-screen-recorder replay failed: {e}"))?;

        if let Some(stderr) = child.stderr.take() {
            spawn_stderr_reader(stderr, "replay", Arc::clone(&self.replay_stderr_tail));
        }

        info!(
            "Started gpu-screen-recorder replay buffer (pid={}, window={}, {}s)",
            child.id(),
            window_arg,
            dur_secs
        );
        self.replay_child = Some(child);
        self.replay_started_at = Some(Instant::now());
        self.replay_spawned_at = Some(Instant::now());
        self.replay_window_arg = Some(window_arg);
        self.replay_duration_secs = f64::from(dur_secs);
        Ok(())
    }

    /// Stops the active replay buffer process cleanly.
    pub fn stop_replay(&mut self) {
        self.replay_started_at = None;
        self.replay_spawned_at = None;
        self.replay_window_arg = None;
        if let Some(mut child) = self.replay_child.take() {
            let pid = child.id();
            let _ = send_signal(pid, "-INT");
            let deadline = Instant::now() + Duration::from_secs(3);
            while Instant::now() < deadline {
                if let Ok(Some(_)) = child.try_wait() {
                    return;
                }
                thread::sleep(Duration::from_millis(50));
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Triggers `SIGUSR1` on `gpu-screen-recorder` and moves the saved replay `.mp4` to `dest_mp4`.
    pub fn save_replay_clip(
        &mut self,
        dest_mp4: &Path,
        fallback_duration_secs: f64,
    ) -> Result<(PathBuf, f64, u64), String> {
        if !self.is_replay_running() {
            return Err("gpu-screen-recorder replay buffer is not running".to_string());
        }
        // A hotkey/tray double trigger used to save two consecutive clips. Reject a second
        // save that arrives immediately after the previous one finished; gsr keeps writing
        // the replay buffer meanwhile, so nothing is lost.
        if self
            .last_save_completed_at
            .is_some_and(|at| at.elapsed() < Duration::from_millis(1500))
        {
            return Err("replay save already completed moments ago".to_string());
        }
        let pid = self
            .replay_child
            .as_ref()
            .map(Child::id)
            .ok_or_else(|| "Missing replay child pid".to_string())?;

        let before: HashSet<PathBuf> = fs::read_dir(&self.replay_staging_dir)
            .into_iter()
            .flatten()
            .flatten()
            .map(|e| e.path())
            .collect();

        send_signal(pid, "-USR1")?;

        let deadline = Instant::now() + Duration::from_secs(6);
        let mut found: Option<PathBuf> = None;
        while Instant::now() < deadline {
            if let Ok(entries) = fs::read_dir(&self.replay_staging_dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !before.contains(&p)
                        && p.extension()
                            .and_then(|e| e.to_str())
                            .is_some_and(|e| e.eq_ignore_ascii_case("mp4"))
                    {
                        found = Some(p);
                        break;
                    }
                }
            }
            if found.is_some() {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }

        let src = found.ok_or_else(|| {
            "Timed out waiting for gpu-screen-recorder to write replay MP4".to_string()
        })?;

        // Wait until file size stabilizes (writer closed).
        let mut prev_len = 0u64;
        for _ in 0..20 {
            let cur_len = fs::metadata(&src).map(|m| m.len()).unwrap_or(0);
            if cur_len > 0 && cur_len == prev_len {
                break;
            }
            prev_len = cur_len;
            thread::sleep(Duration::from_millis(120));
        }

        let bytes = move_file_cross_fs(&src, dest_mp4)?;
        let actual_duration = probe_mp4_metadata(dest_mp4)
            .map(|(d, _, _)| d)
            .filter(|d| *d > 0.05)
            .unwrap_or(fallback_duration_secs);
        self.last_save_completed_at = Some(Instant::now());
        Ok((dest_mp4.to_path_buf(), actual_duration, bytes))
    }

    /// Starts a full-length session recording directly into `dest_mp4`.
    pub fn start_session(
        &mut self,
        dest_mp4: &Path,
        target: &CaptureTarget,
        settings: &AppSettings,
    ) -> Result<(), String> {
        if self.session_child.is_some() {
            return Err("gpu-screen-recorder session already active".to_string());
        }
        if let Some(parent) = dest_mp4.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create session dir failed: {e}"))?;
        }
        self.sync_portal_fallback_target(target);
        let is_wayland = is_wayland_session();
        let force_portal = self.force_portal_for_target(is_wayland, target);
        let (mut args, window_arg, planned_tracks) = build_gsr_common_args(
            is_wayland,
            target,
            settings,
            self.restore_portal_session,
            force_portal,
        );
        self.last_session_audio_tracks = planned_tracks;
        args.push("-o".to_string());
        args.push(dest_mp4.to_string_lossy().to_string());

        self.session_stderr_tail.lock().clear();
        let mut cmd = Command::new("gpu-screen-recorder");
        clean_appimage_env(&mut cmd);
        let mut child = cmd
            .args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("spawn gpu-screen-recorder session failed: {e}"))?;

        if let Some(stderr) = child.stderr.take() {
            spawn_stderr_reader(stderr, "session", Arc::clone(&self.session_stderr_tail));
        }

        info!(
            "Started gpu-screen-recorder session (pid={}, window={}) -> {}",
            child.id(),
            window_arg,
            dest_mp4.display()
        );
        self.session_child = Some((child, dest_mp4.to_path_buf(), Instant::now()));
        Ok(())
    }

    /// Finalizes the active session recording via `SIGINT` and returns `(path, elapsed_sec, bytes)`.
    pub fn stop_session(&mut self) -> Result<(PathBuf, f64, u64), String> {
        let (mut child, path, started) = self
            .session_child
            .take()
            .ok_or_else(|| "No active gpu-screen-recorder session".to_string())?;
        let pid = child.id();
        let _ = send_signal(pid, "-INT");
        let deadline = Instant::now() + Duration::from_secs(5);
        let mut exited = false;
        while Instant::now() < deadline {
            if let Ok(Some(_)) = child.try_wait() {
                exited = true;
                break;
            }
            thread::sleep(Duration::from_millis(50));
        }
        if !exited {
            let _ = child.kill();
            let _ = child.wait();
        }
        let bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        let fallback_elapsed = started.elapsed().as_secs_f64().max(0.1);
        let actual_duration = probe_mp4_metadata(&path)
            .map(|(d, _, _)| d)
            .filter(|d| *d > 0.05)
            .unwrap_or(fallback_elapsed);
        Ok((path, actual_duration, bytes))
    }
}

impl Drop for GsrBackend {
    fn drop(&mut self) {
        self.stop_replay();
        if self.session_child.is_some() {
            let _ = self.stop_session();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gsr_args_include_cpu_fallback_and_skip_missing_mic() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = true;
        settings.video.bitrate_kbps = 5_000;
        settings.video.rate_control = RateControlMode::Cbr;
        let target = CaptureTarget::Monitor {
            monitor_id: "DP-1".to_string(),
            name: "DP-1".to_string(),
        };

        let cbr_args = build_gsr_common_args_with_audio(false, &target, &settings, true, false);
        assert!(cbr_args
            .windows(2)
            .any(|w| w == ["-fallback-cpu-encoding", "yes"]));
        assert!(cbr_args.windows(2).any(|w| w == ["-bm", "cbr"]));
        assert!(cbr_args.windows(2).any(|w| w == ["-q", "5000"]));
        assert!(cbr_args.windows(2).any(|w| w == ["-ac", "aac"]));
        assert!(cbr_args.windows(2).any(|w| w == ["-a", "default_output"]));
        assert!(!cbr_args.iter().any(|a| a.contains("default_input")));

        // VBR maps to CBR with the exact bitrate: gsr's VBR ignores numeric kbps.
        settings.video.rate_control = RateControlMode::Vbr;
        let vbr_med = build_gsr_common_args_with_audio(false, &target, &settings, true, false);
        assert!(vbr_med.windows(2).any(|w| w == ["-bm", "cbr"]));
        assert!(vbr_med.windows(2).any(|w| w == ["-q", "5000"]));

        settings.video.bitrate_kbps = 15_000;
        let vbr_high = build_gsr_common_args_with_audio(false, &target, &settings, true, false);
        assert!(vbr_high.windows(2).any(|w| w == ["-bm", "cbr"]));
        assert!(vbr_high.windows(2).any(|w| w == ["-q", "15000"]));

        settings.video.rate_control = RateControlMode::Cqp;
        let cqp_high = build_gsr_common_args_with_audio(false, &target, &settings, true, false);
        assert!(cqp_high.windows(2).any(|w| w == ["-bm", "qp"]));
        assert!(cqp_high.windows(2).any(|w| w == ["-q", "high"]));

        settings.audio.app_audio_slots = vec![
            core_types::AppAudioSlotConfig {
                id: "discord".to_string(),
                label: "Discord".to_string(),
                process_names: vec!["discord".to_string(), "vesktop".to_string()],
                volume: 1.0,
                muted: false,
                enabled: true,
                exclude_from_mix: Some(false),
            },
            core_types::AppAudioSlotConfig {
                id: "muted".to_string(),
                label: "Muted".to_string(),
                process_names: vec!["spotify".to_string()],
                volume: 1.0,
                muted: true,
                enabled: true,
                exclude_from_mix: Some(true),
            },
        ];
        let app_args = build_gsr_common_args_with_audio(false, &target, &settings, true, false);
        assert!(app_args
            .windows(2)
            .any(|w| w == ["-a", "app:discord|app:vesktop"]));
        assert!(!app_args.iter().any(|a| a.contains("app:spotify")));
        assert!(app_args.windows(2).any(|w| w
            == [
                "-a",
                "app-inverse:discord|app-inverse:spotify|app-inverse:vesktop"
            ]));
    }

    #[test]
    fn gsr_args_apply_selected_resolution_limit() {
        let mut settings = AppSettings::default();
        let target = monitor_target("DP-1");
        let resolution_arg = |s: &AppSettings| {
            let args = build_gsr_common_args_with_audio(false, &target, s, false, false);
            args.windows(2)
                .find(|w| w[0] == "-s")
                .map(|w| w[1].clone())
        };
        // Default is 1080p -> explicitly limited so 2K/4K monitors are downscaled.
        assert_eq!(resolution_arg(&settings).as_deref(), Some("1920x1080"));
        settings.video.resolution = ResolutionPreset::P720;
        assert_eq!(resolution_arg(&settings).as_deref(), Some("1280x720"));
        settings.video.resolution = ResolutionPreset::Native;
        assert_eq!(resolution_arg(&settings).as_deref(), Some("0x0"));
        settings.video.resolution = ResolutionPreset::Custom {
            width: 2561,
            height: 1439,
        };
        assert_eq!(resolution_arg(&settings).as_deref(), Some("2560x1438"));
    }

    fn monitor_target(id: &str) -> CaptureTarget {
        CaptureTarget::Monitor {
            monitor_id: id.to_string(),
            name: id.to_string(),
        }
    }

    #[test]
    fn wayland_monitor_uses_connector_id() {
        assert_eq!(
            resolve_gsr_window_arg_for(true, &monitor_target("DP-2")),
            "DP-2"
        );
        assert_eq!(
            resolve_gsr_window_arg_for(true, &monitor_target("HDMI-A-1")),
            "HDMI-A-1"
        );
    }

    #[test]
    fn wayland_placeholder_monitors_use_portal() {
        for id in ["wayland-0", "", "DISPLAY-0", "screen", "portal"] {
            assert_eq!(
                resolve_gsr_window_arg_for(true, &monitor_target(id)),
                "portal",
                "placeholder monitor id {id:?} must use the portal"
            );
        }
    }

    #[test]
    fn wayland_window_capture_uses_portal() {
        let window = CaptureTarget::SpecificWindow {
            hwnd: 1,
            process_name: "game".to_string(),
            title: "Game".to_string(),
        };
        assert_eq!(resolve_gsr_window_arg_for(true, &window), "portal");
        assert_eq!(
            resolve_gsr_window_arg_for(true, &CaptureTarget::AutoGame),
            "portal"
        );
    }

    #[test]
    fn x11_monitor_resolution_is_preserved() {
        assert_eq!(
            resolve_gsr_window_arg_for(false, &monitor_target("DP-2")),
            "DP-2"
        );
        assert_eq!(
            resolve_gsr_window_arg_for(false, &monitor_target("DISPLAY-0")),
            "screen"
        );
        // Non-generic X11 ids keep their previous meaning.
        assert_eq!(
            resolve_gsr_window_arg_for(false, &monitor_target("portal")),
            "portal"
        );
        assert_eq!(
            resolve_gsr_window_arg_for(false, &monitor_target("screen")),
            "screen"
        );
    }

    #[test]
    fn restore_portal_session_only_for_portal_window_arg() {
        let settings = AppSettings::default();
        let monitor = monitor_target("DP-2");

        let (args, window_arg) =
            build_gsr_common_args_full(true, &monitor, &settings, false, false, true, false);
        assert_eq!(window_arg, "DP-2");
        assert!(args.windows(2).any(|w| w == ["-w", "DP-2"]));
        assert!(!args.iter().any(|a| a == "-restore-portal-session"));

        let (args, window_arg) = build_gsr_common_args_full(
            true,
            &monitor_target("wayland-0"),
            &settings,
            false,
            false,
            true,
            false,
        );
        assert_eq!(window_arg, "portal");
        assert!(args.windows(2).any(|w| w == ["-w", "portal"]));
        assert!(args
            .windows(2)
            .any(|w| w == ["-restore-portal-session", "yes"]));

        // Portal fallback after a direct monitor capture failure forces the portal source.
        let (args, window_arg) =
            build_gsr_common_args_full(true, &monitor, &settings, false, false, true, true);
        assert_eq!(window_arg, "portal");
        assert!(args
            .windows(2)
            .any(|w| w == ["-restore-portal-session", "yes"]));
    }

    #[test]
    fn audio_plan_matches_track_order_and_labels() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = true;
        settings.audio.separate_tracks = true;
        settings.audio.app_audio_slots = vec![core_types::AppAudioSlotConfig {
            id: "mpv".to_string(),
            label: "mpv".to_string(),
            process_names: vec!["mpv".to_string()],
            volume: 1.25,
            muted: false,
            enabled: true,
            exclude_from_mix: Some(false),
        }];

        let plan = build_gsr_audio_plan(&settings, true, true);
        assert_eq!(plan[0].0, "default_output|default_input");
        assert_eq!(plan[1].0, "app-inverse:mpv");
        assert_eq!(plan[2].0, "default_input");
        assert_eq!(plan[3].0, "app:mpv");

        let planned: Vec<(TrackKind, String, f32)> =
            plan.into_iter().map(|(_, k, l, v)| (k, l, v)).collect();
        let meta = build_gsr_audio_tracks_metadata(&planned, Some(4));
        assert_eq!(meta.len(), 4);
        assert_eq!(meta[0].kind, TrackKind::AudioMixed);
        assert_eq!(meta[1].kind, TrackKind::AudioGame);
        assert_eq!(meta[2].kind, TrackKind::AudioMic);
        assert_eq!(meta[3].kind, TrackKind::AudioApp(0));
        assert_eq!(meta[3].label, "mpv");
        assert_eq!(meta[3].track_index, 4);

        let trimmed = build_gsr_audio_tracks_metadata(&planned, Some(2));
        assert_eq!(trimmed.len(), 2);
    }

    #[test]
    fn audio_plan_excludes_music_but_keeps_voice_in_mixdown() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = true;
        settings.audio.separate_tracks = true;
        settings.audio.app_audio_slots = vec![
            core_types::AppAudioSlotConfig {
                id: "music".to_string(),
                label: "Music".to_string(),
                process_names: vec!["mpv".to_string(), "spotify".to_string()],
                volume: 1.0,
                muted: false,
                enabled: true,
                exclude_from_mix: Some(true),
            },
            core_types::AppAudioSlotConfig {
                id: "discord".to_string(),
                label: "Discord".to_string(),
                process_names: vec!["Discord".to_string()],
                volume: 1.0,
                muted: false,
                enabled: true,
                exclude_from_mix: Some(false),
            },
        ];

        let plan = build_gsr_audio_plan(&settings, true, true);
        assert_eq!(
            plan[0].0,
            "app-inverse:mpv|app-inverse:spotify|default_input"
        );
        assert_eq!(
            plan[1].0,
            "app-inverse:Discord|app-inverse:mpv|app-inverse:spotify"
        );
        assert_eq!(plan[2].0, "default_input");
        assert_eq!(plan[3].0, "app:mpv|app:spotify");
        assert_eq!(plan[4].0, "app:Discord");
    }

    #[test]
    fn audio_plan_keeps_music_in_mix_when_separate_tracks_disabled() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = true;
        settings.audio.separate_tracks = false;
        settings.audio.app_audio_slots = vec![core_types::AppAudioSlotConfig {
            id: "music".to_string(),
            label: "Music".to_string(),
            process_names: vec!["mpv".to_string()],
            volume: 1.0,
            muted: false,
            enabled: true,
            exclude_from_mix: Some(true),
        }];

        let plan = build_gsr_audio_plan(&settings, true, true);
        assert_eq!(plan[0].0, "default_output|default_input");
        assert_eq!(plan.len(), 1, "app stems require separate tracks");
    }

    #[test]
    fn audio_plan_keeps_mix_first_when_mic_disabled() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = false;
        settings.audio.separate_tracks = true;

        let plan = build_gsr_audio_plan(&settings, true, true);
        assert_eq!(plan[0].0, "default_output");
        assert_eq!(plan[0].1, TrackKind::AudioMixed);
        assert_eq!(plan[1].0, "default_output");
        assert_eq!(plan[1].1, TrackKind::AudioGame);
    }

    #[test]
    fn audio_plan_keeps_default_output_when_no_app_slots() {
        let mut settings = AppSettings::default();
        settings.audio.game_enabled = true;
        settings.audio.mic_enabled = true;
        settings.audio.separate_tracks = true;

        let plan = build_gsr_audio_plan(&settings, true, true);
        assert_eq!(plan[0].0, "default_output|default_input");
        assert_eq!(plan[1].0, "default_output");
        assert_eq!(plan[2].0, "default_input");
    }
}
