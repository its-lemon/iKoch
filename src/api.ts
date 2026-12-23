import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  ActiveAudioAppInfo,
  AdvancedExportRequest,
  AppSettings,
  AudioDeviceInfo,
  CaptureTarget,
  ClipMetadata,
  DaemonStateSnapshot,
  DiscordCompressRequest,
  DiscordPreset,
  EditorCacheStats,
  ExportSizeEstimate,
  FrameScreenshotRequest,
  GalleryFilter,
  MonitorInfo,
  PlatformInfo,
  PreparedEditorMedia,
  RecorderCommand,
  ReplacedClipResult,
  SoundNotificationKind,
  TrimRequest,
  UpdateInfo,
  VideoCodec,
  WindowInfo,
} from "./types";

let cachedMediaServerBaseUrl: string | null = null;
let mediaServerInitPromise: Promise<string | null> | null = null;

export function initMediaServerBaseUrl(): Promise<string | null> {
  if (cachedMediaServerBaseUrl !== null) {
    return Promise.resolve(cachedMediaServerBaseUrl);
  }
  if (!mediaServerInitPromise) {
    mediaServerInitPromise = invoke<string | null>("get_media_server_base_url")
      .then((url) => {
        if (url) {
          cachedMediaServerBaseUrl = url;
        } else {
          // Do not cache a failed lookup forever: WebKitGTK cannot play asset://
          // media, so allow the next caller to retry once the server is ready.
          mediaServerInitPromise = null;
        }
        return cachedMediaServerBaseUrl;
      })
      .catch(() => {
        mediaServerInitPromise = null;
        return null;
      });
  }
  return mediaServerInitPromise;
}

void initMediaServerBaseUrl();

export function hasMediaServerBaseUrl(): boolean {
  return cachedMediaServerBaseUrl !== null;
}

export function toAssetUrl(
  filePath: string,
  cacheBuster?: string | number
): string {
  const url = convertFileSrc(filePath);
  if (cacheBuster === undefined || cacheBuster === "") {
    return url;
  }
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${encodeURIComponent(String(cacheBuster))}`;
}

export function toMediaUrl(
  filePath: string,
  cacheBuster?: string | number
): string {
  if (cachedMediaServerBaseUrl) {
    let url = `${cachedMediaServerBaseUrl}&path=${encodeURIComponent(filePath)}`;
    if (cacheBuster !== undefined && cacheBuster !== "") {
      url += `&v=${encodeURIComponent(String(cacheBuster))}`;
    }
    return url;
  }
  return toAssetUrl(filePath, cacheBuster);
}

export const api = {
  getPlatformInfo: () => invoke<PlatformInfo>("get_platform_info"),

  getDaemonState: () => invoke<DaemonStateSnapshot>("get_daemon_state"),

  getSettings: () => invoke<AppSettings>("get_settings"),

  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),

  allowMediaDirectory: (dir: string) =>
    invoke<void>("allow_media_directory", { dir }),

  getMediaServerBaseUrl: () =>
    invoke<string | null>("get_media_server_base_url"),

  listMonitors: () => invoke<MonitorInfo[]>("list_monitors"),

  listWindows: () => invoke<WindowInfo[]>("list_windows"),

  listAudioOutputDevices: () =>
    invoke<AudioDeviceInfo[]>("list_audio_output_devices"),

  listAudioInputDevices: () =>
    invoke<AudioDeviceInfo[]>("list_audio_input_devices"),

  listActiveAudioApps: () =>
    invoke<ActiveAudioAppInfo[]>("list_active_audio_apps"),

  sendRecorderCommand: (command: RecorderCommand) =>
    invoke<void>("send_recorder_command", { command }),

  setCaptureTarget: (target: CaptureTarget) =>
    invoke<void>("set_capture_target", { target }),

  saveClipNow: () => invoke<void>("save_clip_now"),

  toggleSessionNow: () => invoke<void>("toggle_session_now"),

  addBookmarkNow: (label?: string | null) =>
    invoke<void>("add_bookmark_now", { label: label ?? null }),

  toggleMicMuteNow: () => invoke<void>("toggle_mic_mute_now"),

  togglePrivacyModeNow: () => invoke<void>("toggle_privacy_mode_now"),

  playTestSound: (kind: SoundNotificationKind) =>
    invoke<void>("play_test_sound", { kind }),

  listClips: (filter?: GalleryFilter | null) =>
    invoke<ClipMetadata[]>("list_clips", { filter: filter ?? null }),

  toggleClipFavorite: (videoPath: string) =>
    invoke<ClipMetadata>("toggle_clip_favorite", { videoPath }),

  renameClip: (videoPath: string, newTitle: string) =>
    invoke<ClipMetadata>("rename_clip", { videoPath, newTitle }),

  deleteClip: (videoPath: string) =>
    invoke<string>("delete_clip", { videoPath }),

  restoreTrashEntry: (trashId: string) =>
    invoke<void>("restore_trash_entry", { trashId }),

  emptyClipTrashNow: () =>
    invoke<[number, number]>("empty_clip_trash_now"),

  runStorageCleanupNow: () =>
    invoke<[number, number]>("run_storage_cleanup_now"),

  prepareEditorMedia: (videoPath: string, buckets?: number) =>
    invoke<PreparedEditorMedia>("prepare_editor_media", {
      videoPath,
      buckets: buckets ?? 180,
    }),

  ensureClipThumbnail: (videoPath: string, timestampSec?: number) =>
    invoke<string>("ensure_clip_thumbnail", {
      videoPath,
      timestampSec: timestampSec ?? null,
    }),

  captureFramePng: (req: FrameScreenshotRequest) =>
    invoke<string>("capture_frame_png", { req }),

  fastTrimClip: (req: TrimRequest) =>
    invoke<string>("fast_trim_clip", { req }),

  fastTrimClipCopy: (req: TrimRequest) =>
    invoke<string>("fast_trim_clip_copy", { req }),

  replaceClipFastTrim: (req: TrimRequest) =>
    invoke<ReplacedClipResult>("replace_clip_fast_trim", { req }),

  undoClipReplace: (trashId: string, newVideoPath: string) =>
    invoke<ClipMetadata>("undo_clip_replace", { trashId, newVideoPath }),

  ensureEditorPlaybackProxy: (videoPath: string, forceTranscode = false) =>
    invoke<string>("ensure_editor_playback_proxy", {
      videoPath,
      forceTranscode,
    }),

  compressClipForDiscord: (req: DiscordCompressRequest, durationSec: number) =>
    invoke<string>("compress_clip_for_discord", { req, durationSec }),

  estimateDiscordExportSize: (args: {
    preset: DiscordPreset;
    durationSec: number;
    width: number;
    height: number;
    hasAudio: boolean;
  }) => invoke<ExportSizeEstimate>("estimate_discord_export_size", args),

  exportAdvancedClip: (req: AdvancedExportRequest) =>
    invoke<string>("export_advanced_clip", { req }),

  exportAdvancedClipCopy: (req: AdvancedExportRequest) =>
    invoke<string>("export_advanced_clip_copy", { req }),

  replaceClipAdvanced: (req: AdvancedExportRequest) =>
    invoke<ReplacedClipResult>("replace_clip_advanced", { req }),

  copyClipToClipboard: (path: string) =>
    invoke<void>("copy_clip_to_clipboard", { path }),

  sendToDiscordWebhook: (
    webhookUrl: string,
    filePath: string,
    content?: string | null
  ) =>
    invoke<void>("send_to_discord_webhook", {
      webhookUrl,
      filePath,
      content: content ?? null,
    }),

  openClipsFolder: () => invoke<void>("open_clips_folder"),

  revealClipInExplorer: (path: string) =>
    invoke<void>("reveal_clip_in_explorer", { path }),

  getEditorCacheStats: () =>
    invoke<EditorCacheStats>("get_editor_cache_stats"),

  clearEditorCacheNow: () =>
    invoke<[number, number]>("clear_editor_cache_now"),

  pickAudioFile: () => invoke<string | null>("pick_audio_file"),

  getSupportedCodecs: () => invoke<VideoCodec[]>("get_supported_codecs"),

  pollLinuxMicLevel: () => invoke<number>("poll_linux_mic_level"),

  checkForUpdates: () => invoke<UpdateInfo>("check_for_updates"),

  downloadAndInstallUpdate: (
    downloadUrl: string,
    installerName?: string | null
  ) =>
    invoke<void>("download_and_install_update", {
      downloadUrl,
      installerName: installerName ?? null,
    }),
};
