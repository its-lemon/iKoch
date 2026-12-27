import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ClipboardCopy,
  Copy,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  api,
  hasMediaServerBaseUrl,
  initMediaServerBaseUrl,
  toMediaUrl,
} from "../api";

const IS_LINUX =
  typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent);
import type {
  AppLanguage,
  AppSettings,
  ClipMetadata,
  DiscordPreset,
  ExportSizeEstimate,
  PreparedEditorMedia,
  ReplacedClipResult,
  SegmentRange,
  TrackKind,
  TrackMixSpec,
  TrackWaveform,
} from "../types";
import { useI18n } from "../i18n";
import {
  deriveExportPath,
  formatBytes,
  formatTimePrecise,
  localizeClipTitle,
  localizeGameName,
  trackDisplayName,
  trackKindKey,
} from "../utils/format";
import { sliderFillStyle } from "./AccentSlider";
import { TimelinePanel } from "./TimelinePanel";

// Mixer sliders use half the track for 0–100% and the other half for 100–500% boost,
// so normal levels are easy to set precisely.
function volumeToMixerSlider(volume: number): number {
  const v = Math.max(0, Math.min(5, volume));
  return v <= 1 ? Math.round(v * 100) : Math.round(100 + ((v - 1) / 4) * 100);
}

function mixerSliderToVolume(pos: number): number {
  const p = Math.max(0, Math.min(200, pos));
  return p <= 100 ? p / 100 : 1 + ((p - 100) / 100) * 4;
}

interface EditorViewProps {
  clip: ClipMetadata | null;
  settings: AppSettings;
  onBackToLibrary: () => void;
  onClipCreatedOrUpdated: (
    updatedClip?: ClipMetadata,
    oldFilePath?: string
  ) => Promise<void>;
  onOpenFolder: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onNotify: (
    title: string,
    message: string,
    variant?: "success" | "error" | "info",
    action?: { label: string; onClick: () => void }
  ) => void;
}

interface TrackMixState {
  kind: TrackKind;
  label: string;
  volume: number; // 0.0 .. 5.0
  muted: boolean;
}

interface EditHistoryState {
  segments: SegmentRange[];
  playbackSpeed: number;
  fadeInSec: number;
  fadeOutSec: number;
}

function resolveTrackDefaults(
  kind: TrackKind,
  rawLabel: string,
  settings: AppSettings | null
): { volume: number; muted: boolean } {
  const applySettings = settings?.audio.apply_volumes_to_editor ?? true;
  if (!applySettings || !settings) {
    return { volume: 1, muted: false };
  }

  let volume = 1.0;
  let muted = false;
  if (kind === "audio_game") {
    volume = settings.audio.game_volume;
    muted = settings.audio.game_muted;
  } else if (kind === "audio_mic") {
    volume = settings.audio.mic_volume;
    muted = settings.audio.mic_muted;
  } else if (kind === "audio_secondary") {
    volume = settings.audio.secondary_volume;
    muted = settings.audio.secondary_muted;
  } else if (typeof kind === "object" && "audio_app" in kind) {
    const slots = settings.audio.app_audio_slots ?? [];
    const labelLower = rawLabel.trim().toLowerCase();
    const matched =
      slots.find((s) => s.label.trim().toLowerCase() === labelLower) ??
      slots[kind.audio_app];
    if (matched) {
      volume = matched.volume;
      muted = matched.muted;
    }
  }
  return {
    volume: Math.min(5, Math.max(0, volume)),
    muted,
  };
}

function defaultMixList(
  waveforms: TrackWaveform[],
  lang: AppLanguage,
  settings: AppSettings | null
): TrackMixState[] {
  const stems = waveforms.filter((w) => w.kind !== "audio_mixed");
  const active = stems.length > 0 ? stems : waveforms;

  return active.map((w) => {
    const defaults = resolveTrackDefaults(w.kind, w.label, settings);
    return {
      kind: w.kind,
      label: trackDisplayName(w.kind, w.label, lang),
      volume: defaults.volume,
      muted: defaults.muted,
    };
  });
}

export function EditorView({
  clip,
  settings,
  onBackToLibrary,
  onClipCreatedOrUpdated,
  onOpenFolder,
  onSaveSettings,
  onNotify,
}: EditorViewProps) {
  const { t, lang } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const langRef = useRef(lang);
  langRef.current = lang;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const masterVolumeRef = useRef(1);
  const mixerRef = useRef<HTMLDivElement | null>(null);
  const playerWrapperRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stemNodesRef = useRef<
    Map<
      string,
      {
        audio: HTMLAudioElement;
        gain: GainNode | null;
        source: MediaElementAudioSourceNode | null;
      }
    >
  >(new Map());

  const [prepared, setPrepared] = useState<PreparedEditorMedia | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaUrlReady, setMediaUrlReady] = useState(
    !IS_LINUX || hasMediaServerBaseUrl()
  );
  const [stemsReady, setStemsReady] = useState(false);
  const stemsReadyRef = useRef(false);
  stemsReadyRef.current = stemsReady;
  const videoAudioFallbackRef = useRef(false);
  const stallGuardRef = useRef({ lastTime: 0, since: 0, stalled: false });
  const recoverAttemptsRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [masterVolume, setMasterVolume] = useState(1);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [durationSec, setDurationSec] = useState(1);

  const [segments, setSegments] = useState<SegmentRange[]>([]);
  const [selectedSegmentIdx, setSelectedSegmentIdx] = useState(0);

  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [fadeInSec, setFadeInSec] = useState(0);
  const [fadeOutSec, setFadeOutSec] = useState(0);

  const [isReplacing, setIsReplacing] = useState(false);
  const [mediaReloadNonce, setMediaReloadNonce] = useState(0);
  const [saveChoiceModal, setSaveChoiceModal] = useState<
    "trim" | "advanced" | "trimLimit" | null
  >(null);
  const [trimLimitInput, setTrimLimitInput] = useState(() =>
    settings.editor_trim_limit_mb ? String(settings.editor_trim_limit_mb) : ""
  );
  const trimLimitTouchedRef = useRef(false);
  const [trimExportEstimate, setTrimExportEstimate] =
    useState<ExportSizeEstimate | null>(null);
  const [playbackProxyPath, setPlaybackProxyPath] = useState<string | null>(
    null
  );
  const playbackProxyRequestedRef = useRef(false);
  const playbackProxyTranscodeRef = useRef(false);
  const proxySwitchSeekRef = useRef<number | null>(null);

  const [undoStack, setUndoStack] = useState<EditHistoryState[]>([]);
  const [redoStack, setRedoStack] = useState<EditHistoryState[]>([]);

  const [trackMix, setTrackMix] = useState<TrackMixState[]>([]);

  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [busyElapsedSec, setBusyElapsedSec] = useState(0);
  const [lastOutputPath, setLastOutputPath] = useState<string | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!mixerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mixerRef.current && !mixerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMixerOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mixerOpen]);

  const toggleFullscreen = useCallback(async () => {
    const el = playerWrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const currentSnapshot = useCallback(
    (): EditHistoryState => ({
      segments: segments.map((s) => ({ ...s })),
      playbackSpeed,
      fadeInSec,
      fadeOutSec,
    }),
    [fadeInSec, fadeOutSec, playbackSpeed, segments]
  );

  const pushUndoSnapshot = useCallback(() => {
    const snap = currentSnapshot();
    setUndoStack((prev) => [...prev.slice(-49), snap]);
    setRedoStack([]);
  }, [currentSnapshot]);

  const applyHistorySnapshot = useCallback((snap: EditHistoryState) => {
    setSegments(snap.segments.map((s) => ({ ...s })));
    setPlaybackSpeed(snap.playbackSpeed);
    setFadeInSec(snap.fadeInSec);
    setFadeOutSec(snap.fadeOutSec);
    setSelectedSegmentIdx((idx) =>
      Math.min(idx, Math.max(0, snap.segments.length - 1))
    );
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const cur = currentSnapshot();
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-49), cur]);
    applyHistorySnapshot(prev);
  }, [applyHistorySnapshot, currentSnapshot, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const cur = currentSnapshot();
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-49), cur]);
    applyHistorySnapshot(next);
  }, [applyHistorySnapshot, currentSnapshot, redoStack]);

  // Track elapsed time cleanly while FFmpeg runs an export.
  useEffect(() => {
    if (!busyTask) {
      setBusyElapsedSec(0);
      return;
    }
    const started = performance.now();
    const id = window.setInterval(() => {
      setBusyElapsedSec((performance.now() - started) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [busyTask]);

  const cleanupStemAudio = useCallback(() => {
    for (const node of stemNodesRef.current.values()) {
      node.audio.pause();
      node.audio.removeAttribute("src");
      try {
        node.source?.disconnect();
        node.gain?.disconnect();
      } catch {
        // Ignore disconnected nodes
      }
    }
    stemNodesRef.current.clear();
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    stemsReadyRef.current = false;
    setStemsReady(false);
  }, []);

  const releaseVideoDecoder = useCallback(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
    }
  }, []);

  const requestPlaybackProxy = useCallback(
    (sourcePath: string, forceTranscode = false) => {
      if (!sourcePath) return;
      if (forceTranscode) {
        if (playbackProxyTranscodeRef.current) return;
        playbackProxyTranscodeRef.current = true;
      } else if (playbackProxyRequestedRef.current) {
        return;
      }
      playbackProxyRequestedRef.current = true;
      const seekPos =
        proxySwitchSeekRef.current ?? videoRef.current?.currentTime ?? 0;
      proxySwitchSeekRef.current = seekPos > 0.05 ? seekPos : null;
      api
        .ensureEditorPlaybackProxy(sourcePath, forceTranscode)
        .then((proxyPath) => {
          setPlaybackProxyPath(proxyPath);
        })
        .catch((err) => {
          console.warn("Editor playback proxy failed:", err);
          if (!forceTranscode) {
            playbackProxyRequestedRef.current = false;
          }
        });
    },
    []
  );

  // Imported clips can use codecs/containers WebView2/WebKitGTK cannot play directly
  // (HEVC/AV1, 10-bit, non-faststart MP4): fall back to a cached H.264 faststart copy,
  // and if that still has no picture, to a full H.264 transcode.
  useEffect(() => {
    if (!clip || isReplacing || !prepared) return;
    if (!playbackProxyPath) {
      const codec = prepared.probed.video_codec?.trim().toLowerCase() || "";
      if (codec && !["h264", "avc", "avc1"].includes(codec)) {
        requestPlaybackProxy(clip.file_path);
        return;
      }
    }
    const timer = window.setTimeout(() => {
      const vid = videoRef.current;
      if (!vid) return;
      const noPicture =
        vid.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        vid.videoWidth === 0 ||
        (vid.error !== null && vid.error.code >= 3);
      if (!noPicture) return;
      if (!playbackProxyPath) {
        requestPlaybackProxy(clip.file_path);
      } else if (!playbackProxyTranscodeRef.current) {
        requestPlaybackProxy(clip.file_path, true);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [
    clip,
    prepared,
    playbackProxyPath,
    isReplacing,
    requestPlaybackProxy,
  ]);

  // Load clip metadata & prepare FFmpeg stems + waveforms when clip switches or replace finishes.
  useEffect(() => {
    cleanupStemAudio();
    videoAudioFallbackRef.current = false;
    recoverAttemptsRef.current = 0;
    setPrepared(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setLastOutputPath(null);
    setMasterVolume(1);
    setMixerOpen(false);
    setPlaybackSpeed(1);
    setFadeInSec(0);
    setFadeOutSec(0);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedSegmentIdx(0);
    setTrackMix([]);
    setSaveChoiceModal(null);
    setTrimExportEstimate(null);
    setPlaybackProxyPath(null);
    playbackProxyRequestedRef.current = false;
    playbackProxyTranscodeRef.current = false;
    proxySwitchSeekRef.current = null;

    if (!clip || isReplacing) {
      return;
    }

    const initialDur = Math.max(clip.duration_sec || 1, 0.2);
    setDurationSec(initialDur);
    setSegments([{ start_sec: 0, end_sec: Number(initialDur.toFixed(2)) }]);

    let cancelled = false;
    setLoadingMedia(true);

    const mediaServerReady = initMediaServerBaseUrl();
    mediaServerReady.then((url) => {
      // Linux plays through the loopback server; rendering <video> with asset:// first
      // makes WebKitGTK raise code=4/NotSupportedError before the URL is known.
      if (url && !cancelled) setMediaUrlReady(true);
    });
    api
      .prepareEditorMedia(clip.file_path, 180)
      .then(async (res) => {
        if (cancelled) return;
        await mediaServerReady;
        if (cancelled) return;
        setPrepared(res);
        const exactDur = Math.max(
          res.probed.duration_sec || clip.duration_sec || 1,
          0.2
        );
        setDurationSec(exactDur);
        setSegments([{ start_sec: 0, end_sec: Number(exactDur.toFixed(2)) }]);
        setTrackMix(
          defaultMixList(res.waveforms, langRef.current, settingsRef.current)
        );

        const stems = res.waveforms.filter((w) => w.kind !== "audio_mixed");
        const playable = stems.length > 0 ? stems : res.waveforms;
        if (playable.length === 0) return;

        try {
          cleanupStemAudio();
          if (cancelled) return;
          let ctx: AudioContext | null = null;
          if (!IS_LINUX) {
            const Ctx =
              window.AudioContext ||
              (
                window as unknown as {
                  webkitAudioContext: typeof AudioContext;
                }
              ).webkitAudioContext;
            ctx = new Ctx();
            audioCtxRef.current = ctx;
          }

          const readyPromises: Promise<void>[] = [];
          for (const wf of playable) {
            const audio = new Audio();
            if (!IS_LINUX) {
              audio.crossOrigin = "anonymous";
            }
            audio.preload = "auto";

            const readyP = new Promise<void>((resolve) => {
              const done = () => {
                audio.removeEventListener("canplay", done);
                audio.removeEventListener("loadeddata", done);
                audio.removeEventListener("error", done);
                resolve();
              };
              audio.addEventListener("canplay", done);
              audio.addEventListener("loadeddata", done);
              audio.addEventListener("error", done);
              window.setTimeout(done, 1500);
            });
            readyPromises.push(readyP);

            audio.src = toMediaUrl(wf.stem_audio_path);
            if (ctx) {
              const source = ctx.createMediaElementSource(audio);
              const gain = ctx.createGain();
              gain.gain.value = 1.0;
              source.connect(gain);
              gain.connect(ctx.destination);
              stemNodesRef.current.set(trackKindKey(wf.kind), {
                audio,
                gain,
                source,
              });
            } else {
              stemNodesRef.current.set(trackKindKey(wf.kind), {
                audio,
                gain: null,
                source: null,
              });
            }
          }

          await Promise.all(readyPromises);
          if (cancelled) {
            cleanupStemAudio();
            return;
          }

          const stemNodes = [...stemNodesRef.current.values()];
          if (
            stemNodes.length > 0 &&
            stemNodes.every((node) => node.audio.error !== null)
          ) {
            // Every extracted stem failed to load (missing cache file /
            // unsupported codec). Keep the MP4's own audio audible instead
            // of muting the video into silence.
            cleanupStemAudio();
            if (videoRef.current && !videoRef.current.paused) {
              videoRef.current.muted = false;
            }
            return;
          }

          stemsReadyRef.current = true;
          setStemsReady(true);
          const vid = videoRef.current;
          if (vid && !vid.paused) {
            await syncPlayAllStems(vid.currentTime, vid.playbackRate);
          }
        } catch {
          stemsReadyRef.current = false;
          setStemsReady(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onNotify(
            tRef.current.editor.mediaProbeWarning,
            String(err),
            "error"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMedia(false);
      });

    return () => {
      cancelled = true;
      cleanupStemAudio();
      releaseVideoDecoder();
    };
  }, [cleanupStemAudio, releaseVideoDecoder, clip?.file_path, mediaReloadNonce, isReplacing]);

  // Apply live track volume (0..500%) & mute + masterVolume to Web Audio GainNodes (Windows)
  // or directly to stem <audio> elements (Linux, where WebKitGTK skips AudioContext).
  useEffect(() => {
    masterVolumeRef.current = masterVolume;
    for (const mix of trackMix) {
      const node = stemNodesRef.current.get(trackKindKey(mix.kind));
      if (node) {
        if (node.gain) {
          node.gain.gain.value = mix.muted
            ? 0
            : Math.min(5, Math.max(0, mix.volume)) * masterVolume;
        } else {
          node.audio.muted = mix.muted;
          node.audio.volume = mix.muted
            ? 0
            : Math.min(1, Math.max(0, mix.volume * masterVolume));
        }
      }
    }
    if (videoRef.current) {
      const useStemAudio = stemsReady && !videoAudioFallbackRef.current;
      videoRef.current.muted = useStemAudio;
      if (!useStemAudio) {
        videoRef.current.volume = Math.min(1, Math.max(0, masterVolume));
      }
    }
  }, [masterVolume, stemsReady, trackMix, mediaReloadNonce]);

  // Sync playbackRate across <video> and all stem <audio> elements.
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
    for (const node of stemNodesRef.current.values()) {
      node.audio.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, mediaReloadNonce]);

  // Force the remounted <video> element to initialize and paint its first frame after clip switch/replace.
  useEffect(() => {
    if (isReplacing || !clip) return;
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackSpeed;
    vid.muted = stemsReady && !videoAudioFallbackRef.current;
    if (vid.networkState === HTMLMediaElement.NETWORK_EMPTY) {
      vid.load();
    }
  }, [clip?.id, clip?.file_path, mediaReloadNonce, isReplacing]);

  // Seek the video and every stem to the same position.
  const seekAll = useCallback(
    (sec: number) => {
      const clamped = Math.min(Math.max(0, sec), durationSec);
      setCurrentTime(clamped);
      if (videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
      for (const node of stemNodesRef.current.values()) {
        if (node.audio.readyState < HTMLMediaElement.HAVE_METADATA) continue;
        try {
          node.audio.currentTime = clamped;
        } catch {
          // Seek on a still-loading stem throws InvalidStateError; ignore it,
          // the next timeupdate re-syncs the audio.
        }
      }
    },
    [durationSec]
  );

  const pauseAllStems = useCallback(() => {
    for (const node of stemNodesRef.current.values()) {
      node.audio.pause();
    }
  }, []);

  const syncPlayAllStems = useCallback(
    async (timeSec: number, rate: number) => {
      if (!stemsReadyRef.current) return false;
      const nodes = [...stemNodesRef.current.values()];
      if (nodes.length === 0) return false;
      if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume().catch(() => {});
      }
      const results = await Promise.all(
        nodes.map(async (node) => {
          if (
            node.audio.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            Math.abs(node.audio.currentTime - timeSec) > 0.22
          ) {
            node.audio.currentTime = timeSec;
          }
          node.audio.playbackRate = rate;
          try {
            await node.audio.play();
            return !node.audio.paused;
          } catch {
            return false;
          }
        })
      );
      if (!results.some(Boolean)) {
        // Never leave the video muted when the Web Audio stems could not
        // start (autoplay policy, missing/blocked stem file). Fall back to
        // the MP4's own audio so the first editor open is not silent.
        videoAudioFallbackRef.current = true;
        const vid = videoRef.current;
        if (vid) {
          vid.muted = false;
          vid.volume = Math.min(1, Math.max(0, masterVolumeRef.current));
        }
        return false;
      }
      videoAudioFallbackRef.current = false;
      if (videoRef.current) {
        videoRef.current.muted = true;
      }
      return true;
    },
    []
  );

  // Reload the <video> element at the current position. WebKitGTK can wedge the
  // loopback HTTP pipeline mid-playback (frozen frame, later `play()` rejecting
  // with AbortError); a reload is the only reliable way to revive it.
  const kickVideoPipeline = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid || !vid.getAttribute("src")) return;
    const lastPos =
      Number.isFinite(vid.duration) && vid.duration > 0
        ? Math.max(0, vid.duration - 0.2)
        : Number.POSITIVE_INFINITY;
    const pos = Math.min(Math.max(0, vid.currentTime), lastPos);
    try {
      vid.load();
    } catch {
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        vid.removeEventListener("loadedmetadata", done);
        vid.removeEventListener("canplay", done);
        resolve();
      };
      vid.addEventListener("loadedmetadata", done);
      vid.addEventListener("canplay", done);
      window.setTimeout(done, 2500);
    });
    try {
      vid.currentTime = pos;
      await vid.play();
    } catch {
      return;
    }
    await syncPlayAllStems(vid.currentTime, vid.playbackRate);
    setIsPlaying(true);
  }, [syncPlayAllStems]);

  // Playhead RAF loop + A/V stall watchdog: if the picture stops advancing while
  // the element reports "playing" (decoder/buffer stall), pause the stem audio so
  // sound never runs ahead of a frozen frame, then try to revive the pipeline.
  useEffect(() => {
    if (!isPlaying) return;
    const guard = stallGuardRef.current;
    guard.lastTime = videoRef.current?.currentTime ?? 0;
    guard.since = performance.now();
    guard.stalled = false;
    let rafId = 0;
    let lastUiPush = 0;
    const uiPushMs = IS_LINUX ? 80 : 48;
    const tick = () => {
      const vid = videoRef.current;
      if (vid && !vid.paused) {
        const now = performance.now();
        // The whole editor is one large component; pushing the playhead into
        // React state at 60 Hz made playback stutter on slower GPUs. Linux
        // WebKitGTK is happier with ~12 Hz UI updates; the video itself stays smooth.
        if (now - lastUiPush >= uiPushMs) {
          lastUiPush = now;
          setCurrentTime(vid.currentTime);
        }
        if (Math.abs(vid.currentTime - guard.lastTime) > 0.02) {
          guard.lastTime = vid.currentTime;
          guard.since = now;
          if (guard.stalled) {
            guard.stalled = false;
            void syncPlayAllStems(vid.currentTime, vid.playbackRate);
          }
        } else if (!guard.stalled && now - guard.since > 1200) {
          guard.stalled = true;
          guard.since = now;
          pauseAllStems();
          if (recoverAttemptsRef.current < 6) {
            recoverAttemptsRef.current += 1;
            void kickVideoPipeline();
          }
        }
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, mediaReloadNonce, kickVideoPipeline, pauseAllStems, syncPlayAllStems]);

  const togglePlay = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid) return;

    if (vid.paused) {
      const useStems = stemsReadyRef.current && !videoAudioFallbackRef.current;
      vid.muted = useStems;
      if (!useStems) {
        vid.volume = masterVolume;
      }
      const sorted = [...segments].sort((a, b) => a.start_sec - b.start_sec);
      if (sorted.length > 0) {
        const insideAny = sorted.some(
          (s) =>
            vid.currentTime >= s.start_sec && vid.currentTime < s.end_sec - 0.04
        );
        if (!insideAny) {
          seekAll(sorted[0].start_sec);
        }
      }
      try {
        if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
          void audioCtxRef.current.resume().catch(() => {});
        }
        await vid.play();
        await syncPlayAllStems(vid.currentTime, playbackSpeed);
        setIsPlaying(true);
      } catch (err) {
        // WebKitGTK aborts play() while the pipeline is settling after a
        // seek/load, or after it wedged on the loopback HTTP stream. Recover
        // quietly instead of showing a scary playback error.
        if ((err as DOMException)?.name === "AbortError") {
          void kickVideoPipeline();
          return;
        }
        onNotify(t.editor.playErrorTitle, String(err), "error");
      }
    } else {
      vid.pause();
      pauseAllStems();
      setIsPlaying(false);
    }
  }, [
    kickVideoPipeline,
    onNotify,
    pauseAllStems,
    playbackSpeed,
    seekAll,
    segments,
    syncPlayAllStems,
    t.editor.playErrorTitle,
  ]);

  const handleSplitAtPlayhead = useCallback(() => {
    const tSec = Number(currentTime.toFixed(2));
    const targetIdx = segments.findIndex(
      (s) => tSec > s.start_sec + 0.15 && tSec < s.end_sec - 0.15
    );
    if (targetIdx === -1) {
      onNotify(t.editor.cannotSplitTitle, t.editor.cannotSplitMsg, "info");
      return;
    }
    pushUndoSnapshot();
    const seg = segments[targetIdx];
    const left: SegmentRange = { start_sec: seg.start_sec, end_sec: tSec };
    const right: SegmentRange = { start_sec: tSec, end_sec: seg.end_sec };
    const next = [
      ...segments.slice(0, targetIdx),
      left,
      right,
      ...segments.slice(targetIdx + 1),
    ];
    setSegments(next);
    setSelectedSegmentIdx(targetIdx + 1);
  }, [
    currentTime,
    onNotify,
    pushUndoSnapshot,
    segments,
    t.editor.cannotSplitMsg,
    t.editor.cannotSplitTitle,
  ]);

  const handleDeleteSelectedSegment = useCallback(() => {
    if (segments.length <= 1) {
      onNotify(
        t.editor.cannotDeleteLastTitle,
        t.editor.cannotDeleteLastMsg,
        "info"
      );
      return;
    }
    pushUndoSnapshot();
    const idxToDelete = Math.min(selectedSegmentIdx, segments.length - 1);
    const next = segments.filter((_, i) => i !== idxToDelete);
    setSegments(next);
    setSelectedSegmentIdx(Math.max(0, idxToDelete - 1));
  }, [
    onNotify,
    pushUndoSnapshot,
    segments,
    selectedSegmentIdx,
    t.editor.cannotDeleteLastMsg,
    t.editor.cannotDeleteLastTitle,
  ]);

  // Keyboard shortcuts: Space = Play/Pause, F = Fullscreen, S = Split, Del/Backspace = Remove segment, Ctrl+Z/Y = Undo/Redo, ←/→ = Seek
  useEffect(() => {
    if (!clip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (e.code === "KeyZ" && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (
          e.code === "KeyY" ||
          (e.code === "KeyZ" && e.shiftKey)
        ) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }

      if (e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === "KeyF") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.code === "KeyS") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        handleDeleteSelectedSegment();
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        const step = e.shiftKey ? 1 / 30 : 1;
        seekAll((videoRef.current?.currentTime ?? currentTime) - step);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 1 / 30 : 1;
        seekAll((videoRef.current?.currentTime ?? currentTime) + step);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    clip,
    currentTime,
    handleDeleteSelectedSegment,
    handleRedo,
    handleSplitAtPlayhead,
    handleUndo,
    seekAll,
    toggleFullscreen,
    togglePlay,
  ]);

  const handleVideoTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const t = vid.currentTime;
    setCurrentTime(t);

    if (
      stemsReadyRef.current &&
      !videoAudioFallbackRef.current &&
      !vid.paused
    ) {
      vid.muted = true;
      for (const node of stemNodesRef.current.values()) {
        const stem = node.audio;
        if (stem.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) continue;
        if (Math.abs(stem.currentTime - t) > 0.45) {
          stem.currentTime = t;
        }
        // `waiting`/`stalled` pause the stems and no later `playing` event is
        // guaranteed, which used to leave the editor silent. While the picture
        // keeps advancing, make sure every stem is actually running.
        if (stem.paused) {
          void stem.play().catch(() => {});
        }
      }
    }

    if (!vid.paused && segments.length > 0) {
      const sorted = [...segments].sort((a, b) => a.start_sec - b.start_sec);
      const currentSegIdx = sorted.findIndex(
        (s) => t >= s.start_sec - 0.05 && t <= s.end_sec
      );
      if (currentSegIdx === -1) {
        const nextSeg = sorted.find((s) => s.start_sec > t);
        if (nextSeg) {
          seekAll(nextSeg.start_sec);
        } else {
          vid.pause();
          pauseAllStems();
          setIsPlaying(false);
        }
      } else if (t >= sorted[currentSegIdx].end_sec - 0.03) {
        const nextSeg = sorted[currentSegIdx + 1];
        if (nextSeg) {
          seekAll(nextSeg.start_sec);
        } else {
          vid.pause();
          pauseAllStems();
          setIsPlaying(false);
        }
      }
    }
  };

  const totalKeptDurationSec = useMemo(() => {
    const raw = segments.reduce(
      (sum, s) => sum + Math.max(0, s.end_sec - s.start_sec),
      0
    );
    return Math.max(0.05, raw / Math.max(0.25, playbackSpeed));
  }, [segments, playbackSpeed]);

  const trimLimitMb = useMemo(() => {
    const parsed = Number(trimLimitInput.replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 1
      ? Math.min(500, parsed)
      : null;
  }, [trimLimitInput]);

  useEffect(() => {
    if (!trimLimitTouchedRef.current) return;
    const timer = window.setTimeout(() => {
      const next: AppSettings = {
        ...settingsRef.current,
        editor_trim_limit_mb: trimLimitMb ? Math.round(trimLimitMb) : null,
      };
      void onSaveSettings(next).catch(() => {
        // Keep the local value even if saving failed transiently.
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [trimLimitMb, onSaveSettings]);

  const hasAudioForExport = useMemo(() => {
    if (!prepared || prepared.probed.audio_streams.length === 0) return false;
    if (trackMix.length === 0) return true;
    return trackMix.some(
      (tr) =>
        !tr.muted &&
        Math.min(5, Math.max(0, tr.volume * masterVolume)) > 0.001
    );
  }, [prepared, trackMix, masterVolume]);

  useEffect(() => {
    const width = prepared?.probed.width || clip?.width || 0;
    const height = prepared?.probed.height || clip?.height || 0;
    if (!trimLimitMb || width <= 0 || height <= 0) {
      setTrimExportEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .estimateDiscordExportSize({
          preset: { preset: "custom_mb", size_mb: trimLimitMb },
          durationSec: totalKeptDurationSec,
          width,
          height,
          hasAudio: hasAudioForExport,
        })
        .then((est) => {
          if (!cancelled) setTrimExportEstimate(est);
        })
        .catch(() => {
          if (!cancelled) setTrimExportEstimate(null);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    trimLimitMb,
    clip?.width,
    clip?.height,
    prepared?.probed.width,
    prepared?.probed.height,
    totalKeptDurationSec,
    hasAudioForExport,
  ]);

  const liveLevelForTrack = (kind: TrackKind, volume: number, muted: boolean) => {
    if (muted || !prepared) return 0;
    const key = trackKindKey(kind);
    const wf = prepared.waveforms.find((w) => trackKindKey(w.kind) === key);
    if (!wf || wf.peaks.length === 0) return 0;
    const frac = Math.min(0.999, Math.max(0, currentTime / Math.max(durationSec, 0.1)));
    const idx = Math.floor(frac * wf.peaks.length);
    const raw = wf.peaks[idx] ?? 0;
    return Math.min(100, Math.round(raw * volume * 100));
  };

  const resetMixerToAudioSettings = () => {
    setMasterVolume(1);
    setTrackMix((prev) =>
      prev.map((tr) => ({
        ...tr,
        ...resolveTrackDefaults(tr.kind, tr.label, settingsRef.current),
      }))
    );
  };

  if (!clip) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <Film className="mb-3 h-12 w-12 text-slate-600" />
        <h2 className="text-base font-bold text-white">
          {t.editor.emptyTitle}
        </h2>
        <p className="mt-1 max-w-sm text-xs text-slate-400">
          {t.editor.emptyDesc}
        </p>
        <button
          type="button"
          onClick={onBackToLibrary}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
        >
          <ArrowLeft className="h-4 w-4" />
          {t.editor.goToLibrary}
        </button>
      </div>
    );
  }

  const gameTrack = trackMix.find((tr) => tr.kind === "audio_game");
  const micTrack = trackMix.find((tr) => tr.kind === "audio_mic");

  const toTrackMixSpec = (): TrackMixSpec[] =>
    trackMix.map((tr) => {
      const effectiveVol = tr.muted
        ? 0
        : Math.min(5, Math.max(0, tr.volume * masterVolume));
      return {
        kind: tr.kind,
        volume: effectiveVol,
        muted: tr.muted || effectiveVol <= 0.001,
      };
    });

  const releaseMediaHandlesForReplace = async () => {
    setIsPlaying(false);
    setIsReplacing(true);
    const ctxToClose = audioCtxRef.current;
    audioCtxRef.current = null;
    for (const node of stemNodesRef.current.values()) {
      node.audio.pause();
      node.audio.removeAttribute("src");
      try {
        node.source?.disconnect();
        node.gain?.disconnect();
      } catch {
        // Ignore disconnected nodes
      }
    }
    stemNodesRef.current.clear();
    setStemsReady(false);
    if (ctxToClose) {
      await ctxToClose.close().catch(() => {});
    }
    if (videoRef.current) {
      videoRef.current.pause();
    }
    await new Promise((r) => window.setTimeout(r, 120));
  };

  const notifyReplaceResult = (
    title: string,
    newPath: string,
    replaced: ReplacedClipResult | undefined
  ) => {
    const trashId = replaced?.trash_id;
    if (!trashId) {
      onNotify(title, newPath, "success");
      return;
    }
    onNotify(title, newPath, "success", {
      label: t.library.undoDelete,
      onClick: () => {
        void (async () => {
          try {
            const restored = await api.undoClipReplace(trashId, newPath);
            await onClipCreatedOrUpdated(restored, newPath);
            setLastOutputPath(null);
            setPlaybackProxyPath(null);
            playbackProxyRequestedRef.current = false;
            playbackProxyTranscodeRef.current = false;
            setMediaReloadNonce((n) => n + 1);
            onNotify(t.library.restoredTitle, restored.file_path, "success");
          } catch (err) {
            onNotify(t.library.restoreError, String(err), "error");
          }
        })();
      },
    });
  };

  const handleFastTrim = async (mode: "replace" | "new" | "copy") => {
    const replaceOriginal = mode === "replace";
    const sorted = [...segments].sort((a, b) => a.start_sec - b.start_sec);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (!first || !last) return;
    setSaveChoiceModal(null);
    setBusyTask(
      replaceOriginal ? t.editor.busyReplacing : t.editor.busyLosslessTrim
    );
    try {
      const hasCustomMixer =
        Math.abs(masterVolume - 1.0) > 0.02 ||
        trackMix.some(
          (tr) => tr.muted || Math.abs(tr.volume - 1.0) > 0.02
        );
      const req = {
        clip_id: clip.id,
        source_path: clip.file_path,
        output_path: deriveExportPath(
          clip.file_path,
          "trim",
          "mp4",
          clip.game_name,
          settings.storage.output_dir
        ),
        start_sec: first.start_sec,
        end_sec: last.end_sec,
        segments: sorted.map((s) => ({
          start_sec: s.start_sec,
          end_sec: s.end_sec,
        })),
        audio_mode: (hasCustomMixer
          ? "mix_to_single_track"
          : "keep_separate_tracks") as "mix_to_single_track" | "keep_separate_tracks",
        game_volume:
          gameTrack && !gameTrack.muted
            ? Math.min(5, Math.max(0, gameTrack.volume * masterVolume))
            : 0,
        mic_volume:
          micTrack && !micTrack.muted
            ? Math.min(5, Math.max(0, micTrack.volume * masterVolume))
            : 0,
        track_mix: toTrackMixSpec(),
      };
      let outPath: string;
      let replacedClip: ClipMetadata | undefined;
      let replacedResult: ReplacedClipResult | undefined;
      const oldPath = clip.file_path;
      if (replaceOriginal) {
        await releaseMediaHandlesForReplace();
        replacedResult = await api.replaceClipFastTrim(req);
        replacedClip = replacedResult.clip;
        outPath = replacedClip.file_path;
        await onClipCreatedOrUpdated(replacedClip, oldPath);
        const newDur = Math.max(replacedClip.duration_sec || 1, 0.2);
        setCurrentTime(0);
        setDurationSec(newDur);
        setSegments([{ start_sec: 0, end_sec: Number(newDur.toFixed(2)) }]);
        setSelectedSegmentIdx(0);
        setUndoStack([]);
        setRedoStack([]);
        setMediaReloadNonce((n) => n + 1);
        setIsReplacing(false);
      } else if (mode === "copy") {
        outPath = await api.fastTrimClipCopy(req);
        await onClipCreatedOrUpdated();
      } else {
        outPath = await api.fastTrimClip(req);
        await onClipCreatedOrUpdated();
      }
      setLastOutputPath(outPath);
      notifyReplaceResult(
        replaceOriginal
          ? t.editor.replaceDoneTitle
          : mode === "copy"
            ? t.editor.copySavedTitle
            : t.editor.trimDoneTitle,
        outPath,
        replaceOriginal ? replacedResult : undefined
      );
    } catch (err) {
      setIsReplacing(false);
      onNotify(t.editor.trimErrorTitle, String(err), "error");
    } finally {
      setBusyTask(null);
    }
  };

  const handleAdvancedExport = async (opts: {
    gif?: boolean;
    subclip?: boolean;
    customLimitMb?: number;
    replaceOriginal?: boolean;
    copyNextToOriginal?: boolean;
  }) => {
    const isGif = Boolean(opts.gif);
    const isSubclip = Boolean(opts.subclip);
    const replaceOriginal = Boolean(opts.replaceOriginal) && !isGif && !isSubclip;
    const copyNextToOriginal =
      Boolean(opts.copyNextToOriginal) && !isGif && !isSubclip && !replaceOriginal;
    const suffix = isGif ? "gif" : isSubclip ? "subclip" : "edited";
    const ext = isGif ? "gif" : "mp4";

    setSaveChoiceModal(null);
    setBusyTask(
      replaceOriginal
        ? t.editor.busyReplacing
        : isGif
          ? t.editor.busyGif
          : isSubclip
            ? t.editor.busySubclip
            : t.editor.busyExport
    );

    try {
      const req = {
        clip_id: clip.id,
        source_path: clip.file_path,
        output_path: deriveExportPath(
          clip.file_path,
          suffix,
          ext,
          clip.game_name,
          settings.storage.output_dir
        ),
        segments,
        playback_speed: playbackSpeed,
        aspect_ratio: "original" as const,
        text_overlays: [],
        fade_in_sec: fadeInSec,
        fade_out_sec: fadeOutSec,
        track_mix: toTrackMixSpec(),
        discord_preset:
          opts.customLimitMb && opts.customLimitMb >= 1
            ? ({ preset: "custom_mb", size_mb: opts.customLimitMb } as DiscordPreset)
            : null,
        export_gif: isGif,
        subclip_from_session: isSubclip,
        discord_webhook_url: null,
      };
      let outPath: string;
      let replacedClip: ClipMetadata | undefined;
      let replacedResult: ReplacedClipResult | undefined;
      const oldPath = clip.file_path;
      if (replaceOriginal) {
        await releaseMediaHandlesForReplace();
        replacedResult = await api.replaceClipAdvanced(req);
        replacedClip = replacedResult.clip;
        outPath = replacedClip.file_path;
        await onClipCreatedOrUpdated(replacedClip, oldPath);
        const newDur = Math.max(replacedClip.duration_sec || 1, 0.2);
        setCurrentTime(0);
        setDurationSec(newDur);
        setSegments([{ start_sec: 0, end_sec: Number(newDur.toFixed(2)) }]);
        setSelectedSegmentIdx(0);
        setUndoStack([]);
        setRedoStack([]);
        setMediaReloadNonce((n) => n + 1);
        setIsReplacing(false);
      } else if (copyNextToOriginal) {
        outPath = await api.exportAdvancedClipCopy({
          ...req,
          output_path: req.output_path,
        });
        await onClipCreatedOrUpdated();
      } else {
        outPath = await api.exportAdvancedClip(req);
        await onClipCreatedOrUpdated();
      }
      setLastOutputPath(outPath);
      notifyReplaceResult(
        replaceOriginal
          ? t.editor.replaceDoneTitle
          : opts.customLimitMb
            ? t.editor.trimLimitDoneTitle
            : isGif
              ? t.editor.gifDoneTitle
              : isSubclip
                ? t.editor.subclipDoneTitle
                : copyNextToOriginal
                  ? t.editor.copySavedTitle
                  : t.editor.exportDoneTitle,
        outPath,
        replaceOriginal ? replacedResult : undefined
      );
    } catch (err) {
      setIsReplacing(false);
      onNotify(t.editor.exportErrorTitle, String(err), "error");
    } finally {
      setBusyTask(null);
    }
  };

  const handleCopyPathForDiscord = async (filePath: string) => {
    try {
      await api.copyClipToClipboard(filePath);
      onNotify(t.editor.copiedCtrlVTitle, filePath, "success");
    } catch (err) {
      onNotify(t.editor.copyErrorTitle, String(err), "error");
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Slim Top Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[var(--bg-panel)] px-4 py-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.editor.backToLibrary}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-bold text-white">
                {localizeClipTitle(clip.title, lang)}
              </h2>
              <span className="shrink-0 rounded-md bg-[rgb(var(--accent-rgb)/0.16)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-hover)]">
                {localizeGameName(clip.game_name, lang)}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-400">
              {clip.width}x{clip.height} • {clip.fps} fps •{" "}
              {formatBytes(clip.file_size_bytes, lang)} •{" "}
              {stemsReady
                ? t.editor.stemsSynced
                : loadingMedia
                  ? t.editor.stemsLoading
                  : t.editor.singleAudio}
              {t.editor.shortcutsHint}
            </p>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Cinema Player + Sleek Timeline Column */}
        <div className="flex flex-1 min-w-0 flex-col gap-2.5 overflow-hidden p-3">
          {/* Borderless Cinema Player Wrapper + Single Unified Bottom HUD Bar */}
          <div
            ref={playerWrapperRef}
            className={`group relative flex min-h-0 flex-1 flex-col overflow-hidden bg-black ${
              isFullscreen
                ? "h-screen w-screen rounded-none"
                : "rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.06]"
            }`}
          >
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
              {!isReplacing && (
                <video
                  key={`${clip.file_path}-${mediaReloadNonce}-${playbackProxyPath ? "proxy" : "src"}`}
                  ref={videoRef}
                  preload={IS_LINUX ? "metadata" : "auto"}
                  playsInline
                  src={
                    IS_LINUX && !mediaUrlReady
                      ? undefined
                      : toMediaUrl(playbackProxyPath ?? clip.file_path)
                  }
                  muted={stemsReady && !videoAudioFallbackRef.current}
                  onPlay={() => {
                    setIsPlaying(true);
                    if (videoRef.current) {
                      void syncPlayAllStems(
                        videoRef.current.currentTime,
                        videoRef.current.playbackRate
                      );
                    }
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                    pauseAllStems();
                  }}
                  onWaiting={() => {
                    pauseAllStems();
                  }}
                  onStalled={() => {
                    pauseAllStems();
                  }}
                  onPlaying={() => {
                    if (videoRef.current) {
                      void syncPlayAllStems(
                        videoRef.current.currentTime,
                        videoRef.current.playbackRate
                      );
                    }
                  }}
                  onSeeked={() => {
                    const vid = videoRef.current;
                    if (!vid) return;
                    const tPos = vid.currentTime;
                    for (const node of stemNodesRef.current.values()) {
                      if (
                        node.audio.readyState >=
                        HTMLMediaElement.HAVE_CURRENT_DATA
                      ) {
                        node.audio.currentTime = tPos;
                      }
                    }
                    // Seeking fires `waiting` (which pauses the stems) but not always
                    // `playing`, so a scrub could leave the picture running silently.
                    if (!vid.paused) {
                      void syncPlayAllStems(tPos, vid.playbackRate);
                    }
                  }}
                  onCanPlay={() => {
                    const vid = videoRef.current;
                    if (vid && !vid.paused) {
                      void syncPlayAllStems(
                        vid.currentTime,
                        vid.playbackRate
                      );
                    }
                  }}
                  onRateChange={() => {
                    if (videoRef.current) {
                      const r = videoRef.current.playbackRate;
                      for (const node of stemNodesRef.current.values()) {
                        node.audio.playbackRate = r;
                      }
                    }
                  }}
                  onTimeUpdate={handleVideoTimeUpdate}
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) {
                      setDurationSec((prev) =>
                        prev <= 1 || !prepared ? dur : prev
                      );
                    }
                    if (proxySwitchSeekRef.current !== null) {
                      const pos = proxySwitchSeekRef.current;
                      proxySwitchSeekRef.current = null;
                      const maxPos = Number.isFinite(dur) && dur > 0.1 ? dur - 0.05 : pos;
                      e.currentTarget.currentTime = Math.min(pos, maxPos);
                    }
                  }}
                  onLoadedData={(e) => {
                    if (
                      e.currentTarget.paused &&
                      e.currentTarget.currentTime === 0
                    ) {
                      e.currentTarget.currentTime = 0.001;
                    }
                  }}
                  onError={(e) => {
                    if (isReplacing || !e.currentTarget.getAttribute("src")) {
                      return;
                    }
                    const err = e.currentTarget.error;
                    // Aborted/network failures come from the loopback HTTP
                    // server dropping the stream; revive instead of dying.
                    if (
                      (err?.code === 1 || err?.code === 2) &&
                      recoverAttemptsRef.current < 6
                    ) {
                      recoverAttemptsRef.current += 1;
                      setIsPlaying(false);
                      pauseAllStems();
                      console.warn(
                        "Editor <video> stream dropped, reloading:",
                        err?.code,
                        e.currentTarget.src
                      );
                      window.setTimeout(() => {
                        void kickVideoPipeline();
                      }, 400);
                      return;
                    }
                    if (clip && !playbackProxyPath) {
                      console.warn(
                        "Editor <video> failed, retrying with playback proxy:",
                        err?.code,
                        e.currentTarget.src
                      );
                      requestPlaybackProxy(clip.file_path);
                      return;
                    }
                    if (clip && !playbackProxyTranscodeRef.current) {
                      console.warn(
                        "Editor playback proxy failed, transcoding:",
                        err?.code,
                        e.currentTarget.src
                      );
                      requestPlaybackProxy(clip.file_path, true);
                      return;
                    }
                    const codec =
                      prepared?.probed.video_codec?.trim() || "";
                    const msg = err
                      ? `code=${err.code}${codec ? ` (${codec})` : ""}${
                          err.message ? `: ${err.message}` : ""
                        }`
                      : "Unknown media error";
                    console.error(
                      "Editor <video> error:",
                      msg,
                      e.currentTarget.src
                    );
                    const codecHint =
                      err?.code === 4 &&
                      navigator.userAgent.includes("Linux")
                        ? ` — ${t.editor.playErrorCodecHint}`
                        : "";
                    setIsPlaying(false);
                    pauseAllStems();
                    onNotify(
                      t.editor.playErrorTitle,
                      `${msg}${codecHint}`,
                      "error"
                    );
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    pauseAllStems();
                  }}
                  onClick={() => void togglePlay()}
                  onDoubleClick={() => void toggleFullscreen()}
                  className="h-full w-full cursor-pointer object-contain"
                />
              )}
            </div>

            {/* Unified YouTube/Medal Bottom Control Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className={`z-20 shrink-0 px-3.5 pb-2.5 pt-2 ${
                isFullscreen
                  ? "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/80 to-transparent pt-8"
                  : "border-t border-white/[0.06] bg-[var(--bg-panel)]/95 backdrop-blur-md"
              }`}
            >
              {/* Scrubber bar */}
              <input
                type="range"
                min={0}
                max={Math.max(durationSec, 0.1)}
                step={0.05}
                value={Math.min(currentTime, durationSec)}
                onChange={(e) => seekAll(Number(e.target.value))}
                style={sliderFillStyle(
                  Math.min(currentTime, durationSec),
                  0,
                  Math.max(durationSec, 0.1)
                )}
                className="ikoch-slider mb-2 w-full"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Transport & Time */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void togglePlay()}
                    title={t.editor.playPauseHint}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </button>

                  <div className="font-mono text-xs text-slate-200">
                    {formatTimePrecise(currentTime)}
                    <span className="text-slate-500">
                      {" "}
                      / {formatTimePrecise(durationSec)}
                    </span>
                  </div>

                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                    {t.editor.keptDuration(totalKeptDurationSec.toFixed(1))}
                  </span>
                </div>

                {/* Audio Mixer Popover */}
                <div ref={mixerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMixerOpen((open) => !open)}
                    title={t.editor.mixer}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      mixerOpen
                        ? "bg-[var(--accent)] text-white"
                        : "bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:text-white"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {t.editor.mixer}
                    {trackMix.length > 0 && (
                      <span className="rounded bg-black/25 px-1 font-mono text-[10px]">
                        {trackMix.length}
                      </span>
                    )}
                  </button>
                  {mixerOpen && (
                    <div className="absolute bottom-full right-0 z-50 mb-2 w-[360px] max-w-[88vw] overflow-hidden rounded-2xl border border-white/10 bg-[var(--bg-panel)] shadow-2xl">
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent-hover)]">
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="text-xs font-bold text-slate-100">
                              {t.editor.mixer}
                            </div>
                            <div className="truncate text-[10px] text-slate-500">
                              {t.editor.mixerSubtitle}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={resetMixerToAudioSettings}
                          title={t.editor.resetMixerHint}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-[rgb(var(--accent-rgb)/0.4)] hover:bg-[rgb(var(--accent-rgb)/0.14)] hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {t.editor.resetMixer}
                        </button>
                      </div>

                      <div className="max-h-[min(62vh,460px)] space-y-2 overflow-y-auto p-3">
                        {trackMix.map((track) => {
                          const tKey = trackKindKey(track.kind);
                          const pct = Math.round(track.volume * 100);
                          const isBoost = track.volume > 1.001;
                          const meterPct = liveLevelForTrack(
                            track.kind,
                            track.volume,
                            track.muted
                          );
                          const accent =
                            track.kind === "audio_mic"
                              ? {
                                  icon: "bg-emerald-500/15",
                                  dot: "bg-emerald-400",
                                  meter: "bg-emerald-400",
                                }
                              : track.kind === "audio_secondary"
                                ? {
                                    icon: "bg-violet-500/15",
                                    dot: "bg-violet-400",
                                    meter: "bg-violet-400",
                                  }
                                : track.kind === "audio_game"
                                  ? {
                                      icon: "bg-sky-500/15",
                                      dot: "bg-sky-400",
                                      meter: "bg-sky-400",
                                    }
                                  : {
                                      icon: "bg-cyan-500/15",
                                      dot: "bg-cyan-400",
                                      meter: "bg-cyan-400",
                                    };
                          const setTrack = (patch: Partial<TrackMixState>) =>
                            setTrackMix((prev) =>
                              prev.map((tr) =>
                                trackKindKey(tr.kind) === tKey
                                  ? { ...tr, ...patch }
                                  : tr
                              )
                            );
                          return (
                            <div
                              key={tKey}
                              className={`rounded-xl border px-3 py-2.5 transition-colors ${
                                track.muted
                                  ? "border-rose-500/20 bg-rose-500/[0.04]"
                                  : "border-white/[0.07] bg-white/[0.03]"
                              }`}
                            >
                              <div className="mb-2 flex items-center gap-2.5">
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                    track.muted
                                      ? "bg-rose-500/15"
                                      : accent.icon
                                  }`}
                                >
                                  <span
                                    className={`h-2.5 w-2.5 rounded-full ${
                                      track.muted ? "bg-rose-400" : accent.dot
                                    }`}
                                  />
                                </span>
                                <span
                                  className={`min-w-0 flex-1 break-words text-xs font-semibold leading-tight ${
                                    track.muted
                                      ? "text-slate-400 line-through"
                                      : "text-slate-100"
                                  }`}
                                >
                                  {trackDisplayName(track.kind, track.label, lang)}
                                </span>
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ring-1 ${
                                    track.muted
                                      ? "bg-rose-500/15 text-rose-300 ring-rose-500/25"
                                      : isBoost
                                        ? "bg-amber-500/15 text-amber-300 ring-amber-500/25"
                                        : "bg-[rgb(var(--accent-rgb)/0.14)] text-[var(--accent-hover)] ring-[rgb(var(--accent-rgb)/0.25)]"
                                  }`}
                                >
                                  {track.muted
                                    ? t.editor.mutedShort
                                    : `${pct}%`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTrack({ muted: !track.muted })
                                  }
                                  title={
                                    track.muted
                                      ? t.editor.unmuteHint
                                      : t.editor.muteHint
                                  }
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                                    track.muted
                                      ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                                      : "bg-white/[0.04] text-slate-400 hover:bg-white/[0.09] hover:text-white"
                                  }`}
                                >
                                  {track.muted ? (
                                    <VolumeX className="h-3.5 w-3.5" />
                                  ) : (
                                    <Volume2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={1}
                                value={volumeToMixerSlider(track.volume)}
                                disabled={track.muted}
                                onChange={(e) =>
                                  setTrack({
                                    volume: mixerSliderToVolume(
                                      Number(e.target.value)
                                    ),
                                  })
                                }
                                onDoubleClick={() =>
                                  setTrack(
                                    resolveTrackDefaults(
                                      track.kind,
                                      track.label,
                                      settingsRef.current
                                    )
                                  )
                                }
                                title={t.editor.resetMixerHint}
                                style={sliderFillStyle(
                                  track.muted
                                    ? 0
                                    : volumeToMixerSlider(track.volume),
                                  0,
                                  200
                                )}
                                className="ikoch-slider mixer-slider w-full"
                              />
                              <div className="mt-0.5 flex justify-between px-0.5 font-mono text-[9px] text-slate-600">
                                <span>0%</span>
                                <span>100%</span>
                                <span>500%</span>
                              </div>
                              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                                <div
                                  className={`h-full rounded-full transition-[width] duration-75 ${accent.meter}`}
                                  style={{ width: `${meterPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}

                        <div className="rounded-xl border border-[rgb(var(--accent-rgb)/0.22)] bg-[rgb(var(--accent-rgb)/0.06)] px-3 py-2.5">
                          <div className="mb-2 flex items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent-hover)]">
                              <Volume2 className="h-3.5 w-3.5" />
                            </span>
                            <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-tight text-slate-100">
                              {trackMix.length > 0
                                ? t.editor.masterVolumeLabel
                                : t.editor.masterVolumeHint}
                            </span>
                            <span className="shrink-0 rounded-md bg-[rgb(var(--accent-rgb)/0.14)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-hover)] ring-1 ring-[rgb(var(--accent-rgb)/0.25)]">
                              {Math.round(masterVolume * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(masterVolume * 100)}
                            onChange={(e) =>
                              setMasterVolume(Number(e.target.value) / 100)
                            }
                            onDoubleClick={() => setMasterVolume(1)}
                            title={t.editor.resetMixerHint}
                            style={sliderFillStyle(
                              Math.round(masterVolume * 100),
                              0,
                              100
                            )}
                            className="ikoch-slider mixer-slider w-full"
                          />
                          <div className="mt-0.5 flex justify-between px-0.5 font-mono text-[9px] text-slate-600">
                            <span>0%</span>
                            <span>50%</span>
                            <span>100%</span>
                          </div>
                        </div>
                      </div>
                      <div className="border-t border-white/[0.06] px-3 py-2 text-center text-[10px] text-slate-500">
                        {t.editor.resetMixerHint}
                      </div>
                    </div>
                  )}
                </div>

                {/* Speed Pills + Fullscreen */}
                <div className="flex items-center gap-1">
                  {[0.25, 0.5, 1, 1.5, 2, 4].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => {
                        if (playbackSpeed !== spd) {
                          pushUndoSnapshot();
                          setPlaybackSpeed(spd);
                        }
                      }}
                      className={`rounded-md px-1.5 py-1 font-mono text-[11px] font-semibold transition ${
                        playbackSpeed === spd
                          ? "bg-[var(--accent)] text-white"
                          : "bg-white/[0.05] text-slate-400 hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    title={
                      isFullscreen
                        ? t.editor.fullscreenExit
                        : t.editor.fullscreenEnter
                    }
                    className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-slate-200 transition hover:bg-[var(--accent)] hover:text-white"
                  >
                    {isFullscreen ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Waveform Timeline (no duplicate inspector row) */}
          <TimelinePanel
            durationSec={durationSec}
            currentTime={currentTime}
            markers={clip.markers}
            waveforms={prepared?.waveforms ?? []}
            segments={segments}
            selectedSegmentIdx={selectedSegmentIdx}
            loadingMedia={loadingMedia}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onInteractionStart={pushUndoSnapshot}
            onSeek={seekAll}
            onSelectSegment={setSelectedSegmentIdx}
            onChangeSegments={setSegments}
            onSplitAtPlayhead={handleSplitAtPlayhead}
          />
        </div>

        {/* Compact 2-Tab Right Sidebar (~292px) */}
        <aside className="flex w-[292px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-white/[0.06] bg-[var(--bg-panel)] p-3.5">
          {/* Busy Progress Card */}
          {busyTask && (
            <div className="rounded-xl bg-[rgb(var(--accent-rgb)/0.15)] p-3 ring-1 ring-[rgb(var(--accent-rgb)/0.35)]">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span className="flex items-center gap-2 truncate">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-hover)]" />
                  <span className="truncate">{busyTask}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--accent-hover)]">
                  {busyElapsedSec.toFixed(1)}
                  {t.secShort}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover)]" />
              </div>
            </div>
          )}

          {/* Last Exported Result Actions */}
          {lastOutputPath && (
            <div className="rounded-xl bg-emerald-500/10 p-3 ring-1 ring-emerald-500/25">
              <div className="text-xs font-bold text-emerald-300">
                {t.editor.fileReady}
              </div>
              <div
                className="mt-0.5 truncate font-mono text-[11px] text-slate-300"
                title={lastOutputPath}
              >
                {lastOutputPath}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyPathForDiscord(lastOutputPath)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  {t.library.copyCtrlV}
                </button>
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/[0.12]"
                >
                  {t.editor.folderBtn}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {/* Trim */}
            <div className="space-y-2.5 rounded-2xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.editor.trimAndSubclip}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={trimLimitInput}
                  onChange={(e) => {
                    trimLimitTouchedRef.current = true;
                    setTrimLimitInput(e.target.value);
                  }}
                  placeholder="10"
                  className="w-20 rounded-lg bg-black/40 px-2.5 py-1 text-xs text-white ring-1 ring-white/[0.08]"
                />
                <span className="text-[11px] leading-tight text-slate-400">
                  {t.editor.trimWeightLimitLabel}
                </span>
              </div>

              <div className="flex gap-1.5">
                {(["10", "50"] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      trimLimitTouchedRef.current = true;
                      setTrimLimitInput(preset);
                    }}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                      trimLimitMb === Number(preset)
                        ? "bg-emerald-600 text-white"
                        : "bg-white/[0.05] text-slate-400 hover:text-white"
                    }`}
                  >
                    {preset === "10"
                      ? t.editor.preset10Mb
                      : t.editor.preset50Mb}
                  </button>
                ))}
              </div>

              {trimLimitMb && trimExportEstimate && (
                <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[10px] leading-snug text-slate-400">
                  {`≈ ${formatBytes(trimExportEstimate.estimated_bytes, lang)} · ${trimExportEstimate.width}×${trimExportEstimate.height}`}
                  {trimExportEstimate.downscaled && (
                    <div className="mt-0.5 text-amber-300/80">
                      {t.editor.autoDownscaleNote(
                        `${trimExportEstimate.width}×${trimExportEstimate.height}`
                      )}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={Boolean(busyTask)}
                onClick={() =>
                  setSaveChoiceModal(trimLimitMb ? "trimLimit" : "trim")
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600/90 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
              >
                <Scissors className="h-3.5 w-3.5" />
                {trimLimitMb
                  ? t.editor.trimLimitBtn(`${trimLimitMb}`)
                  : t.editor.trimLosslessBtn}
              </button>

              <button
                type="button"
                onClick={() => void handleCopyPathForDiscord(clip.file_path)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.1] hover:text-white"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                {t.editor.copySourceCtrlV}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Save Choice Modal: Replace Original vs Save as New */}
      {saveChoiceModal && (
        <div
          onClick={() => setSaveChoiceModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[var(--bg-panel)] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {saveChoiceModal === "trimLimit"
                    ? t.editor.discordSaveChoiceTitle
                    : t.editor.saveChoiceTitle}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {saveChoiceModal === "trimLimit"
                    ? `${t.editor.discordSaveChoiceDesc} ${t.editor.discordTrimNote}`
                    : t.editor.saveChoiceDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveChoiceModal(null)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  if (saveChoiceModal === "trim") {
                    void handleFastTrim("replace");
                  } else if (saveChoiceModal === "trimLimit" && trimLimitMb) {
                    void handleAdvancedExport({
                      customLimitMb: trimLimitMb,
                      replaceOriginal: true,
                    });
                  } else {
                    void handleAdvancedExport({ replaceOriginal: true });
                  }
                }}
                className="flex w-full items-start gap-3 rounded-xl bg-amber-500/15 p-3 text-left ring-1 ring-amber-400/35 transition hover:bg-amber-500/25"
              >
                <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  <div className="text-xs font-bold text-amber-200">
                    {t.editor.replaceOriginalBtn}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    {t.editor.replaceOriginalDesc}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (saveChoiceModal === "trim") {
                    void handleFastTrim("new");
                  } else if (saveChoiceModal === "trimLimit" && trimLimitMb) {
                    void handleAdvancedExport({
                      customLimitMb: trimLimitMb,
                      replaceOriginal: false,
                    });
                  } else {
                    void handleAdvancedExport({ replaceOriginal: false });
                  }
                }}
                className="flex w-full items-start gap-3 rounded-xl bg-[rgb(var(--accent-rgb)/0.15)] p-3 text-left ring-1 ring-[rgb(var(--accent-rgb)/0.35)] transition hover:bg-[rgb(var(--accent-rgb)/0.25)]"
              >
                <Film className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-hover)]" />
                <div>
                  <div className="text-xs font-bold text-white">
                    {t.editor.saveAsNewBtn}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    {t.editor.saveAsNewDesc}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (saveChoiceModal === "trim") {
                    void handleFastTrim("copy");
                  } else if (saveChoiceModal === "trimLimit" && trimLimitMb) {
                    void handleAdvancedExport({
                      customLimitMb: trimLimitMb,
                      copyNextToOriginal: true,
                    });
                  } else {
                    void handleAdvancedExport({ copyNextToOriginal: true });
                  }
                }}
                className="flex w-full items-start gap-3 rounded-xl bg-white/[0.05] p-3 text-left ring-1 ring-white/[0.1] transition hover:bg-white/[0.1]"
              >
                <Copy className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                <div>
                  <div className="text-xs font-bold text-white">
                    {t.editor.saveCopyBtn}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    {t.editor.saveCopyDesc}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
