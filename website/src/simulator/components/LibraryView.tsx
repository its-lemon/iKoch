import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  Bookmark,
  Check,
  ClipboardCopy,
  Edit3,
  Film,
  FolderOpen,
  FolderSearch,
  Gamepad2,
  LayoutGrid,
  Monitor,
  Pencil,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { api, toAssetUrl, toMediaUrl } from "../mockApi";

const IS_LINUX =
  typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent);
import { useI18n } from "../i18n";
import type { ClipMetadata, RecordingKind } from "../types";
import {
  formatBytes,
  formatBytesCompact,
  formatDate,
  formatDateCompact,
  formatDuration,
  localizeClipTitle,
  localizeGameName,
} from "../utils/format";
import { CustomSelect } from "./CustomSelect";

export type KindTab = "all" | RecordingKind | "favorites";
export type SortOrder = "newest" | "oldest" | "longest" | "largest";
export type GridColumnsChoice = "auto" | 2 | 3 | 4 | 5 | 6;

export interface LibraryPersistedState {
  kindTab: KindTab;
  gameFilter: string;
  searchQuery: string;
  sortOrder: SortOrder;
}

const COLUMNS_STORAGE_KEY = "ikoch_library_columns";
// Fixed-size overlay scrollbar: the thumb never grows or shrinks with the
// number of clips, so dragging it always needs the same mouse travel.
const SCROLLBAR_THUMB_HEIGHT = 56;
const SCROLLBAR_TRACK_INSET = 16;

type LibraryRow =
  | { type: "header"; key: string; label: string; count: number }
  | { type: "clip"; clip: ClipMetadata };

function loadStoredColumns(): GridColumnsChoice {
  try {
    const raw = localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (
      raw === "2" ||
      raw === "3" ||
      raw === "4" ||
      raw === "5" ||
      raw === "6"
    ) {
      return Number(raw) as 2 | 3 | 4 | 5 | 6;
    }
  } catch {
    // Ignore storage access errors
  }
  return "auto";
}

type ThumbObserver = (
  el: Element,
  onChange: (visible: boolean) => void
) => () => void;

// Only keep decoded thumbnails for cards close to the viewport. A large
// library can mount hundreds of cards while scrolling; leaving every <img>
// attached keeps hundreds of decoded bitmaps alive in WebView2.
function LazyClipThumb({
  src,
  alt,
  observe,
}: {
  src: string;
  alt: string;
  observe: ThumbObserver;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    return observe(el, setVisible);
  }, [observe]);

  return (
    <div ref={hostRef} className="h-full w-full">
      {visible ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-slate-900 via-slate-950 to-black" />
      )}
    </div>
  );
}

interface LibraryViewProps {
  clips: ClipMetadata[];
  loading: boolean;
  showCardSpecs?: boolean;
  persistedState: LibraryPersistedState;
  onPersistedStateChange: (next: LibraryPersistedState) => void;
  scrollTopRef: MutableRefObject<number>;
  visibleCountRef: MutableRefObject<number>;
  onRefresh: () => Promise<void>;
  onOpenEditor: (clip: ClipMetadata) => void;
  onClipUpdated: (clip: ClipMetadata) => void;
  onClipDeleted: (filePath: string) => void;
  onOpenFolder: () => void;
  onSelectMonitorOne: () => void;
  onOpenSettings: () => void;
  onNotify: (
    title: string,
    message: string,
    variant?: "success" | "error" | "info",
    action?: { label: string; onClick: () => void }
  ) => void;
}

export function LibraryView({
  clips,
  loading,
  showCardSpecs = true,
  persistedState,
  onPersistedStateChange,
  scrollTopRef,
  visibleCountRef,
  onRefresh,
  onOpenEditor,
  onClipUpdated,
  onClipDeleted,
  onOpenFolder,
  onSelectMonitorOne,
  onOpenSettings,
  onNotify,
}: LibraryViewProps) {
  const { lang, t } = useI18n();
  const { kindTab, gameFilter, searchQuery, sortOrder } = persistedState;
  const setKindTab = (v: KindTab) =>
    onPersistedStateChange({ ...persistedState, kindTab: v });
  const setGameFilter = (v: string) =>
    onPersistedStateChange({ ...persistedState, gameFilter: v });
  const setSearchQuery = (v: string) =>
    onPersistedStateChange({ ...persistedState, searchQuery: v });
  const setSortOrder = (v: SortOrder) =>
    onPersistedStateChange({ ...persistedState, sortOrder: v });

  const [gridColumns, setGridColumns] = useState<GridColumnsChoice>(() =>
    loadStoredColumns()
  );
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollbarTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollbarThumbRef = useRef<HTMLDivElement | null>(null);
  const scrollbarDragRef = useRef(false);
  const thumbObserverRef = useRef<IntersectionObserver | null>(null);
  const thumbListenersRef = useRef<
    Map<Element, (visible: boolean) => void>
  >(new Map());

  useEffect(() => {
    const root = gridContainerRef.current;
    if (!root) return;
    const listeners = thumbListenersRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          listeners.get(entry.target)?.(entry.isIntersecting);
        }
      },
      { root, rootMargin: "800px 0px" }
    );
    thumbObserverRef.current = observer;
    for (const el of listeners.keys()) observer.observe(el);
    return () => {
      observer.disconnect();
      thumbObserverRef.current = null;
    };
  }, []);

  const observeThumb = useCallback<ThumbObserver>((el, onChange) => {
    const listener = (visible: boolean) => onChange(visible);
    thumbListenersRef.current.set(el, listener);
    thumbObserverRef.current?.observe(el);
    return () => {
      thumbListenersRef.current.delete(el);
      thumbObserverRef.current?.unobserve(el);
    };
  }, []);

  const syncScrollbar = useCallback(() => {
    const el = gridContainerRef.current;
    const track = scrollbarTrackRef.current;
    const thumb = scrollbarThumbRef.current;
    if (!el || !track || !thumb) return;
    // While dragging, the thumb follows the pointer 1:1 (see handler below);
    // scroll-driven recalculation would fight the cursor.
    if (scrollbarDragRef.current) return;
    const trackHeight = Math.max(0, el.clientHeight - SCROLLBAR_TRACK_INSET);
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (trackHeight < SCROLLBAR_THUMB_HEIGHT + 24 || maxScroll < 2) {
      track.style.opacity = "0";
      track.style.pointerEvents = "none";
      return;
    }
    const maxTop = trackHeight - SCROLLBAR_THUMB_HEIGHT;
    const top = Math.min(
      maxTop,
      Math.max(0, (el.scrollTop / maxScroll) * maxTop)
    );
    thumb.style.height = `${SCROLLBAR_THUMB_HEIGHT}px`;
    thumb.style.transform = `translateY(${top}px)`;
    track.style.opacity = "1";
    track.style.pointerEvents = "auto";
  }, []);

  const handleScrollbarPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const el = gridContainerRef.current;
    const thumb = scrollbarThumbRef.current;
    if (!el || !thumb) return;
    const trackHeight = Math.max(1, el.clientHeight - SCROLLBAR_TRACK_INSET);
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    if (trackHeight <= SCROLLBAR_THUMB_HEIGHT) return;
    const maxTop = trackHeight - SCROLLBAR_THUMB_HEIGHT;
    const startY = e.clientY;
    const startTop = Math.min(
      maxTop,
      Math.max(0, (el.scrollTop / maxScroll) * maxTop)
    );

    scrollbarDragRef.current = true;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "grabbing";

    const onMove = (ev: PointerEvent) => {
      // Measure live: lazy-loaded cards can grow the list mid-drag. The thumb
      // height stays constant, so reaching the end never needs extra travel.
      const liveTrackHeight = Math.max(
        1,
        el.clientHeight - SCROLLBAR_TRACK_INSET
      );
      const liveMaxTop = Math.max(
        1,
        liveTrackHeight - SCROLLBAR_THUMB_HEIGHT
      );
      const liveMaxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const top = Math.min(
        liveMaxTop,
        Math.max(0, startTop + (ev.clientY - startY))
      );
      thumb.style.height = `${SCROLLBAR_THUMB_HEIGHT}px`;
      thumb.style.transform = `translateY(${top}px)`;
      el.scrollTop = (top / liveMaxTop) * liveMaxScroll;
    };
    const onUp = () => {
      scrollbarDragRef.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      syncScrollbar();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleScrollbarTrackClick = (
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    const el = gridContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const usable = Math.max(1, rect.height - SCROLLBAR_THUMB_HEIGHT);
    const ratio =
      (e.clientY - rect.top - SCROLLBAR_THUMB_HEIGHT / 2) / usable;
    el.scrollTop = Math.min(maxScroll, Math.max(0, ratio * maxScroll));
  };

  useLayoutEffect(() => {
    const targetScroll = scrollTopRef.current;
    if (targetScroll <= 0) return;
    const el = gridContainerRef.current;
    if (!el) return;
    el.scrollTop = targetScroll;
    const rafId = requestAnimationFrame(() => {
      if (gridContainerRef.current) {
        gridContainerRef.current.scrollTop = targetScroll;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [scrollTopRef]);

  const handleChangeGridColumns = (choice: GridColumnsChoice) => {
    setGridColumns(choice);
    try {
      localStorage.setItem(COLUMNS_STORAGE_KEY, String(choice));
    } catch {
      // Ignore storage access errors
    }
  };

  const [hoveredCardPath, setHoveredCardPath] = useState<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hoverVideoRef = useRef<HTMLVideoElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(() =>
    Math.max(36, visibleCountRef.current)
  );
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(
    null
  );
  const [contextMenu, setContextMenu] = useState<{
    clip: ClipMetadata;
    x: number;
    y: number;
    confirmDelete: boolean;
  } | null>(null);
  const [generatedThumbs, setGeneratedThumbs] = useState<
    Record<string, string>
  >({});
  const [thumbQueueTick, setThumbQueueTick] = useState(0);
  const attemptedThumbsRef = useRef<Set<string>>(new Set());
  const thumbQueueRunningRef = useRef(false);

  const releaseHoverVideo = () => {
    const vid = hoverVideoRef.current;
    if (vid) {
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
      hoverVideoRef.current = null;
    }
  };

  const handleOpenEditor = (clip: ClipMetadata) => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredCardPath(null);
    releaseHoverVideo();
    onOpenEditor(clip);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      releaseHoverVideo();
    };
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  // Automatically generate missing thumbnails strictly 1 clip at a time in a single queue.
  useEffect(() => {
    if (thumbQueueRunningRef.current) return;
    let cancelled = false;
    // Only queue clips that are actually mounted; generating thumbnails for an entire
    // large library on open was causing the Linux UI lag.
    const missing = clips
      .slice(0, visibleCount)
      .filter(
        (c) => !c.thumbnail_path && !attemptedThumbsRef.current.has(c.file_path)
      );
    if (missing.length === 0) return;

    thumbQueueRunningRef.current = true;
    (async () => {
      try {
        for (const item of missing.slice(0, 6)) {
          if (cancelled) break;
          attemptedThumbsRef.current.add(item.file_path);
          try {
            const ts =
              item.duration_sec > 1
                ? Math.min(item.duration_sec * 0.25, 1)
                : 0;
            const thumbPath = await api.ensureClipThumbnail(
              item.file_path,
              ts
            );
            if (cancelled) break;
            if (thumbPath) {
              setGeneratedThumbs((prev) => ({
                ...prev,
                [item.file_path]: thumbPath,
              }));
            }
          } catch {
            // Unreadable files are skipped gracefully.
          }
        }
      } finally {
        thumbQueueRunningRef.current = false;
        if (!cancelled) {
          // Re-run the effect so the next batch of six is processed too.
          setThumbQueueTick((tick) => tick + 1);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clips, thumbQueueTick, visibleCount]);

  const uniqueGames = useMemo(() => {
    const set = new Set<string>();
    for (const c of clips) {
      if (c.game_name?.trim()) set.add(c.game_name.trim());
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, lang === "en" ? "en" : "ru")
    );
  }, [clips, lang]);

  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = clips.filter((clip) => {
      if (kindTab === "favorites" && !clip.favorite) return false;
      if (kindTab === "clip" && clip.kind !== "clip") return false;
      if (kindTab === "session" && clip.kind !== "session") return false;
      if (gameFilter !== "all" && clip.game_name !== gameFilter) return false;
      if (q) {
        const hay = `${clip.title} ${clip.game_name} ${clip.tags.join(
          " "
        )}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (sortOrder) {
        case "oldest":
          return (
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
        case "longest":
          return b.duration_sec - a.duration_sec;
        case "largest":
          return b.file_size_bytes - a.file_size_bytes;
        case "newest":
        default:
          return (
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
      }
    });

    return filtered;
  }, [clips, kindTab, gameFilter, searchQuery, sortOrder]);

  const prevFilterKeyRef = useRef(
    `${searchQuery}\u0000${gameFilter}\u0000${kindTab}\u0000${sortOrder}`
  );

  useEffect(() => {
    const filterKey = `${searchQuery}\u0000${gameFilter}\u0000${kindTab}\u0000${sortOrder}`;
    if (prevFilterKeyRef.current === filterKey) return;
    prevFilterKeyRef.current = filterKey;
    visibleCountRef.current = 36;
    setVisibleCount(36);
  }, [searchQuery, gameFilter, kindTab, sortOrder, visibleCountRef]);

  const visibleClips = useMemo(
    () => filteredClips.slice(0, visibleCount),
    [filteredClips, visibleCount]
  );

  useLayoutEffect(() => {
    syncScrollbar();
  }, [syncScrollbar, visibleClips, gridColumns]);

  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(syncScrollbar);
    observer.observe(el);
    window.addEventListener("resize", syncScrollbar);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncScrollbar);
    };
  }, [syncScrollbar]);

  // Group cards into Medal-style day sections (Today / Yesterday / date).
  // Duration/size sorts stay a flat grid because day headers would not be
  // monotonic with the active sort order.
  const libraryRows = useMemo<LibraryRow[]>(() => {
    const grouped = sortOrder === "newest" || sortOrder === "oldest";
    if (!grouped) {
      return visibleClips.map((clip) => ({ type: "clip", clip }));
    }
    const groups = new Map<
      string,
      { key: string; date: Date; clips: ClipMetadata[] }
    >();
    for (const clip of visibleClips) {
      const date = new Date(clip.created_at);
      const safeDate = Number.isNaN(date.getTime()) ? new Date(0) : date;
      const key = `${safeDate.getFullYear()}-${safeDate.getMonth()}-${safeDate.getDate()}`;
      const existing = groups.get(key);
      if (existing) {
        existing.clips.push(clip);
      } else {
        groups.set(key, { key, date: safeDate, clips: [clip] });
      }
    }

    const direction = sortOrder === "oldest" ? 1 : -1;
    const ordered = [...groups.values()].sort(
      (a, b) => direction * (a.date.getTime() - b.date.getTime())
    );

    const startOfDay = (value: Date) =>
      new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const today = startOfDay(new Date());
    const dayMs = 86_400_000;
    const labelFor = (date: Date) => {
      const diffDays = Math.round((today - startOfDay(date)) / dayMs);
      if (diffDays === 0) return t.library.today;
      if (diffDays === 1) return t.library.yesterday;
      return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", {
        weekday: "short",
        day: "numeric",
        month: "long",
        year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      }).format(date);
    };

    const rows: LibraryRow[] = [];
    for (const group of ordered) {
      rows.push({
        type: "header",
        key: group.key,
        label: labelFor(group.date),
        count: group.clips.length,
      });
      for (const clip of group.clips) {
        rows.push({ type: "clip", clip });
      }
    }
    return rows;
  }, [visibleClips, sortOrder, lang, t.library.today, t.library.yesterday]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    const root = gridContainerRef.current;
    if (!sentinel || !root || visibleCount >= filteredClips.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          const next = Math.min(
            filteredClips.length,
            visibleCountRef.current + 36
          );
          visibleCountRef.current = next;
          setVisibleCount(next);
        }
      },
      { root, rootMargin: "320px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredClips.length, visibleCount]);

  const handleCopyForDiscord = async (clip: ClipMetadata) => {
    try {
      await api.copyClipToClipboard(clip.file_path);
      setCopiedPath(clip.file_path);
      window.setTimeout(() => {
        setCopiedPath((prev) => (prev === clip.file_path ? null : prev));
      }, 2200);
      onNotify(
        t.library.copiedTitle,
        t.library.copiedMsg(clip.title),
        "success"
      );
    } catch (err) {
      onNotify(t.library.copyError, String(err), "error");
    }
  };

  const handleToggleFavorite = async (clip: ClipMetadata) => {
    try {
      const updated = await api.toggleClipFavorite(clip.file_path);
      onClipUpdated(updated);
    } catch (err) {
      onNotify(t.library.favError, String(err), "error");
    }
  };

  const handleSubmitRename = async (clip: ClipMetadata) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    try {
      const updated = await api.renameClip(clip.file_path, trimmed);
      onClipUpdated(updated);
      setRenamingPath(null);
      onNotify(t.library.renamedTitle, updated.title, "success");
    } catch (err) {
      onNotify(t.library.renameError, String(err), "error");
    }
  };

  const handleDelete = async (clip: ClipMetadata) => {
    try {
      const trashId = await api.deleteClip(clip.file_path);
      onClipDeleted(clip.file_path);
      setConfirmDeletePath(null);
      setContextMenu(null);
      onNotify(t.library.deletedTitle, clip.title, "info", {
        label: t.library.undoDelete,
        onClick: () => {
          void (async () => {
            try {
              await api.restoreTrashEntry(trashId);
              await onRefresh();
              onNotify(t.library.restoredTitle, clip.title, "success");
            } catch (err) {
              onNotify(t.library.restoreError, String(err), "error");
            }
          })();
        },
      });
    } catch (err) {
      onNotify(t.library.deleteError, String(err), "error");
    }
  };

  const handleRevealInExplorer = async (clip: ClipMetadata) => {
    try {
      await api.revealClipInExplorer(clip.file_path);
    } catch (err) {
      onNotify(t.library.revealError, String(err), "error");
    }
  };

  const gameOptions = [
    { value: "all", label: t.library.allGames },
    ...uniqueGames.map((g) => ({ value: g, label: localizeGameName(g, lang) })),
  ];

  const sortOptions: { value: SortOrder; label: string }[] = [
    { value: "newest", label: t.library.sortNewest },
    { value: "oldest", label: t.library.sortOldest },
    { value: "longest", label: t.library.sortLongest },
    { value: "largest", label: t.library.sortLargest },
  ];

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[var(--bg-app)]">
      {/* Header & Filter Bar */}
      <div className="border-b border-white/[0.06] bg-[var(--bg-panel)] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              {t.library.title}
            </h1>
            <p className="text-xs text-slate-400">
              {t.library.stats(clips.length, filteredClips.length)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenFolder}
              title={t.library.openFolderHint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1] hover:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
              {t.library.openFolder}
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              title={t.library.refreshHint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              {t.library.refresh}
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-white/[0.04] p-1">
            {(
              [
                ["all", t.library.tabAll],
                ["clip", t.library.tabClips],
                ["session", t.library.tabSessions],
                ["favorites", t.library.tabFavorites],
              ] as [KindTab, string][]
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setKindTab(tabId)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  kindTab === tabId
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.library.searchPlaceholder}
              className="w-full rounded-xl bg-white/[0.04] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 ring-1 ring-white/[0.06] outline-none transition focus:bg-white/[0.06] focus:ring-[rgb(var(--accent-rgb)/0.6)]"
            />
          </div>

          <div className="flex items-center rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06]">
            <Gamepad2 className="ml-2.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            <CustomSelect
              variant="embedded"
              value={gameFilter}
              options={gameOptions}
              onChange={setGameFilter}
              className="w-36"
              menuMinWidth={180}
            />
          </div>

          <CustomSelect
            value={sortOrder}
            options={sortOptions}
            onChange={(val) => setSortOrder(val as SortOrder)}
            className="w-40"
            menuMinWidth={170}
          />

          <div
            className="ml-auto inline-flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-1 ring-1 ring-white/[0.06]"
            title={t.library.columnsLabel}
          >
            <LayoutGrid className="mx-1.5 h-3.5 w-3.5 text-slate-400" />
            {(["auto", 2, 3, 4, 5, 6] as GridColumnsChoice[]).map((col) => (
              <button
                key={String(col)}
                type="button"
                onClick={() => handleChangeGridColumns(col)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  gridColumns === col
                    ? "bg-[var(--accent)] text-white shadow-sm"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
                }`}
              >
                {col === "auto" ? t.library.columnsAuto : col}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="relative flex min-h-0 flex-1">
      <div
        ref={gridContainerRef}
        onScroll={(e) => {
          scrollTopRef.current = e.currentTarget.scrollTop;
          if (contextMenu) setContextMenu(null);
          syncScrollbar();
        }}
        className="library-scroll-clean flex-1 overflow-y-auto p-6"
      >
        {filteredClips.length === 0 ? (
          <div className="flex h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.02] p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.05]">
              <Film className="h-6 w-6 text-[var(--accent-hover)]" />
            </div>
            <div className="text-sm font-bold text-white">
              {t.library.emptyTitle}
            </div>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
              {t.library.emptyDesc}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onSelectMonitorOne}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-[var(--accent-hover)]"
              >
                <Monitor className="h-3.5 w-3.5" />
                {t.library.enableScreenCapture}
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.1] hover:text-white"
              >
                <Settings className="h-3.5 w-3.5" />
                {t.library.goSettings}
              </button>
            </div>
          </div>
        ) : (
          <>
          <div
            className={`grid grid-cols-1 ${
              gridColumns === 6 ? "gap-3" : "gap-5"
            } ${
              gridColumns === 2
                ? "sm:grid-cols-2"
                : gridColumns === 3
                  ? "sm:grid-cols-2 lg:grid-cols-3"
                  : gridColumns === 4
                    ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                    : gridColumns === 5
                      ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
                      : gridColumns === 6
                        ? "sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
                        : "md:grid-cols-2 xl:grid-cols-3"
            }`}
          >
            {libraryRows.map((row) => {
              if (row.type === "header") {
                return (
                  <div
                    key={`day-${row.key}`}
                    className="sticky top-0 z-10 col-span-full -mx-2 flex items-center gap-3 bg-[var(--bg-app)] px-2 py-2 shadow-[0_10px_18px_-10px_var(--bg-app)]"
                  >
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
                      {row.label}
                    </span>
                    <span className="h-px min-w-6 flex-1 bg-gradient-to-r from-white/15 via-white/[0.06] to-transparent" />
                    <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-400 ring-1 ring-white/[0.05]">
                      {row.count}
                    </span>
                  </div>
                );
              }
              const clip = row.clip;
              const thumbSrc =
                clip.thumbnail_path || generatedThumbs[clip.file_path] || null;
              const isHovered = hoveredCardPath === clip.file_path;
              const isCopied = copiedPath === clip.file_path;
              const isRenaming = renamingPath === clip.file_path;
              const isConfirmDelete = confirmDeletePath === clip.file_path;
              const isCompactGrid =
                gridColumns === 4 || gridColumns === 5 || gridColumns === 6;
              const isDenseGrid = gridColumns === 6;

              return (
                <div
                  key={clip.id || clip.file_path}
                  onMouseEnter={() => {
                    if (hoverTimerRef.current !== null) {
                      window.clearTimeout(hoverTimerRef.current);
                    }
                    const path = clip.file_path;
                    hoverTimerRef.current = window.setTimeout(() => {
                      hoverTimerRef.current = null;
                      setHoveredCardPath(path);
                    }, IS_LINUX ? 420 : 240);
                  }}
                  onMouseLeave={() => {
                    if (hoverTimerRef.current !== null) {
                      window.clearTimeout(hoverTimerRef.current);
                      hoverTimerRef.current = null;
                    }
                    releaseHoverVideo();
                    setHoveredCardPath((prev) =>
                      prev === clip.file_path ? null : prev
                    );
                    setConfirmDeletePath((prev) =>
                      prev === clip.file_path ? null : prev
                    );
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const x = Math.min(e.clientX, window.innerWidth - 236);
                    const y = Math.min(e.clientY, window.innerHeight - 260);
                    setContextMenu({
                      clip,
                      x: Math.max(8, x),
                      y: Math.max(8, y),
                      confirmDelete: false,
                    });
                  }}
                  className="clip-card-perf group flex flex-col overflow-hidden rounded-2xl bg-[var(--bg-card,rgba(255,255,255,0.03))] ring-1 ring-[var(--border-subtle,rgba(255,255,255,0.06))] transition-[transform,box-shadow,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:ring-[rgb(var(--accent-rgb)/0.55)] active:translate-y-0"
                >
                  {/* Large 16:9 Thumbnail & Live Hover Video Preview */}
                  <div
                    onClick={() => handleOpenEditor(clip)}
                    className="relative aspect-video cursor-pointer overflow-hidden bg-black"
                  >
                    {thumbSrc ? (
                      <LazyClipThumb
                        src={toAssetUrl(
                          thumbSrc,
                          `${clip.file_size_bytes}-${Math.round(clip.duration_sec * 100)}`
                        )}
                        alt={clip.title}
                        observe={observeThumb}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-black">
                        <Film className="h-8 w-8 text-slate-600" />
                      </div>
                    )}

                    {isHovered && (
                      <video
                        ref={hoverVideoRef}
                        key={`${clip.file_path}-${clip.file_size_bytes}`}
                        src={toMediaUrl(
                          clip.file_path,
                          `${clip.file_size_bytes}-${Math.round(clip.duration_sec * 100)}`
                        )}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload={IS_LINUX ? "metadata" : "auto"}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    )}

                    {/* Top-left Status Badges */}
                    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
                      {clip.kind === "session" && (
                        <span className="rounded-md bg-violet-600/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          {t.library.sessionBadge}
                        </span>
                      )}
                      {clip.favorite && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/95 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                          <Star className="h-2.5 w-2.5 fill-current" />
                        </span>
                      )}
                      {clip.is_edited && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-500/95 px-2 py-0.5 text-[10px] font-bold text-slate-950"
                          title={t.library.editedHint}
                        >
                          <Scissors className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>

                    {clip.markers.length > 0 && (
                      <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-1 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Bookmark className="h-2.5 w-2.5 fill-current" />
                        {clip.markers.length}
                      </div>
                    )}

                    {/* Hover Floating Quick Actions Bar */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute bottom-9 flex translate-y-1 items-center justify-center opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover:translate-y-0 group-hover:opacity-100 ${
                        isDenseGrid ? "inset-x-2 gap-1" : "inset-x-3 gap-1.5"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenEditor(clip)}
                        title={t.library.editBtn}
                        className={`inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] ${
                          isDenseGrid ? "px-2" : "px-3"
                        }`}
                      >
                        <Play className="h-3 w-3 fill-current" />
                        {!isDenseGrid && t.library.editBtn}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyForDiscord(clip)}
                        title={t.library.copyHint}
                        className={`inline-flex items-center gap-1 rounded-xl py-1.5 text-xs font-semibold transition-colors ${
                          isDenseGrid ? "px-2" : "px-2.5"
                        } ${
                          isCopied
                            ? "bg-emerald-600 text-white"
                            : "bg-black/80 text-slate-100 hover:bg-emerald-600 hover:text-white"
                        }`}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" />
                        )}
                        {!isDenseGrid && t.library.copyCtrlV}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(clip)}
                        title={
                          clip.favorite ? t.library.favRemove : t.library.favAdd
                        }
                        className={`rounded-xl p-1.5 transition-colors ${
                          clip.favorite
                            ? "bg-amber-500 text-slate-950"
                            : "bg-black/80 text-slate-200 hover:bg-amber-500 hover:text-slate-950"
                        }`}
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            clip.favorite ? "fill-current" : ""
                          }`}
                        />
                      </button>
                    </div>

                    {/* Bottom overlay stats + Duration pill */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/90 via-black/40 to-transparent px-3 pb-2.5 pt-8 text-[11px] font-medium text-slate-200">
                      {showCardSpecs ? (
                        <span className="truncate text-[10px] text-slate-300/90">
                          {clip.width}x{clip.height} • {clip.fps} fps
                        </span>
                      ) : (
                        <span />
                      )}
                      <span className="rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white ring-1 ring-white/10">
                        {formatDuration(clip.duration_sec)}
                      </span>
                    </div>
                  </div>

                  {/* Clean Metadata Footer */}
                  <div
                    className={`flex items-center justify-between gap-2 py-3 ${
                      isDenseGrid ? "px-2.5" : "px-3.5"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                void handleSubmitRename(clip);
                              } else if (e.key === "Escape") {
                                setRenamingPath(null);
                              }
                            }}
                            className="min-w-0 flex-1 rounded-lg bg-black/60 px-2 py-1 text-xs font-semibold text-white ring-1 ring-[var(--accent)] outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSubmitRename(clip)}
                            className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-500"
                            title={t.library.saveName}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingPath(null)}
                            className="rounded-lg bg-white/[0.08] p-1 text-slate-300 hover:text-white"
                            title={t.library.cancel}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h3
                          onClick={() => handleOpenEditor(clip)}
                          className="cursor-pointer truncate text-sm font-semibold text-[var(--text-primary)] transition hover:text-[var(--accent-hover)]"
                          title={localizeClipTitle(clip.title, lang)}
                        >
                          {localizeClipTitle(clip.title, lang)}
                        </h3>
                      )}

                      {isCompactGrid ? (
                        <div className="mt-1 space-y-0.5 text-[11px] text-[var(--text-secondary,rgb(148,163,184))]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="min-w-0 truncate font-medium text-[var(--accent-hover)]">
                              {localizeGameName(clip.game_name, lang)}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] opacity-80">
                              {formatBytesCompact(clip.file_size_bytes, lang)}
                            </span>
                          </div>
                          <div className="truncate text-[10px] opacity-75">
                            {formatDateCompact(clip.created_at)}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-[var(--text-secondary,rgb(148,163,184))]">
                          <span className="truncate font-medium text-[var(--accent-hover)]">
                            {localizeGameName(clip.game_name, lang)}
                          </span>
                          <span className="shrink-0">•</span>
                          <span className="shrink-0">
                            {formatDate(clip.created_at, lang)}
                          </span>
                          <span className="shrink-0">•</span>
                          <span className="shrink-0 font-mono opacity-80">
                            {formatBytes(clip.file_size_bytes, lang)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Subtle rename / delete controls on hover */}
                    <div className="flex shrink-0 items-center gap-1 opacity-60 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingPath(clip.file_path);
                          setRenameValue(clip.title);
                        }}
                        title={t.library.renameTitle}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.08] hover:text-white"
                      >
                        {isRenaming ? (
                          <Edit3 className="h-3.5 w-3.5 text-[var(--accent-hover)]" />
                        ) : (
                          <Pencil className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {isConfirmDelete ? (
                        <button
                          type="button"
                          onClick={() => void handleDelete(clip)}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
                        >
                          {t.library.deleteConfirmBtn}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePath(clip.file_path)}
                          title={t.library.deleteBtn}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {visibleCount < filteredClips.length && (
            <div ref={loadMoreSentinelRef} className="h-10 w-full" />
          )}
          </>
        )}
      </div>

      {/* Fixed-size accent scrollbar (native bar hidden to avoid layout shift) */}
      <div
        ref={scrollbarTrackRef}
        onClick={handleScrollbarTrackClick}
        style={{ width: "var(--scrollbar-width)" }}
        className="absolute inset-y-2 right-1 z-20 rounded-full border border-black/35 bg-black/30 opacity-0 ring-1 ring-white/20 backdrop-blur-[2px] transition-opacity duration-200 hover:bg-black/40 hover:ring-white/30"
        aria-hidden="true"
      >
        <div
          ref={scrollbarThumbRef}
          onPointerDown={handleScrollbarPointerDown}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 top-0 h-14 cursor-grab rounded-full bg-[var(--accent)] bg-gradient-to-b from-white/30 via-transparent to-black/25 shadow-[0_0_0_1px_rgba(0,0,0,0.55),0_0_0_2px_rgba(255,255,255,0.24),0_0_14px_var(--accent-soft)] will-change-transform transition-[background-color,box-shadow] hover:bg-[var(--accent-hover)] active:cursor-grabbing"
        />
      </div>
      </div>

      {/* Custom Floating Clip Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          style={{
            left: contextMenu.x,
            top: contextMenu.y,
            backgroundColor: "var(--bg-card, #131826)",
          }}
          className="ikoch-menu-in fixed z-50 w-56 overflow-hidden rounded-xl border border-white/[0.09] bg-[#131826] p-1.5 ring-1 ring-white/15 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              const c = contextMenu.clip;
              setContextMenu(null);
              handleOpenEditor(c);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition hover:bg-white/[0.08]"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent-hover)]" />
            {t.library.ctxOpenEditor}
          </button>

          <button
            type="button"
            onClick={() => {
              const c = contextMenu.clip;
              setContextMenu(null);
              void handleCopyForDiscord(c);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition hover:bg-white/[0.08]"
          >
            <ClipboardCopy className="h-3.5 w-3.5 text-emerald-400" />
            {t.library.ctxCopyFile}
          </button>

          <button
            type="button"
            onClick={() => {
              const c = contextMenu.clip;
              setContextMenu(null);
              void handleRevealInExplorer(c);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition hover:bg-white/[0.08]"
          >
            <FolderSearch className="h-3.5 w-3.5 text-amber-400" />
            {t.library.ctxRevealInFolder}
          </button>

          <button
            type="button"
            onClick={() => {
              const c = contextMenu.clip;
              setContextMenu(null);
              void handleToggleFavorite(c);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition hover:bg-white/[0.08]"
          >
            <Star
              className={`h-3.5 w-3.5 ${
                contextMenu.clip.favorite
                  ? "fill-amber-400 text-amber-400"
                  : "text-amber-400"
              }`}
            />
            {contextMenu.clip.favorite
              ? t.library.ctxRemoveFav
              : t.library.ctxAddFav}
          </button>

          <button
            type="button"
            onClick={() => {
              const c = contextMenu.clip;
              setContextMenu(null);
              setRenamingPath(c.file_path);
              setRenameValue(c.title);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition hover:bg-white/[0.08]"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-300" />
            {t.library.ctxRename}
          </button>

          <div className="my-1 border-t border-white/[0.08]" />

          {contextMenu.confirmDelete ? (
            <button
              type="button"
              onClick={() => void handleDelete(contextMenu.clip)}
              className="flex w-full items-center gap-2.5 rounded-lg bg-rose-600/90 px-2.5 py-2 text-left text-xs font-bold text-white transition hover:bg-rose-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t.library.ctxDeleteConfirm}
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setContextMenu((prev) =>
                  prev ? { ...prev, confirmDelete: true } : prev
                )
              }
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-400" />
              {t.library.ctxDelete}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
