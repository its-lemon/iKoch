//! Shared Tauri application state, persistent settings storage, `asset://` directory
//! authorization, lazy `"main"` window lifecycle, and click-through Toast overlay spawning.

use core_types::{AppSettings, DaemonStateSnapshot, RecorderCommand};
use crossbeam_channel::Sender;
use parking_lot::Mutex;
use recorder_daemon::{RecorderDaemon, StorageQuotaManager};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;
#[cfg(not(target_os = "linux"))]
use tauri::PhysicalPosition;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tracing::{info, warn};

/// Conservative WebView2 flags: keep wry's defaults, opt out of Edge background
/// services/telemetry/component updates and cap the disk cache. Video/audio and
/// local IPC remain untouched; all app WebViews share the same arguments so they
/// can reuse one WebView2 data directory.
#[cfg(windows)]
const WEBVIEW2_BROWSER_ARGS: &str = concat!(
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,",
    "msEdgeShoppingAssistant,msEdgeIdentityFRE,msEdgeTranslate",
    " --disable-background-networking",
    " --disable-component-update",
    " --disable-component-extensions-with-background-pages",
    " --disable-sync",
    " --disable-extensions",
    " --disable-default-apps",
    " --disable-breakpad",
    " --disable-client-side-phishing-detection",
    " --disable-domain-reliability",
    " --no-first-run",
    " --no-default-browser-check",
    " --no-pings",
    " --disk-cache-size=67108864"
);

/// Global application state managed by Tauri across background tray & UI windows.
pub struct AppState {
    daemon: Mutex<Option<RecorderDaemon>>,
    cmd_tx: Sender<RecorderCommand>,
    settings_path: PathBuf,
    quitting: AtomicBool,
}

impl AppState {
    /// Creates a new [`AppState`] wrapping a running [`RecorderDaemon`].
    #[must_use]
    pub fn new(daemon: RecorderDaemon, settings_path: PathBuf) -> Self {
        let cmd_tx = daemon.command_sender();
        Self {
            daemon: Mutex::new(Some(daemon)),
            cmd_tx,
            settings_path,
            quitting: AtomicBool::new(false),
        }
    }

    /// Dispatches a command directly to `recorder-daemon`.
    pub fn send_command(&self, cmd: RecorderCommand) -> Result<(), String> {
        self.cmd_tx
            .send(cmd)
            .map_err(|_| "Recorder daemon command channel closed".to_string())
    }

    /// Returns a fresh [`DaemonStateSnapshot`], or default if shutting down.
    #[must_use]
    pub fn state_snapshot(&self) -> DaemonStateSnapshot {
        self.daemon
            .lock()
            .as_ref()
            .map_or_else(DaemonStateSnapshot::default, RecorderDaemon::state_snapshot)
    }

    /// Returns active normalized settings from the daemon.
    #[must_use]
    pub fn current_settings(&self) -> AppSettings {
        self.daemon
            .lock()
            .as_ref()
            .map_or_else(AppSettings::default, RecorderDaemon::settings)
    }

    /// Returns the resolved path to `settings.json`.
    #[must_use]
    pub fn settings_path(&self) -> &Path {
        &self.settings_path
    }

    /// Persists `settings` atomically to `%APPDATA%/Lemix/settings.json`.
    pub fn persist_settings(&self, settings: &AppSettings) -> Result<(), String> {
        if let Some(parent) = self.settings_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("create settings dir failed: {e}"))?;
        }
        let json = serde_json::to_string_pretty(settings)
            .map_err(|e| format!("Serialize settings failed: {e}"))?;
        let tmp = self.settings_path.with_extension("json.tmp");
        fs::write(&tmp, json.as_bytes()).map_err(|e| format!("Write settings tmp failed: {e}"))?;
        fs::rename(&tmp, &self.settings_path)
            .map_err(|e| format!("Rename settings file failed: {e}"))?;
        Ok(())
    }

    /// Marks intentional app exit so `RunEvent::ExitRequested` permits termination.
    pub fn mark_quitting(&self) {
        self.quitting.store(true, Ordering::SeqCst);
    }

    #[must_use]
    pub fn is_quitting(&self) -> bool {
        self.quitting.load(Ordering::SeqCst)
    }

    /// Cleanly stops `RecorderDaemon` when exiting via tray Quit and applies temporary cache policy.
    pub fn shutdown_daemon(&self) {
        let daemon_opt = self.daemon.lock().take();
        if let Some(daemon) = daemon_opt {
            let storage = daemon.settings().storage.clone();
            daemon.shutdown();
            recorder_daemon::apply_temp_cache_policy(&storage);
        }
    }

    /// Enforces disk quota immediately inside the configured output directory.
    pub fn run_storage_cleanup_now(&self) -> Result<(usize, u64), String> {
        let cfg = self.current_settings();
        let report = StorageQuotaManager::enforce_quota(
            &cfg.storage.output_dir,
            cfg.storage.max_storage_gb,
            cfg.storage.max_age_days,
        )?;
        let (trash_files, trash_bytes) = crate::commands::cleanup_expired_clip_trash(&cfg.storage);
        Ok((
            report.deleted_files.saturating_add(trash_files),
            report.freed_bytes.saturating_add(trash_bytes),
        ))
    }
}

/// Resolves the canonical path for persisted user settings (`%APPDATA%/Lemix/settings.json` on Windows,
/// `~/.config/Lemix/settings.json` on Linux).
#[must_use]
pub fn resolve_settings_path() -> PathBuf {
    if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata).join("Lemix").join("settings.json")
    } else if let Ok(xdg_cfg) = std::env::var("XDG_CONFIG_HOME") {
        PathBuf::from(xdg_cfg).join("Lemix").join("settings.json")
    } else if let Ok(home) = std::env::var("HOME") {
        PathBuf::from(home)
            .join(".config")
            .join("Lemix")
            .join("settings.json")
    } else {
        PathBuf::from("Lemix").join("settings.json")
    }
}

/// Resolves legacy iKoch / Ferrix / RustClip settings paths in priority order for seamless migration.
#[must_use]
pub fn resolve_legacy_settings_paths() -> Vec<PathBuf> {
    let base = std::env::var("APPDATA")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var("XDG_CONFIG_HOME")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .map(PathBuf::from)
        })
        .or_else(|| {
            std::env::var("HOME")
                .ok()
                .map(|home| PathBuf::from(home).join(".config"))
        });
    ["iKoch", "Ferrix", "RustClip"]
        .into_iter()
        .map(|folder| match &base {
            Some(appdata) => appdata.join(folder).join("settings.json"),
            None => PathBuf::from(folder).join("settings.json"),
        })
        .collect()
}

fn rewrite_legacy_cache_path_prefix(
    file: &Path,
    legacy_root: &Path,
    new_root: &Path,
) -> std::io::Result<()> {
    let Ok(content) = fs::read_to_string(file) else {
        return Ok(());
    };
    let old_plain = legacy_root.to_string_lossy().into_owned();
    let new_plain = new_root.to_string_lossy().into_owned();
    let old_escaped = old_plain.replace('\\', "\\\\");
    let new_escaped = new_plain.replace('\\', "\\\\");
    let old_slash = old_plain.replace('\\', "/");
    let new_slash = new_plain.replace('\\', "/");
    let updated = content
        .replace(old_escaped.as_str(), new_escaped.as_str())
        .replace(old_slash.as_str(), new_slash.as_str())
        .replace(old_plain.as_str(), new_plain.as_str());
    if updated != content {
        fs::write(file, updated)?;
    }
    Ok(())
}

fn copy_missing_tree(
    src: &Path,
    dst: &Path,
    legacy_root: &Path,
    new_root: &Path,
) -> (usize, bool) {
    let mut copied = 0usize;
    let mut ok = true;
    if let Err(err) = fs::create_dir_all(dst) {
        warn!(
            "Failed to create cache directory '{}': {err}",
            dst.display()
        );
        return (0, false);
    }
    let entries = match fs::read_dir(src) {
        Ok(entries) => entries,
        Err(err) => {
            warn!("Failed to read cache directory '{}': {err}", src.display());
            return (0, false);
        }
    };
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(err) => {
                warn!("Failed to read cache entry in '{}': {err}", src.display());
                ok = false;
                continue;
            }
        };
        let from = entry.path();
        let to = dst.join(entry.file_name());
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(err) => {
                warn!("Failed to stat cache entry '{}': {err}", from.display());
                ok = false;
                continue;
            }
        };
        if file_type.is_dir() {
            let (sub_copied, sub_ok) = copy_missing_tree(&from, &to, legacy_root, new_root);
            copied += sub_copied;
            ok &= sub_ok;
        } else if file_type.is_file() {
            if to.exists() {
                continue;
            }
            match fs::copy(&from, &to) {
                Ok(_) => {
                    copied += 1;
                    let is_json = to
                        .extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|e| e.eq_ignore_ascii_case("json"));
                    if is_json {
                        if let Err(err) =
                            rewrite_legacy_cache_path_prefix(&to, legacy_root, new_root)
                        {
                            warn!(
                                "Failed to rewrite legacy cache paths in '{}': {err}",
                                to.display()
                            );
                            ok = false;
                        }
                    }
                }
                Err(err) => {
                    warn!(
                        "Failed to copy legacy cache file '{}' to '{}': {err}",
                        from.display(),
                        to.display()
                    );
                    ok = false;
                }
            }
        }
    }
    (copied, ok)
}

fn remove_legacy_trash_copies(base: &Path) {
    for legacy in ["iKoch", "RustClip", "Ferrix"] {
        let legacy_trash = base.join(legacy).join("cache").join("trash");
        if !legacy_trash.is_dir() {
            continue;
        }
        match fs::remove_dir_all(&legacy_trash) {
            Ok(()) => info!(
                "Removed migrated legacy trash copy '{}'",
                legacy_trash.display()
            ),
            Err(err) => warn!(
                "Failed to remove migrated legacy trash copy '{}': {err}",
                legacy_trash.display()
            ),
        }
    }
}

fn migrate_legacy_cache_root_to(new_root: &Path) {
    let Some(app_dir) = new_root.parent() else {
        return;
    };
    let Some(base) = app_dir.parent() else {
        return;
    };
    let marker = app_dir.join(".legacy_cache_migrated");
    if marker.exists() {
        // Old trash entries now live under `Lemix\cache\trash`; drop the copied legacy folder
        // so emptied/auto-cleaned trash does not keep stale duplicate files on disk.
        remove_legacy_trash_copies(base);
        return;
    }
    let mut found_any = false;
    let mut failed = false;
    let mut total_copied = 0usize;
    for legacy in ["iKoch", "RustClip", "Ferrix"] {
        let old_root = base.join(legacy).join("cache");
        if !old_root.is_dir() {
            continue;
        }
        found_any = true;
        let mut copied = 0usize;
        let mut root_ok = true;
        for subdir in ["metadata", "thumbnails", "trash"] {
            let src = old_root.join(subdir);
            if !src.is_dir() {
                continue;
            }
            let dst = new_root.join(subdir);
            let (sub_copied, sub_ok) = copy_missing_tree(&src, &dst, &old_root, new_root);
            copied += sub_copied;
            root_ok &= sub_ok;
        }
        total_copied += copied;
        if copied > 0 {
            info!(
                "Migrated legacy cache from '{}' to '{}' ({copied} files)",
                old_root.display(),
                new_root.display()
            );
        }
        if !root_ok {
            failed = true;
            warn!(
                "Legacy cache migration from '{}' was incomplete; will retry on next launch",
                old_root.display()
            );
        }
    }
    if found_any && !failed {
        if let Err(err) = fs::write(&marker, b"1") {
            warn!(
                "Failed to write cache migration marker '{}': {err}",
                marker.display()
            );
        } else {
            if total_copied == 0 {
                info!("Legacy cache roots already present in '{}'", new_root.display());
            }
            remove_legacy_trash_copies(base);
        }
    }
}

/// Copies cached sidecars, thumbnails and trash from the legacy iKoch / RustClip / Ferrix cache
/// roots into the new `Lemix` cache root on first launch so old clip metadata is preserved.
pub fn migrate_legacy_cache_root() {
    migrate_legacy_cache_root_to(&core_types::lemix_cache_root_dir());
}

fn is_legacy_temp_dir(temp_dir: &Path) -> bool {
    let normalized = temp_dir
        .to_string_lossy()
        .replace('/', "\\")
        .to_ascii_lowercase();
    ["ikoch", "ferrix", "rustclip"]
        .iter()
        .any(|legacy| normalized.contains(&format!("\\{legacy}\\cache\\tmp")))
}

/// Loads persisted settings (or migrates legacy iKoch / Ferrix / RustClip `settings.json`), falling back
/// to defaults rooted in `%USERPROFILE%/Videos/Lemix` and `%LOCALAPPDATA%/Lemix/cache/tmp`.
pub fn load_or_init_settings(settings_path: &Path) -> AppSettings {
    let legacy_path = resolve_legacy_settings_paths()
        .into_iter()
        .find(|p| p.exists());
    let migrated_from_legacy = !settings_path.exists() && legacy_path.is_some();
    let had_existing = settings_path.exists() || migrated_from_legacy;

    let read_source = if settings_path.exists() {
        Some(settings_path.to_path_buf())
    } else if let Some(legacy) = legacy_path {
        info!(
            "Migrating legacy settings from '{}' to '{}'",
            legacy.display(),
            settings_path.display()
        );
        Some(legacy)
    } else {
        None
    };

    let mut settings = if let Some(src) = read_source {
        fs::read_to_string(src)
            .ok()
            .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
            .unwrap_or_default()
    } else {
        AppSettings::default()
    };

    // Resolve default relative output_dir to user's Videos folder so desktop shortcuts & Program Files launches work.
    if settings.storage.output_dir.is_relative() {
        let base = std::env::var("USERPROFILE")
            .ok()
            .map(|home| PathBuf::from(home).join("Videos"))
            .or_else(|| {
                std::env::var("XDG_VIDEOS_DIR")
                    .ok()
                    .filter(|s| !s.trim().is_empty())
                    .map(PathBuf::from)
            })
            .or_else(|| {
                std::env::var("HOME")
                    .ok()
                    .map(|home| PathBuf::from(home).join("Videos"))
            })
            .unwrap_or_else(|| PathBuf::from("."));
        settings.storage.output_dir = base.join(&settings.storage.output_dir);
    }

    // Migrate any relative or in-output-folder `.tmp` directory into `%LOCALAPPDATA%\Lemix\cache\tmp`.
    let out_norm = settings
        .storage
        .output_dir
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase();
    let tmp_norm = settings
        .storage
        .temp_dir
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_ascii_lowercase();
    let tmp_inside_output = tmp_norm == format!("{out_norm}\\.tmp")
        || tmp_norm.starts_with(&format!("{out_norm}\\.tmp\\"));

    let mut migrated_temp = false;
    if settings.storage.temp_dir.is_relative()
        || tmp_inside_output
        || is_legacy_temp_dir(&settings.storage.temp_dir)
    {
        let old_tmp = settings.storage.output_dir.join(".tmp");
        if old_tmp.exists() {
            let _ = fs::remove_dir_all(&old_tmp);
        }
        settings.storage.temp_dir = core_types::lemix_temp_dir();
        migrated_temp = true;
    }

    settings.normalize();

    if had_existing && (migrated_temp || migrated_from_legacy) {
        if let Some(parent) = settings_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&settings) {
            let _ = fs::write(settings_path, json.as_bytes());
        }
    }

    settings
}

/// Grants Tauri's `asset://` protocol read+range access to `dir` (recursively) so `<video>` seeks
/// arbitrary file sizes smoothly with HTTP Range without copying files into memory.
pub fn allow_directory_in_asset_scope(app: &AppHandle, dir: &Path) {
    if let Err(err) = fs::create_dir_all(dir) {
        warn!(
            "Failed to ensure media directory '{}': {err}",
            dir.display()
        );
        return;
    }
    if let Err(err) = app.asset_protocol_scope().allow_directory(dir, true) {
        warn!(
            "Failed to allow directory '{}' in asset:// scope: {err}",
            dir.display()
        );
    } else {
        info!("Authorized asset:// directory scope -> {}", dir.display());
    }
    #[cfg(target_os = "linux")]
    if let Some(ms) = app.try_state::<crate::media_server::MediaServerState>() {
        ms.allow_directory(dir);
    }
}

/// Lazily recreates or focuses the `"main"` WebView2 window without blocking the calling UI/tray thread.
pub fn open_or_focus_main_window(app: &AppHandle, route_hash: Option<&str>) {
    if let Some(existing) = app.get_webview_window("main") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        if let Some(route) = route_hash {
            let clean = route.replace('\'', "");
            let _ = existing.eval(format!("window.location.hash = '{clean}';"));
        }
        return;
    }

    let handle = app.clone();
    let target_url = match route_hash {
        Some(hash) if !hash.is_empty() => {
            let h = hash.trim_start_matches('#');
            WebviewUrl::App(format!("index.html#{h}").into())
        }
        _ => WebviewUrl::App("index.html".into()),
    };

    // Build WebviewWindow on a separate thread to avoid Windows WebView2 main-thread synchronous deadlocks.
    thread::spawn(move || {
        let builder = WebviewWindowBuilder::new(&handle, "main", target_url)
            .title("Lemix")
            .decorations(false)
            .inner_size(1240.0, 780.0)
            .min_inner_size(960.0, 620.0)
            .center();
        #[cfg(windows)]
        let builder = builder.additional_browser_args(WEBVIEW2_BROWSER_ARGS);
        match builder.build() {
            Ok(win) => {
                let _ = win.show();
                let _ = win.set_focus();
            }
            Err(err) => warn!("Failed to lazily create main WebView2 window: {err}"),
        }
    });
}

/// Displays a toast notification: native desktop notification via `notify-send` on Linux
/// (so tiling Wayland compositors like `niri` don't fullscreen/focus a popup window), or a
/// transparent, always-on-top, click-through WebView toast on Windows.
pub fn show_toast_overlay(app: &AppHandle, title: String, message: String, duration_ms: u32) {
    let wait_ms = duration_ms.clamp(500, 10_000);

    #[cfg(target_os = "linux")]
    {
        let _ = app;
        thread::spawn(move || {
            let mut cmd = std::process::Command::new("notify-send");
            recorder_daemon::gsr_linux::clean_appimage_env(&mut cmd);
            if let Err(err) = cmd
                .args(["-a", "Lemix", "-t", &wait_ms.to_string(), &title, &message])
                .status()
            {
                warn!("notify-send failed ({err}); toast: {title}: {message}");
            }
        });
        return;
    }

    #[cfg(not(target_os = "linux"))]
    {
        let handle = app.clone();
        let cfg = app
            .try_state::<AppState>()
            .map(|s| s.current_settings())
            .unwrap_or_default();
        let theme_slug = cfg.theme.as_str().to_string();
        let lang_slug = cfg.language.as_str().to_string();
        let custom_theme = cfg.custom_theme;

        thread::spawn(move || {
            if let Some(old) = handle.get_webview_window("toast") {
                let _ = old.destroy();
            }

            let toast_w = 370u32;
            let toast_h = 98u32;
            let margin = 20i32;
            let (x, y) = if let Ok(Some(mon)) = handle.primary_monitor() {
                let sz = mon.size();
                let pos = mon.position();
                (
                    pos.x + (sz.width as i32) - (toast_w as i32) - margin,
                    pos.y + (sz.height as i32) - (toast_h as i32) - 64,
                )
            } else {
                (40, 40)
            };

            let mut url_str = format!(
                "toast.html?title={}&message={}&theme={}&lang={}",
                percent_encode_query(&title),
                percent_encode_query(&message),
                percent_encode_query(&theme_slug),
                percent_encode_query(&lang_slug)
            );
            if theme_slug == "custom" {
                url_str.push_str(&format!(
                    "&cbg={}&cpanel={}&caccent={}&ctext={}",
                    percent_encode_query(&custom_theme.bg_app),
                    percent_encode_query(&custom_theme.bg_panel),
                    percent_encode_query(&custom_theme.accent),
                    percent_encode_query(&custom_theme.text_primary),
                ));
            }
            let builder =
                WebviewWindowBuilder::new(&handle, "toast", WebviewUrl::App(url_str.into()))
                    .title("Lemix Notification")
                    .inner_size(f64::from(toast_w), f64::from(toast_h))
                    .transparent(true)
                    .decorations(false)
                    .shadow(false)
                    .always_on_top(true)
                    .skip_taskbar(true)
                    .focused(false)
                    .resizable(false);
            #[cfg(windows)]
            let builder = builder.additional_browser_args(WEBVIEW2_BROWSER_ARGS);

            if let Ok(win) = builder.build() {
                let _ = win.set_position(PhysicalPosition::new(x, y));
                let _ = win.set_ignore_cursor_events(true);
                let _ = win.show();

                thread::sleep(Duration::from_millis(u64::from(wait_ms)));
                if let Some(still_there) = handle.get_webview_window("toast") {
                    let _ = still_there.destroy();
                }
            }
        });
    }
}

#[cfg(not(target_os = "linux"))]
fn percent_encode_query(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_legacy_temp_dirs() {
        assert!(is_legacy_temp_dir(Path::new(
            r"C:\Users\Lemon\AppData\Local\iKoch\cache\tmp"
        )));
        assert!(is_legacy_temp_dir(Path::new(
            r"C:\Users\Lemon\AppData\Local\Ferrix\cache\tmp"
        )));
        assert!(is_legacy_temp_dir(Path::new(
            r"C:\Users\Lemon\AppData\Local\RustClip\cache\tmp"
        )));
        assert!(!is_legacy_temp_dir(Path::new(
            r"C:\Users\Lemon\AppData\Local\Lemix\cache\tmp"
        )));
    }

    #[test]
    fn migrates_cache_merging_missing_files_and_rewriting_paths() {
        let base =
            std::env::temp_dir().join(format!("lemix_cache_migration_{}", uuid::Uuid::new_v4()));
        let ikoch_root = base.join("iKoch").join("cache");
        let rustclip_root = base.join("RustClip").join("cache");
        let new_root = base.join("Lemix").join("cache");

        let ikoch_meta = ikoch_root.join("metadata");
        let ikoch_thumbs = ikoch_root.join("thumbnails");
        let ikoch_tmp = ikoch_root.join("tmp");
        let trash_entry = ikoch_root.join("trash").join("deleted-1");
        let rustclip_meta = rustclip_root.join("metadata");
        let rustclip_thumbs = rustclip_root.join("thumbnails");
        let new_meta = new_root.join("metadata");
        for dir in [
            &ikoch_meta,
            &ikoch_thumbs,
            &ikoch_tmp,
            &trash_entry,
            &rustclip_meta,
            &rustclip_thumbs,
            &new_meta,
        ] {
            assert!(fs::create_dir_all(dir).is_ok());
        }

        // A pre-existing new cache (e.g. created before migration) must not block merging.
        assert!(fs::write(new_meta.join("existing.json"), "new-existing").is_ok());

        let old_thumb = ikoch_thumbs.join("a_thumb.jpg");
        assert!(fs::write(&old_thumb, "ikoch-thumb").is_ok());
        let old_meta = ikoch_meta.join("a.json");
        let old_meta_json = serde_json::json!({
            "file_path": "C:/clips/a.mp4",
            "thumbnail_path": old_thumb.to_string_lossy(),
            "waveform_path": null,
            "audio_tracks": [{
                "cached_audio_path": old_thumb.to_string_lossy(),
                "track_index": 1
            }]
        });
        assert!(
            fs::write(&old_meta, serde_json::to_string_pretty(&old_meta_json).unwrap_or_default())
                .is_ok()
        );
        assert!(fs::write(ikoch_meta.join("shared.json"), "ikoch-shared").is_ok());
        assert!(fs::write(rustclip_meta.join("shared.json"), "rustclip-shared").is_ok());
        assert!(fs::write(rustclip_meta.join("b.json"), "rustclip").is_ok());
        assert!(fs::write(rustclip_thumbs.join("a_thumb.jpg"), "rustclip-thumb").is_ok());
        assert!(fs::write(ikoch_tmp.join("junk.tmp"), "junk").is_ok());
        assert!(fs::write(ikoch_root.join("ipc.json"), "{}").is_ok());

        let manifest_path = trash_entry.join("manifest.json");
        let manifest_json = serde_json::json!({
            "created_at_unix": 1,
            "files": [
                {"stored_name": "file_0", "original_path": "C:/clips/deleted.mp4"},
                {"stored_name": "file_1", "original_path": old_meta.to_string_lossy()},
                {"stored_name": "file_2", "original_path": old_thumb.to_string_lossy()}
            ]
        });
        assert!(
            fs::write(
                &manifest_path,
                serde_json::to_string_pretty(&manifest_json).unwrap_or_default()
            )
            .is_ok()
        );
        assert!(fs::write(trash_entry.join("file_0"), "video").is_ok());

        migrate_legacy_cache_root_to(&new_root);

        assert_eq!(
            fs::read_to_string(new_meta.join("existing.json"))
                .ok()
                .as_deref(),
            Some("new-existing")
        );
        assert_eq!(
            fs::read_to_string(new_meta.join("shared.json"))
                .ok()
                .as_deref(),
            Some("ikoch-shared")
        );
        assert_eq!(
            fs::read_to_string(new_meta.join("b.json")).ok().as_deref(),
            Some("rustclip")
        );
        assert_eq!(
            fs::read_to_string(new_root.join("thumbnails").join("a_thumb.jpg"))
                .ok()
                .as_deref(),
            Some("ikoch-thumb")
        );
        assert!(!new_root.join("tmp").join("junk.tmp").exists());
        assert!(!new_root.join("ipc.json").exists());

        let migrated_meta: serde_json::Value = fs::read_to_string(new_meta.join("a.json"))
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or(serde_json::Value::Null);
        let expected_thumb = new_root
            .join("thumbnails")
            .join("a_thumb.jpg")
            .to_string_lossy()
            .into_owned();
        assert_eq!(
            migrated_meta
                .get("thumbnail_path")
                .and_then(serde_json::Value::as_str),
            Some(expected_thumb.as_str())
        );
        assert_eq!(
            migrated_meta
                .get("audio_tracks")
                .and_then(|tracks| tracks.get(0))
                .and_then(|track| track.get("cached_audio_path"))
                .and_then(serde_json::Value::as_str),
            Some(expected_thumb.as_str())
        );

        let migrated_manifest: serde_json::Value =
            fs::read_to_string(new_root.join("trash").join("deleted-1").join("manifest.json"))
                .ok()
                .and_then(|raw| serde_json::from_str(&raw).ok())
                .unwrap_or(serde_json::Value::Null);
        let expected_meta = new_meta.join("a.json").to_string_lossy().into_owned();
        assert_eq!(
            migrated_manifest
                .get("files")
                .and_then(|files| files.get(1))
                .and_then(|file| file.get("original_path"))
                .and_then(serde_json::Value::as_str),
            Some(expected_meta.as_str())
        );
        assert_eq!(
            migrated_manifest
                .get("files")
                .and_then(|files| files.get(2))
                .and_then(|file| file.get("original_path"))
                .and_then(serde_json::Value::as_str),
            Some(expected_thumb.as_str())
        );

        // Migrated legacy trash copy is removed so emptied/auto-cleaned trash does not leave duplicates.
        assert!(!ikoch_root.join("trash").exists());

        // Marker blocks re-running migration, so later changes in legacy data do not leak in.
        assert!(fs::write(ikoch_meta.join("late.json"), "late").is_ok());
        migrate_legacy_cache_root_to(&new_root);
        assert!(!new_meta.join("late.json").exists());

        let _ = fs::remove_dir_all(&base);
    }
}
