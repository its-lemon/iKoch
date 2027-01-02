//! GitHub Releases auto-updater. Windows uses built-in `curl.exe` (`CREATE_NO_WINDOW`);
//! Linux downloads the AppImage and replaces the running file in place.

#[cfg(any(windows, target_os = "linux"))]
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read as _;
#[cfg(target_os = "linux")]
use std::os::unix::fs::PermissionsExt;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::AppHandle;
#[cfg(any(windows, target_os = "linux"))]
use tauri::Manager;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn curl_command() -> Command {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("C:\\Windows\\System32\\curl.exe");
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        let mut cmd = Command::new("curl");
        // The AppImage exports LD_LIBRARY_PATH with bundled libraries. A system `curl`
        // inheriting it loads the bundled libcurl/nghttp2 and dies with a symbol lookup
        // error, so the update check must run with the system loader paths only.
        for var in [
            "LD_LIBRARY_PATH",
            "LD_PRELOAD",
            "LD_AUDIT",
            "GDK_PIXBUF_MODULE_FILE",
            "GSETTINGS_SCHEMA_DIR",
            "GIO_MODULE_DIR",
        ] {
            cmd.env_remove(var);
        }
        cmd
    }
}
const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/its-lemon/Lemix/releases/latest";
/// Previous repository name, kept as a fallback until the GitHub repository is renamed.
const LEGACY_GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/its-lemon/iKoch/releases/latest";

/// Metadata returned to the UI after querying GitHub Releases.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub has_update: bool,
    pub current_version: String,
    pub latest_version: String,
    pub release_notes: String,
    pub download_url: Option<String>,
    pub installer_name: Option<String>,
    pub html_url: String,
}

/// Private per-user working directory for temporary updater files.
fn updater_work_dir() -> PathBuf {
    let dir = core_types::lemix_cache_root_dir().join("tmp");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// Unpredictable temp file path inside the user's private cache directory, so
/// another local user cannot pre-create symlinks in the shared system temp dir.
fn unique_temp_path(prefix: &str, suffix: &str) -> PathBuf {
    let id = uuid::Uuid::new_v4().simple().to_string();
    updater_work_dir().join(format!("{prefix}-{id}{suffix}"))
}

/// Queries GitHub Releases for the latest `Lemix` version and compares against `current_version`.
pub fn check_for_updates(current_version: &str) -> Result<UpdateInfo, String> {
    let resp_path = unique_temp_path("update-check", ".json");
    let mut body: Option<String> = None;
    let mut not_found = true;
    let mut last_error: Option<String> = None;

    for api_url in [GITHUB_LATEST_RELEASE_URL, LEGACY_GITHUB_LATEST_RELEASE_URL] {
        let mut cmd = curl_command();
        cmd.arg("-sS")
            .arg("-L")
            .arg("--connect-timeout")
            .arg("10")
            .arg("--max-time")
            .arg("20")
            .arg("-H")
            .arg("User-Agent: Lemix-Updater")
            .arg("-H")
            .arg("Accept: application/vnd.github+json")
            .arg("-o")
            .arg(&resp_path)
            .arg("-w")
            .arg("%{http_code}")
            .arg(api_url);

        let output = match cmd.output() {
            Ok(output) => output,
            Err(e) => {
                not_found = false;
                last_error = Some(format!("Failed to launch curl for update check: {e}"));
                continue;
            }
        };

        let response_body = fs::read_to_string(&resp_path).unwrap_or_default();
        let _ = fs::remove_file(&resp_path);

        if !output.status.success() {
            not_found = false;
            let stderr = String::from_utf8_lossy(&output.stderr);
            last_error = Some(format!("Update check failed: {stderr}"));
            continue;
        }

        let status_code = String::from_utf8_lossy(&output.stdout)
            .trim()
            .parse::<u16>()
            .unwrap_or(0);

        if status_code == 404 {
            last_error = Some(format!(
                "GitHub API returned HTTP 404: {}",
                response_body.chars().take(240).collect::<String>()
            ));
            continue;
        }

        not_found = false;
        if !(200..300).contains(&status_code) {
            return Err(format!(
                "GitHub API returned HTTP {status_code}: {}",
                response_body.chars().take(240).collect::<String>()
            ));
        }
        body = Some(response_body);
        break;
    }

    let Some(body) = body else {
        if not_found {
            return Ok(UpdateInfo {
                has_update: false,
                current_version: normalize_version_str(current_version),
                latest_version: normalize_version_str(current_version),
                release_notes: String::new(),
                download_url: None,
                installer_name: None,
                html_url: "https://github.com/its-lemon/Lemix/releases".to_string(),
            });
        }
        return Err(last_error.unwrap_or_else(|| "Update check failed".to_string()));
    };

    let json: serde_json::Value = serde_json::from_str(&body)
        .map_err(|e| format!("Invalid JSON from GitHub Releases API: {e}"))?;

    let tag_name = json
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or(current_version);
    let latest_version = normalize_version_str(tag_name);
    let current_norm = normalize_version_str(current_version);
    let release_notes = json
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let html_url = json
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/its-lemon/Lemix/releases")
        .to_string();

    let (installer_name, download_url) = select_update_asset(&json);
    let has_update = is_newer_version(&latest_version, &current_norm);

    Ok(UpdateInfo {
        has_update,
        current_version: current_norm,
        latest_version,
        release_notes,
        download_url,
        installer_name,
        html_url,
    })
}

/// Downloads the new AppImage next to the running one, atomically swaps it, and restarts.
#[cfg(target_os = "linux")]
pub fn download_and_install_update(
    app: &AppHandle,
    download_url: &str,
    _installer_name: Option<&str>,
) -> Result<(), String> {
    if !is_allowed_github_download_url(download_url) {
        return Err(
            "Update download URL must be a valid GitHub HTTPS release asset URL".to_string(),
        );
    }

    let appimage_path = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|path| path.is_file())
        .ok_or_else(|| {
            "Automatic update is available for the AppImage build only. If Lemix was installed from a .deb, update it with your package manager or download the new package from GitHub Releases.".to_string()
        })?;

    let parent = appimage_path
        .parent()
        .ok_or_else(|| "AppImage path has no parent directory".to_string())?;
    let file_name = appimage_path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("Lemix.AppImage");
    let part_path = parent.join(format!(
        ".{file_name}.update-{}",
        uuid::Uuid::new_v4().simple()
    ));
    let _ = fs::remove_file(&part_path);

    let mut cmd = curl_command();
    cmd.arg("-fsSL")
        .arg("--connect-timeout")
        .arg("15")
        .arg("--max-time")
        .arg("600")
        .arg("-H")
        .arg("User-Agent: Lemix-Updater")
        .arg("-o")
        .arg(&part_path)
        .arg(download_url);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to launch curl for update download: {e}"))?;

    if !output.status.success() {
        let _ = fs::remove_file(&part_path);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Failed to download update: {stderr}"));
    }

    let meta =
        fs::metadata(&part_path).map_err(|e| format!("Downloaded AppImage missing: {e}"))?;
    if meta.len() < 1024 * 1024 {
        let _ = fs::remove_file(&part_path);
        return Err("Downloaded AppImage is unexpectedly small or corrupted".to_string());
    }

    if let Err(err) = verify_download_sha256(download_url, &part_path) {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    let mut perms = meta.permissions();
    perms.set_mode(0o755);
    fs::set_permissions(&part_path, perms)
        .map_err(|e| format!("Failed to make the downloaded AppImage executable: {e}"))?;

    // Renaming over the running AppImage is atomic: the current process keeps its
    // FUSE mount, so the swap does not disturb the app while it shuts down.
    fs::rename(&part_path, &appimage_path).map_err(|e| {
        let _ = fs::remove_file(&part_path);
        format!(
            "Failed to replace AppImage '{}': {e}",
            appimage_path.display()
        )
    })?;

    let mut relaunch = Command::new(&appimage_path);
    recorder_daemon::gsr_linux::clean_appimage_env(&mut relaunch);
    relaunch
        .env_remove("APPIMAGE")
        .env_remove("APPDIR")
        .env_remove("ARGV0")
        .env_remove("OWD")
        .spawn()
        .map_err(|e| format!("Update installed, but failed to relaunch Lemix: {e}"))?;

    let state = app.state::<AppState>();
    state.mark_quitting();
    state.shutdown_daemon();
    app.exit(0);

    Ok(())
}

/// Downloads the Windows installer to `%TEMP%`, launches it, and cleanly exits `Lemix`.
#[cfg(windows)]
pub fn download_and_install_update(
    app: &AppHandle,
    download_url: &str,
    installer_name: Option<&str>,
) -> Result<(), String> {
    if !is_allowed_github_download_url(download_url) {
        return Err(
            "Update download URL must be a valid GitHub HTTPS release asset URL".to_string(),
        );
    }

    let filename = sanitize_installer_name(installer_name.unwrap_or("Lemix-setup.exe"));
    let work_dir = std::env::temp_dir().join("Lemix-updater");
    fs::create_dir_all(&work_dir)
        .map_err(|e| format!("Failed to create updater temp folder: {e}"))?;
    let token = uuid::Uuid::new_v4().simple().to_string();
    let target_path: PathBuf = work_dir.join(format!("{token}-{filename}"));
    let part_path: PathBuf = work_dir.join(format!("{token}-{filename}.part"));
    let _ = fs::remove_file(&part_path);

    let mut cmd = curl_command();
    cmd.arg("-fsSL")
        .arg("--connect-timeout")
        .arg("15")
        .arg("--max-time")
        .arg("300")
        .arg("-H")
        .arg("User-Agent: Lemix-Updater")
        .arg("-o")
        .arg(&part_path)
        .arg(download_url);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to launch curl.exe for update download: {e}"))?;

    if !output.status.success() {
        let _ = fs::remove_file(&part_path);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Failed to download update installer: {stderr}"));
    }

    let meta =
        fs::metadata(&part_path).map_err(|e| format!("Downloaded installer missing: {e}"))?;
    if meta.len() < 100 * 1024 {
        let _ = fs::remove_file(&part_path);
        return Err("Downloaded installer file is unexpectedly small or corrupted".to_string());
    }

    if let Err(err) = verify_download_sha256(download_url, &part_path) {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    if target_path.exists() {
        let _ = fs::remove_file(&target_path);
    }
    fs::rename(&part_path, &target_path)
        .map_err(|e| format!("Failed to finalize installer file: {e}"))?;

    Command::new(&target_path).spawn().map_err(|e| {
        format!(
            "Failed to launch installer '{}': {e}",
            target_path.display()
        )
    })?;

    let state = app.state::<AppState>();
    state.mark_quitting();
    state.shutdown_daemon();
    app.exit(0);

    Ok(())
}

#[cfg(not(any(windows, target_os = "linux")))]
pub fn download_and_install_update(
    _app: &AppHandle,
    _download_url: &str,
    _installer_name: Option<&str>,
) -> Result<(), String> {
    Err("Automatic updates are not supported on this platform; please update via GitHub Releases."
        .to_string())
}

fn normalize_version_str(raw: &str) -> String {
    raw.trim().trim_start_matches(['v', 'V']).to_string()
}

fn release_asset_file_name(download_url: &str) -> Option<&str> {
    let path_part = download_url
        .split(['?', '#'])
        .next()
        .unwrap_or(download_url);
    path_part
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
}

/// Builds the `SHA256SUMS` URL next to a release asset, keeping the same release tag.
fn release_checksum_url(download_url: &str) -> Result<String, String> {
    const MARKER: &str = "/releases/download/";
    let idx = download_url
        .find(MARKER)
        .ok_or_else(|| "Update URL is not a GitHub release asset".to_string())?;
    let tail = &download_url[idx + MARKER.len()..];
    let (tag, asset) = tail
        .split_once('/')
        .ok_or_else(|| "Update URL has no release asset name".to_string())?;
    if tag.is_empty() || asset.is_empty() || asset.contains('/') {
        return Err("Update URL has an unexpected release asset path".to_string());
    }
    let repo_base = &download_url[..idx];
    let url = format!("{repo_base}{MARKER}{tag}/SHA256SUMS");
    if !is_allowed_github_download_url(&url) {
        return Err("Checksum URL is not an allowed GitHub release URL".to_string());
    }
    Ok(url)
}

fn is_hex_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Finds the SHA-256 for `file_name` in the `sha256sum`-style `SHA256SUMS` file.
fn parse_sha256sums(sums: &str, file_name: &str) -> Option<String> {
    for line in sums.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(name) = parts.next() else { continue };
        let name = name.strip_prefix('*').unwrap_or(name);
        let name = name.strip_prefix("./").unwrap_or(name);
        if name == file_name && is_hex_sha256(hash) {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn sha256_hex_file(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path)
        .map_err(|e| format!("Failed to open '{}' for checksum: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let read = file
            .read(&mut buf)
            .map_err(|e| format!("Failed to read '{}' for checksum: {e}", path.display()))?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn fetch_expected_sha256(download_url: &str, file_name: &str) -> Result<String, String> {
    let checksum_url = release_checksum_url(download_url)?;
    let sums_path = unique_temp_path("update-sums", ".txt");
    let mut cmd = curl_command();
    cmd.arg("-fsSL")
        .arg("--connect-timeout")
        .arg("10")
        .arg("--max-time")
        .arg("30")
        .arg("-H")
        .arg("User-Agent: Lemix-Updater")
        .arg("-o")
        .arg(&sums_path)
        .arg(&checksum_url);

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to launch curl for SHA256SUMS: {e}"))?;
    if !output.status.success() {
        let _ = fs::remove_file(&sums_path);
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "Failed to download SHA256SUMS for update verification; refusing to install an unverified update: {stderr}"
        ));
    }
    let sums = fs::read_to_string(&sums_path).unwrap_or_default();
    let _ = fs::remove_file(&sums_path);
    parse_sha256sums(&sums, file_name).ok_or_else(|| {
        format!("Release SHA256SUMS has no entry for '{file_name}'; refusing to install an unverified update")
    })
}

/// Verifies the downloaded update file against the release `SHA256SUMS` asset.
fn verify_download_sha256(download_url: &str, part_path: &Path) -> Result<(), String> {
    let asset_name = release_asset_file_name(download_url)
        .ok_or_else(|| "Update URL has no file name".to_string())?;
    let expected = fetch_expected_sha256(download_url, asset_name)?;
    let actual = sha256_hex_file(part_path)?;
    if actual != expected {
        return Err(format!(
            "Checksum mismatch for '{asset_name}': expected {expected}, got {actual}. Update was not installed."
        ));
    }
    Ok(())
}

fn parse_semver_tuple(raw: &str) -> Option<(u64, u64, u64)> {
    let core = normalize_version_str(raw);
    let base = core.split(['-', '+']).next().unwrap_or(&core);
    let mut parts = base.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

#[must_use]
pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_semver_tuple(latest), parse_semver_tuple(current)) {
        (Some(l), Some(c)) => l > c,
        // Never offer an update when either version cannot be parsed.
        _ => false,
    }
}

#[cfg(windows)]
fn select_update_asset(json: &serde_json::Value) -> (Option<String>, Option<String>) {
    select_windows_installer_asset(json)
}

#[cfg(target_os = "linux")]
fn select_update_asset(json: &serde_json::Value) -> (Option<String>, Option<String>) {
    select_linux_update_asset(json)
}

#[cfg(not(any(windows, target_os = "linux")))]
fn select_update_asset(_json: &serde_json::Value) -> (Option<String>, Option<String>) {
    (None, None)
}

/// Finds the first release asset whose lowercase file name matches `matches`.
fn select_matching_asset(
    json: &serde_json::Value,
    matches: impl Fn(&str) -> bool,
) -> (Option<String>, Option<String>) {
    let Some(assets) = json.get("assets").and_then(|a| a.as_array()) else {
        return (None, None);
    };
    for asset in assets {
        let name = asset
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let url = asset
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        if name.is_empty() || url.is_empty() {
            continue;
        }
        if matches(&name.to_ascii_lowercase()) {
            return (Some(name.to_string()), Some(url.to_string()));
        }
    }
    (None, None)
}

/// Prefers the full AppImage over the .deb so the in-app updater can replace itself.
#[cfg(target_os = "linux")]
fn select_linux_update_asset(json: &serde_json::Value) -> (Option<String>, Option<String>) {
    select_matching_asset(json, |name| {
        (name.starts_with("lemix_") || name.starts_with("ikoch_"))
            && name.ends_with("_amd64.appimage")
    })
}

#[cfg_attr(not(windows), allow(dead_code))]
fn select_windows_installer_asset(json: &serde_json::Value) -> (Option<String>, Option<String>) {
    let setup_exe = select_matching_asset(json, |name| {
        (name.starts_with("lemix_") || name.starts_with("ikoch_"))
            && name.ends_with("_x64-setup.exe")
    });
    if setup_exe.0.is_some() {
        return setup_exe;
    }
    select_matching_asset(json, |name| {
        (name.starts_with("lemix_") || name.starts_with("ikoch_"))
            && name.ends_with("_x64_en-us.msi")
    })
}

fn is_allowed_github_download_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    lower.starts_with("https://github.com/its-lemon/lemix/releases/download/")
        || lower.starts_with("https://github.com/its-lemon/ikoch/releases/download/")
        || lower.starts_with("https://objects.githubusercontent.com/")
        || lower.starts_with("https://release-assets.githubusercontent.com/")
}

#[cfg(windows)]
fn sanitize_installer_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') {
                c
            } else {
                '_'
            }
        })
        .collect();
    if clean.is_empty() || clean == "." || clean == ".." {
        "Lemix-setup.exe".to_string()
    } else {
        clean
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_correctly() {
        assert!(is_newer_version("v0.2.2", "0.2.1"));
        assert!(is_newer_version("v0.2.3", "0.2.2"));
        assert!(is_newer_version("v0.1.4", "0.1.3"));
        assert!(is_newer_version("0.2.0", "v0.1.9"));
        assert!(is_newer_version("1.0.0", "0.9.9"));
        assert!(!is_newer_version("v0.1.3", "0.1.3"));
        assert!(!is_newer_version("0.1.2", "0.1.3"));
    }

    #[test]
    fn picks_exe_over_msi_from_release_assets() {
        let json = serde_json::json!({
            "assets": [
                {
                    "name": "Lemix_0.1.4_x64_en-US.msi",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.1.4/Lemix_0.1.4_x64_en-US.msi"
                },
                {
                    "name": "Lemix_0.1.4_x64-setup.exe",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.1.4/Lemix_0.1.4_x64-setup.exe"
                }
            ]
        });
        let (name, url) = select_windows_installer_asset(&json);
        assert_eq!(name.as_deref(), Some("Lemix_0.1.4_x64-setup.exe"));
        assert!(url.unwrap_or_default().ends_with("setup.exe"));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn picks_appimage_over_deb_from_release_assets() {
        let json = serde_json::json!({
            "assets": [
                {
                    "name": "Lemix_0.3.1_amd64.deb",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.3.1/Lemix_0.3.1_amd64.deb"
                },
                {
                    "name": "Lemix_0.3.1_amd64.AppImage.zsync",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.3.1/Lemix_0.3.1_amd64.AppImage.zsync"
                },
                {
                    "name": "Lemix_0.3.1_amd64.AppImage",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.3.1/Lemix_0.3.1_amd64.AppImage"
                }
            ]
        });
        let (name, url) = select_linux_update_asset(&json);
        assert_eq!(name.as_deref(), Some("Lemix_0.3.1_amd64.AppImage"));
        assert!(url.unwrap_or_default().ends_with("Lemix_0.3.1_amd64.AppImage"));
    }

    #[test]
    fn validates_download_urls_strictly() {
        assert!(is_allowed_github_download_url(
            "https://github.com/its-lemon/Lemix/releases/download/v0.1.4/Lemix_0.1.4_x64-setup.exe"
        ));
        assert!(!is_allowed_github_download_url(
            "http://github.com/evil.exe"
        ));
        assert!(!is_allowed_github_download_url(
            "https://evil.example.com/setup.exe"
        ));
    }

    #[test]
    fn ignores_other_executables_in_release_assets() {
        let json = serde_json::json!({
            "assets": [
                {
                    "name": "Lemix_0.6.0_x64-portable.exe",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.6.0/Lemix_0.6.0_x64-portable.exe"
                },
                {
                    "name": "symbols.zip",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.6.0/symbols.zip"
                },
                {
                    "name": "Lemix_0.6.0_x64-setup.exe",
                    "browser_download_url": "https://github.com/its-lemon/Lemix/releases/download/v0.6.0/Lemix_0.6.0_x64-setup.exe"
                }
            ]
        });
        let (name, _) = select_windows_installer_asset(&json);
        assert_eq!(name.as_deref(), Some("Lemix_0.6.0_x64-setup.exe"));
    }

    #[test]
    fn unparseable_versions_never_offer_an_update() {
        assert!(!is_newer_version("nightly", "0.5.0"));
        assert!(!is_newer_version("v", "0.5.0"));
        assert!(!is_newer_version("0.5.0", "not-a-version"));
    }

    #[test]
    fn derives_checksum_url_and_matches_sha256sums_entry() {
        let url = release_checksum_url(
            "https://github.com/its-lemon/Lemix/releases/download/v0.6.0/Lemix_0.6.0_x64-setup.exe",
        );
        assert_eq!(
            url.ok().as_deref(),
            Some("https://github.com/its-lemon/Lemix/releases/download/v0.6.0/SHA256SUMS")
        );
        let hash = "a".repeat(64);
        let sums = format!(
            "{}  Lemix_0.6.0_amd64.deb\n{} *Lemix_0.6.0_x64-setup.exe\n",
            "b".repeat(64),
            hash
        );
        assert_eq!(
            parse_sha256sums(&sums, "Lemix_0.6.0_x64-setup.exe").as_deref(),
            Some(hash.as_str())
        );
        assert!(parse_sha256sums(&sums, "other.exe").is_none());
    }
}
