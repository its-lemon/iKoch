import {
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api";
import type { LibraryPersistedState } from "./components/LibraryView";
import { Sidebar, type AppTab } from "./components/Sidebar";
import {
  ToastBanner,
  type UiToast,
  type UiToastAction,
} from "./components/ToastBanner";
import { TopStatusBar } from "./components/TopStatusBar";
import { getTranslations, I18nProvider } from "./i18n";
import type {
  AppLanguage,
  AppSettings,
  AppTheme,
  CaptureTarget,
  ClipMetadata,
  CustomThemeColors,
  DaemonStateSnapshot,
  MonitorInfo,
  RecorderEvent,
  UiSettings,
  WindowInfo,
} from "./types";
import {
  applyThemeToDocument,
  DEFAULT_UI_SETTINGS,
  loadStoredLanguage,
  loadStoredTheme,
  saveStoredLanguage,
  saveStoredTheme,
} from "./utils/theme";

// Load heavy screens on demand: the editor (timeline, mixer, waveforms) and
// settings are split out of the initial bundle and only fetched when opened.
const LibraryView = lazy(() =>
  import("./components/LibraryView").then((m) => ({ default: m.LibraryView }))
);
const EditorView = lazy(() =>
  import("./components/EditorView").then((m) => ({ default: m.EditorView }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({ default: m.SettingsView }))
);

function ViewFallback({ label }: { label: string }) {
  return (
    <div className="ikoch-view-enter flex h-full w-full items-center justify-center">
      <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-4 py-3 text-xs font-medium text-slate-400 ring-1 ring-white/[0.06]">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-[var(--accent)]" />
        {label}
      </div>
    </div>
  );
}

const INITIAL_DAEMON: DaemonStateSnapshot = {
  tray_state: "idle",
  capture_target: { kind: "auto_game" },
  active_game: null,
  buffer_fill_sec: 0,
  buffer_capacity_sec: 30,
  buffer_bytes: 0,
  active_session: null,
  dropped_video_frames: 0,
  dropped_audio_frames: 0,
  game_muted: false,
  mic_muted: false,
  secondary_muted: false,
  mic_noise_suppression: true,
  privacy_mode: false,
};

function tabFromHash(): AppTab {
  const raw = window.location.hash.replace(/^#/, "").toLowerCase();
  if (raw === "settings") return "settings";
  if (raw === "editor") return "editor";
  return "library";
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>(() => tabFromHash());
  const [daemon, setDaemon] = useState<DaemonStateSnapshot>(INITIAL_DAEMON);
  // Snapshots arrive ~1/s (events + poll) with identical content. Re-rendering the
  // whole app for them made the library stutter on slower machines, so only push
  // a snapshot into React state when something actually changed.
  const daemonKeyRef = useRef("");
  const applyDaemonSnapshot = useCallback((snap: DaemonStateSnapshot) => {
    let key: string;
    try {
      key = JSON.stringify(snap);
    } catch {
      key = "";
    }
    if (key && key === daemonKeyRef.current) return;
    daemonKeyRef.current = key;
    startTransition(() => setDaemon(snap));
  }, []);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent)) {
      document.documentElement.classList.add("is-linux");
    }
  }, []);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [refreshingSources, setRefreshingSources] = useState(false);

  const [clips, setClips] = useState<ClipMetadata[]>([]);
  const [loadingClips, setLoadingClips] = useState(false);
  const [selectedClip, setSelectedClip] = useState<ClipMetadata | null>(null);
  const [libraryState, setLibraryState] = useState<LibraryPersistedState>({
    kindTab: "all",
    gameFilter: "all",
    searchQuery: "",
    sortOrder: "newest",
  });
  const libraryScrollTopRef = useRef(0);
  const libraryVisibleCountRef = useRef(36);

  const [toasts, setToasts] = useState<UiToast[]>([]);

  const initialStored = loadStoredTheme();
  const [previewTheme, setPreviewTheme] = useState<AppTheme | null>(null);
  const [previewCustomTheme, setPreviewCustomTheme] =
    useState<CustomThemeColors | null>(null);
  const [previewUi, setPreviewUi] = useState<UiSettings | null>(null);
  const [previewLang, setPreviewLang] = useState<AppLanguage | null>(null);

  const activeTheme: AppTheme =
    previewTheme ?? settings?.theme ?? initialStored.theme;
  const activeCustomTheme: CustomThemeColors =
    previewCustomTheme ?? settings?.custom_theme ?? initialStored.custom;
  const activeUi: UiSettings | undefined = previewUi ?? settings?.ui;
  const activeLanguage: AppLanguage =
    previewLang ?? settings?.language ?? loadStoredLanguage();
  const t = getTranslations(activeLanguage);

  useEffect(() => {
    applyThemeToDocument(activeTheme, activeCustomTheme, activeUi);
    saveStoredTheme(activeTheme, activeCustomTheme);
  }, [activeTheme, activeCustomTheme, activeUi]);

  useEffect(() => {
    saveStoredLanguage(activeLanguage);
  }, [activeLanguage]);

  // Suppress WebView2 native context menu outside editable text inputs.
  useEffect(() => {
    const handleGlobalContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("contextmenu", handleGlobalContextMenu);
    return () =>
      window.removeEventListener("contextmenu", handleGlobalContextMenu);
  }, []);

  const notify = useCallback(
    (
      title: string,
      message = "",
      variant: "success" | "error" | "info" = "info",
      action?: UiToastAction
    ) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, title, message, variant, action },
      ]);
      window.setTimeout(
        () => {
          setToasts((prev) => prev.filter((item) => item.id !== id));
        },
        action ? 9000 : 4200
      );
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshClips = useCallback(async () => {
    setLoadingClips(true);
    try {
      const list = await api.listClips(null);
      setClips(list);
      setSelectedClip((prev) => {
        if (!prev) return null;
        return list.find((c) => c.file_path === prev.file_path) ?? prev;
      });
    } catch (err) {
      notify(t.app.libraryLoadError, String(err), "error");
    } finally {
      setLoadingClips(false);
    }
  }, [notify, t.app.libraryLoadError]);

  const handleClipCreatedOrUpdated = useCallback(
    async (updatedClip?: ClipMetadata, oldFilePath?: string) => {
      if (updatedClip) {
        const matchPath = oldFilePath ?? updatedClip.file_path;
        setSelectedClip((prev) =>
          prev && prev.file_path === matchPath ? updatedClip : prev
        );
        setClips((prev) =>
          prev.map((c) => (c.file_path === matchPath ? updatedClip : c))
        );
      }
      await refreshClips();
    },
    [refreshClips]
  );

  const refreshSources = useCallback(async () => {
    setRefreshingSources(true);
    try {
      const [mons, wins] = await Promise.all([
        api.listMonitors(),
        api.listWindows(),
      ]);
      setMonitors(mons);
      setWindows(wins);
    } catch (err) {
      notify(t.app.sourcesRefreshError, String(err), "error");
    } finally {
      setRefreshingSources(false);
    }
  }, [notify, t.app.sourcesRefreshError]);

  // Initial load + background telemetry polling.
  useEffect(() => {
    getCurrentWindow().setTitle("iKoch").catch(() => {});

    void (async () => {
      try {
        const [st, cfg] = await Promise.all([
          api.getDaemonState(),
          api.getSettings(),
        ]);
        applyDaemonSnapshot(st);
        setSettings(cfg);
        if (cfg.check_updates_on_startup) {
          void api
            .checkForUpdates()
            .then((info) => {
              if (info.has_update) {
                const tr = getTranslations(cfg.language);
                notify(
                  `${tr.settings.updateAvailable}: v${info.latest_version}`,
                  tr.settings.updatesTitle,
                  "info"
                );
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        notify(
          getTranslations(loadStoredLanguage()).app.initError,
          String(err),
          "error"
        );
      }
      await Promise.all([refreshSources(), refreshClips()]);
    })();

    const isLinux =
      typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent);
    const pollTimer = window.setInterval(() => {
      if (document.hidden) return;
      api
        .getDaemonState()
        .then((snap) => applyDaemonSnapshot(snap))
        .catch(() => {});
    }, isLinux ? 2500 : 1500);

    return () => window.clearInterval(pollTimer);
  }, [applyDaemonSnapshot, notify, refreshClips, refreshSources]);

  // Refresh state and clips when window regains focus (e.g. reopened from tray).
  useEffect(() => {
    const onFocus = () => {
      api
        .getDaemonState()
        .then((snap) => applyDaemonSnapshot(snap))
        .catch(() => {});
      void refreshClips();
      void refreshSources();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [applyDaemonSnapshot, refreshClips, refreshSources]);

  // Hash navigation listener for tray shortcuts (#gallery / #settings).
  useEffect(() => {
    const onHashChange = () => setActiveTab(tabFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Disable WebView2 browser Back/Forward navigation on mouse side buttons (3/4) and Alt+ArrowLeft/Right.
  useEffect(() => {
    const blockMouseNav = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const blockAltArrowNav = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
      }
    };
    window.addEventListener("mousedown", blockMouseNav, true);
    window.addEventListener("auxclick", blockMouseNav, true);
    window.addEventListener("keydown", blockAltArrowNav, true);
    return () => {
      window.removeEventListener("mousedown", blockMouseNav, true);
      window.removeEventListener("auxclick", blockMouseNav, true);
      window.removeEventListener("keydown", blockAltArrowNav, true);
    };
  }, []);

  // Tauri live event bus subscription (cleaned up properly on unmount/reload).
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<RecorderEvent>("ikoch://event", (ev) => {
      const payload = ev.payload;
      if (!payload) return;

      switch (payload.event) {
        case "state_changed": {
          const { event: _ev, ...snap } = payload;
          // Buffer/status snapshots arrive about once a second; keeping them out of the
          // urgent render path stops the library grid from stuttering while scrolling.
          applyDaemonSnapshot(snap);
          break;
        }
        case "clip_saved": {
          void refreshClips();
          notify(t.app.clipSaved, payload.title, "success");
          break;
        }
        case "session_stopped": {
          void refreshClips();
          notify(t.app.sessionSaved, payload.title, "success");
          break;
        }
        case "bookmark_added": {
          notify(
            t.app.bookmarkAdded,
            `${payload.marker.label} (${payload.marker.timestamp_sec.toFixed(1)}${t.secShort})`,
            "info"
          );
          break;
        }
        case "show_overlay_toast": {
          if (payload.kind === "warning" || payload.kind === "error") {
            notify(
              payload.title,
              payload.message,
              payload.kind === "error" ? "error" : "info"
            );
          }
          break;
        }
        case "storage_cleanup_completed": {
          if (payload.deleted_files > 0) {
            void refreshClips();
          }
          break;
        }
        case "pipeline_error": {
          notify(
            t.app.pipelineErrorTitle(payload.component),
            payload.message,
            "error"
          );
          break;
        }
        default:
          break;
      }
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [applyDaemonSnapshot, notify, refreshClips, t]);

  const selectTab = (tab: AppTab) => {
    setActiveTab(tab);
    window.location.hash =
      tab === "library" ? "gallery" : tab === "settings" ? "settings" : "editor";
  };

  const handleSelectTarget = async (target: CaptureTarget) => {
    try {
      await api.setCaptureTarget(target);
      setDaemon((p) => ({ ...p, capture_target: target }));
      setSettings((p) =>
        p ? { ...p, capture: { ...p.capture, target } } : p
      );
    } catch (err) {
      notify(t.app.targetSwitchError, String(err), "error");
    }
  };

  const handleSelectMonitorOne = async () => {
    const primary = monitors.find((m) => m.is_primary) ?? monitors[0];
    const target: CaptureTarget = primary
      ? {
          kind: "monitor",
          monitor_id: primary.monitor_id,
          name: primary.name,
        }
      : {
          kind: "monitor",
          monitor_id: "\\\\.\\DISPLAY1",
          name: "Monitor 1",
        };
    await handleSelectTarget(target);
    notify(
      t.app.screenCaptureStarted,
      t.app.screenCaptureSource(target.name),
      "success"
    );
  };

  const handleSaveSettings = useCallback(
    async (next: AppSettings) => {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      setPreviewTheme(null);
      setPreviewCustomTheme(null);
      setPreviewUi(null);
      setPreviewLang(null);
      const snap = await api.getDaemonState();
      applyDaemonSnapshot(snap);
      await refreshClips();
    },
    [refreshClips]
  );

  const handleChangeLanguageInstant = (lang: AppLanguage) => {
    setPreviewLang(lang);
    saveStoredLanguage(lang);
  };

  const handleToggleSidebarMode = useCallback(() => {
    const baseUi = previewUi ?? settings?.ui ?? DEFAULT_UI_SETTINGS;
    const nextMode: UiSettings["sidebar_mode"] =
      baseUi.sidebar_mode === "compact" ? "expanded" : "compact";
    setPreviewUi({ ...baseUi, sidebar_mode: nextMode });
    if (!settings) return;
    const next: AppSettings = {
      ...settings,
      ui: { ...settings.ui, sidebar_mode: nextMode },
    };
    setSettings(next);
    void api
      .saveSettings(next)
      .then((saved) => setSettings(saved))
      .catch((err) =>
        notify(t.settings.saveErrorTitle, String(err), "error")
      );
  }, [notify, previewUi, settings, t.settings.saveErrorTitle]);

  const handleOpenFolder = () => {
    api.openClipsFolder().catch((err) => {
      notify(t.app.openFolderError, String(err), "error");
    });
  };

  return (
    <I18nProvider lang={activeLanguage}>
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
        <TopStatusBar
          daemon={daemon}
          settings={settings}
          monitors={monitors}
          windows={windows}
          refreshingSources={refreshingSources}
          onRefreshSources={() => void refreshSources()}
          onSelectTarget={(tgt) => void handleSelectTarget(tgt)}
          onSaveClip={() =>
            void api
              .saveClipNow()
              .catch((e) => notify(t.app.clipError, String(e), "error"))
          }
          onToggleSession={() =>
            void api
              .toggleSessionNow()
              .catch((e) => notify(t.app.sessionError, String(e), "error"))
          }
          onAddBookmark={() =>
            void api
              .addBookmarkNow(t.app.bookmarkUiLabel)
              .catch((e) => notify(t.app.bookmarkError, String(e), "error"))
          }
          onToggleMicMute={() =>
            void api
              .toggleMicMuteNow()
              .catch((e) => notify(t.app.micError, String(e), "error"))
          }
          onTogglePrivacy={() =>
            void api
              .togglePrivacyModeNow()
              .catch((e) => notify(t.app.privacyError, String(e), "error"))
          }
        />

        <div className="flex flex-1 overflow-hidden">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={selectTab}
            compact={activeUi?.sidebar_mode === "compact"}
            onToggleCompact={handleToggleSidebarMode}
            daemon={daemon}
            selectedClip={selectedClip}
            clipCount={clips.length}
          />

          <main className="flex-1 overflow-hidden bg-[var(--bg-app)]">
            <Suspense fallback={<ViewFallback label={t.app.viewLoading} />}>
              <div key={activeTab} className="ikoch-view-enter h-full min-h-0">
              {activeTab === "library" && (
                <LibraryView
                  clips={clips}
                  loading={loadingClips}
                  showCardSpecs={activeUi?.show_card_specs ?? true}
                  persistedState={libraryState}
                  onPersistedStateChange={setLibraryState}
                  scrollTopRef={libraryScrollTopRef}
                  visibleCountRef={libraryVisibleCountRef}
                  onRefresh={refreshClips}
                  onOpenEditor={(clip) => {
                    setSelectedClip(clip);
                    selectTab("editor");
                  }}
                  onClipUpdated={(updated) => {
                    setClips((prev) =>
                      prev.map((c) =>
                        c.file_path === updated.file_path ? updated : c
                      )
                    );
                    setSelectedClip((prev) =>
                      prev && prev.file_path === updated.file_path ? updated : prev
                    );
                  }}
                  onClipDeleted={(filePath) => {
                    setClips((prev) =>
                      prev.filter((c) => c.file_path !== filePath)
                    );
                    setSelectedClip((prev) =>
                      prev && prev.file_path === filePath ? null : prev
                    );
                  }}
                  onOpenFolder={handleOpenFolder}
                  onSelectMonitorOne={() => void handleSelectMonitorOne()}
                  onOpenSettings={() => selectTab("settings")}
                  onNotify={notify}
                />
              )}

              {activeTab === "editor" && settings && (
                <EditorView
                  clip={selectedClip}
                  settings={settings}
                  onBackToLibrary={() => selectTab("library")}
                  onClipCreatedOrUpdated={handleClipCreatedOrUpdated}
                  onOpenFolder={handleOpenFolder}
                  onSaveSettings={handleSaveSettings}
                  onNotify={notify}
                />
              )}

              {activeTab === "settings" && settings && (
                <SettingsView
                  settings={settings}
                  monitors={monitors}
                  windows={windows}
                  onRefreshSources={refreshSources}
                  onSaveSettings={handleSaveSettings}
                  onPreviewTheme={setPreviewTheme}
                  onPreviewCustomTheme={setPreviewCustomTheme}
                  onPreviewUi={setPreviewUi}
                  onChangeLanguageInstant={(l) =>
                    void handleChangeLanguageInstant(l)
                  }
                  onOpenFolder={handleOpenFolder}
                  onNotify={notify}
                />
              )}
              </div>
            </Suspense>
          </main>
        </div>

        <ToastBanner toasts={toasts} onDismiss={dismissToast} />
      </div>
    </I18nProvider>
  );
}

export default App;
