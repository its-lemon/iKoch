import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Plus,
  Redo2,
  Scissors,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useI18n } from "../i18n";
import type {
  AppLanguage,
  SegmentRange,
  SessionMarker,
  TrackWaveform,
} from "../types";
import { formatTimePrecise, trackDisplayName, trackKindKey } from "../utils/format";
import {
  MUTED_WAVEFORM_STOPS,
  trackTheme,
  waveformHeightScale,
  type TrackTheme,
} from "../utils/trackTheme";
import { sliderFillStyle } from "./AccentSlider";

interface TimelinePanelProps {
  durationSec: number;
  currentTime: number;
  markers: SessionMarker[];
  waveforms: TrackWaveform[];
  segments: SegmentRange[];
  selectedSegmentIdx: number;
  loadingMedia: boolean;
  trackLevels?: Record<string, { volume: number; muted: boolean }>;
  highlightedTrackKey?: string | null;
  collapsedTrackKeys?: string[];
  onToggleTrackCollapsed?: (key: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onInteractionStart?: () => void;
  onSeek: (sec: number) => void;
  onSelectSegment: (idx: number) => void;
  onChangeSegments: (next: SegmentRange[]) => void;
  onSplitAtPlayhead: () => void;
}

// Canvas waveforms avoid hundreds of DOM nodes being reconciled on every
// playhead tick (20 Hz); WebKitGTK on Linux benefits the most from this.
function WaveformCanvas({
  peaks,
  theme,
  scale,
  muted,
  height,
}: {
  peaks: number[];
  theme: TrackTheme;
  scale: number;
  muted: boolean;
  height: number;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const draw = () => {
      const width = Math.max(1, Math.floor(wrap.clientWidth));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.max(1, Math.round(width * dpr));
      const pixelHeight = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const n = peaks.length;
      if (n === 0) return;
      let trackMax = 0;
      for (const v of peaks) {
        if (v > trackMax) trackMax = v;
      }
      const [bottom, mid, top] = muted ? MUTED_WAVEFORM_STOPS : theme.stops;
      ctx.globalAlpha = muted ? 0.4 : 1;
      const grad = ctx.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, bottom);
      grad.addColorStop(0.55, mid);
      grad.addColorStop(1, top);
      ctx.fillStyle = grad;

      const slot = width / n;
      const gap = slot > 3 ? 1.5 : 0.5;
      const barWidth = Math.max(1, slot - gap);
      for (let i = 0; i < n; i += 1) {
        const amp = peaks[i] ?? 0;
        const norm =
          trackMax > 0.0005
            ? Math.pow(Math.max(0, amp) / trackMax, 0.55)
            : 0;
        const barHeight =
          scale <= 0.001
            ? 1
            : Math.max(1, Math.min(height, norm * height * scale));
        const x = i * slot + (slot - barWidth) / 2;
        const y = (height - barHeight) / 2;
        ctx.fillRect(x, y, barWidth, barHeight);
      }
    };

    draw();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(draw);
      observer.observe(wrap);
    } else {
      window.addEventListener("resize", draw);
    }
    return () => {
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", draw);
    };
  }, [peaks, theme, scale, muted, height]);

  return (
    <div
      ref={wrapRef}
      style={{ height }}
      className="w-full overflow-hidden"
    >
      <canvas ref={canvasRef} style={{ height }} className="block w-full" />
    </div>
  );
}

interface MaskSpan {
  left: number;
  width: number;
}

// Time ranges outside every kept segment, expressed as percentages of the clip.
function outsideSegmentSpans(
  segments: SegmentRange[],
  durationSec: number
): MaskSpan[] {
  const dur = Math.max(durationSec, 0.001);
  const kept = segments
    .map((seg) => {
      const start = Math.max(0, Math.min(dur, seg.start_sec));
      const end = Math.max(0, Math.min(dur, seg.end_sec));
      return [start, end] as [number, number];
    })
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const span of kept) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) {
      last[1] = Math.max(last[1], span[1]);
    } else {
      merged.push([span[0], span[1]]);
    }
  }

  const gaps: MaskSpan[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      gaps.push({
        left: (cursor / dur) * 100,
        width: ((start - cursor) / dur) * 100,
      });
    }
    cursor = Math.max(cursor, end);
  }
  if (cursor < dur) {
    gaps.push({
      left: (cursor / dur) * 100,
      width: ((dur - cursor) / dur) * 100,
    });
  }
  return gaps;
}

function KeptRegionMask({ spans }: { spans: MaskSpan[] }) {
  if (spans.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {spans.map((gap, idx) => (
        <div
          key={idx}
          style={{ left: `${gap.left}%`, width: `${gap.width}%` }}
          className="absolute inset-y-0 bg-black/65"
        />
      ))}
    </div>
  );
}

const WaveformLanes = memo(function WaveformLanes({
  waveforms,
  lang,
  segments,
  durationSec,
  loadingMedia,
  loadingLabel,
  noAudioLabel,
  collapseHint,
  expandHint,
  trackLevels,
  highlightedTrackKey,
  collapsedTrackKeys,
  onToggleTrackCollapsed,
}: {
  waveforms: TrackWaveform[];
  lang: AppLanguage;
  segments: SegmentRange[];
  durationSec: number;
  loadingMedia: boolean;
  loadingLabel: string;
  noAudioLabel: string;
  collapseHint: string;
  expandHint: string;
  trackLevels?: Record<string, { volume: number; muted: boolean }>;
  highlightedTrackKey?: string | null;
  collapsedTrackKeys?: string[];
  onToggleTrackCollapsed?: (key: string) => void;
}) {
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const hasManyTracks = waveforms.length > 3;
  const [localCollapsed, setLocalCollapsed] = useState<Record<string, boolean>>(
    {}
  );
  const collapsedSet = useMemo(() => {
    if (collapsedTrackKeys) return new Set(collapsedTrackKeys);
    return new Set(
      Object.keys(localCollapsed).filter((key) => localCollapsed[key])
    );
  }, [collapsedTrackKeys, localCollapsed]);
  const outsideSpans = useMemo(
    () => outsideSegmentSpans(segments, durationSec),
    [segments, durationSec]
  );

  // Reset to the first track when loading another clip or media.
  useEffect(() => {
    if (lanesRef.current) lanesRef.current.scrollTop = 0;
  }, [waveforms]);

  // When hovering a mixer card, bring its waveform lane into view if the
  // scrollable timeline list is scrolled away from it.
  useEffect(() => {
    if (!highlightedTrackKey || !hasManyTracks) return;
    const list = lanesRef.current;
    if (!list) return;
    const target = Array.from(list.children).find(
      (child) => child.getAttribute("data-track-key") === highlightedTrackKey
    ) as HTMLElement | undefined;
    if (!target) return;
    // Measure against the scroll container, not offsetParent: the lane's
    // offsetTop is relative to a positioned ancestor outside the list.
    const listRect = list.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const top = targetRect.top - listRect.top + list.scrollTop;
    const bottom = top + targetRect.height;
    if (top < list.scrollTop) {
      list.scrollTop = top;
    } else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight;
    }
  }, [highlightedTrackKey, hasManyTracks]);

  const toggleCollapsed = (key: string) => {
    if (onToggleTrackCollapsed) {
      onToggleTrackCollapsed(key);
      return;
    }
    setLocalCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      ref={lanesRef}
      onPointerDown={(e) => {
        if (!hasManyTracks) return;
        const el = lanesRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const scrollbarWidth = el.offsetWidth - el.clientWidth;
        // Clicking/dragging the lane list scrollbar must not seek the timeline
        // or flash the red playhead at the far right edge.
        if (scrollbarWidth > 0 && e.clientX >= rect.left + el.clientWidth) {
          e.stopPropagation();
        }
      }}
      className={`space-y-1 ${
        hasManyTracks ? "max-h-[164px] overflow-y-auto pr-1" : ""
      }`}
    >
      {waveforms.length === 0 ? (
        <div className="flex h-12 items-center justify-center rounded-lg bg-white/[0.025] text-xs text-slate-500">
          {loadingMedia ? loadingLabel : noAudioLabel}
        </div>
      ) : (
        waveforms.map((wf, idx) => {
          const key = trackKindKey(wf.kind);
          const theme = trackTheme(idx);
          const level = trackLevels?.[key];
          const muted = Boolean(level?.muted);
          const scale = level ? waveformHeightScale(level.volume) : 1;
          const isCollapsed = collapsedSet.has(key);
          const isHighlighted = highlightedTrackKey === key;
          const isDimmed = Boolean(highlightedTrackKey) && !isHighlighted;
          return (
            <div
              key={`${wf.stream_ordinal}-${JSON.stringify(wf.kind)}`}
              data-track-key={key}
              className={`rounded-lg px-2 transition-colors ${
                isCollapsed ? "py-0.5" : "py-1"
              } ${
                isHighlighted
                  ? "bg-[rgb(var(--accent-rgb)/0.2)] ring-1 ring-[var(--accent-hover)]"
                  : isDimmed
                    ? "bg-white/[0.015] opacity-55"
                    : "bg-white/[0.025]"
              }`}
            >
              <div
                className={`flex items-center justify-between gap-1.5 text-[10px] font-medium ${
                  isCollapsed ? "" : "mb-0.5"
                }`}
              >
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapsed(key);
                  }}
                  title={isCollapsed ? expandHint : collapseHint}
                  aria-expanded={!isCollapsed}
                  className="flex min-w-0 items-center gap-1 rounded px-0.5 text-left text-slate-300 transition-colors hover:text-white"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3 w-3 shrink-0 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-3 w-3 shrink-0 text-slate-500" />
                  )}
                  <span
                    className={`truncate ${
                      muted ? "text-slate-500" : ""
                    }`}
                  >
                    {trackDisplayName(wf.kind, wf.label, lang)}
                  </span>
                </button>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[9px] font-semibold ring-1 ${theme.badge} ${
                    muted ? "opacity-65" : ""
                  }`}
                >
                  #{idx + 1}
                </span>
              </div>
              <div className="relative">
                <WaveformCanvas
                  peaks={wf.peaks}
                  theme={theme}
                  scale={scale}
                  muted={muted}
                  height={isCollapsed ? 6 : 24}
                />
                <KeptRegionMask spans={outsideSpans} />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
});

type DragAction =
  | { type: "scrub" }
  | { type: "edge_start"; idx: number }
  | { type: "edge_end"; idx: number };

export function TimelinePanel({
  durationSec,
  currentTime,
  markers,
  waveforms,
  segments,
  selectedSegmentIdx,
  loadingMedia,
  trackLevels,
  highlightedTrackKey,
  collapsedTrackKeys,
  onToggleTrackCollapsed,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onInteractionStart,
  onSeek,
  onSelectSegment,
  onChangeSegments,
  onSplitAtPlayhead,
}: TimelinePanelProps) {
  const { lang, t } = useI18n();
  const [zoom, setZoom] = useState(1);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragAction | null>(null);

  const safeDur = Math.max(durationSec, 0.1);

  const displayWaveforms = useMemo(() => {
    const stems = waveforms.filter((w) => w.kind !== "audio_mixed");
    return stems.length > 0 ? stems : waveforms;
  }, [waveforms]);

  const timeFromClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Number((frac * safeDur).toFixed(2));
  };

  // Global mouse/pointer drag tracking for scrubbing and draggable trim handles.
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const action = dragRef.current;
      if (!action) return;
      const t = timeFromClientX(e.clientX);
      if (action.type === "scrub") {
        onSeek(t);
      } else if (action.type === "edge_start") {
        const seg = segments[action.idx];
        if (!seg) return;
        const clamped = Math.min(Math.max(0, t), seg.end_sec - 0.15);
        onChangeSegments(
          segments.map((s, i) =>
            i === action.idx
              ? { ...s, start_sec: Number(clamped.toFixed(2)) }
              : s
          )
        );
        onSeek(clamped);
      } else if (action.type === "edge_end") {
        const seg = segments[action.idx];
        if (!seg) return;
        const clamped = Math.max(
          seg.start_sec + 0.15,
          Math.min(safeDur, t)
        );
        onChangeSegments(
          segments.map((s, i) =>
            i === action.idx
              ? { ...s, end_sec: Number(clamped.toFixed(2)) }
              : s
          )
        );
        onSeek(clamped);
      }
    };

    const handleUp = () => {
      dragRef.current = null;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [onChangeSegments, onSeek, safeDur, segments]);

  const setSegmentInAtCursor = () => {
    const seg = segments[selectedSegmentIdx];
    if (!seg) return;
    onInteractionStart?.();
    const clamped = Math.min(Math.max(0, currentTime), seg.end_sec - 0.15);
    const next = segments.map((s, idx) =>
      idx === selectedSegmentIdx
        ? { ...s, start_sec: Number(clamped.toFixed(2)) }
        : s
    );
    onChangeSegments(next);
  };

  const setSegmentOutAtCursor = () => {
    const seg = segments[selectedSegmentIdx];
    if (!seg) return;
    onInteractionStart?.();
    const clamped = Math.max(
      seg.start_sec + 0.15,
      Math.min(safeDur, currentTime)
    );
    const next = segments.map((s, idx) =>
      idx === selectedSegmentIdx
        ? { ...s, end_sec: Number(clamped.toFixed(2)) }
        : s
    );
    onChangeSegments(next);
  };

  const removeSegment = (idx: number) => {
    if (segments.length <= 1) return;
    onInteractionStart?.();
    const next = segments.filter((_, i) => i !== idx);
    onChangeSegments(next);
    onSelectSegment(Math.max(0, idx - 1));
  };

  const addSegmentAfterCursor = () => {
    onInteractionStart?.();
    const start = Math.min(
      Math.max(0, currentTime),
      Math.max(0, safeDur - 0.5)
    );
    const end = Math.min(safeDur, start + Math.min(5, safeDur - start));
    const next = [
      ...segments,
      {
        start_sec: Number(start.toFixed(2)),
        end_sec: Number(end.toFixed(2)),
      },
    ].sort((a, b) => a.start_sec - b.start_sec);
    onChangeSegments(next);
    onSelectSegment(next.length - 1);
  };

  const snapAroundMarker = (marker: SessionMarker) => {
    onInteractionStart?.();
    const s = Math.max(0, marker.timestamp_sec - 10);
    const e = Math.min(safeDur, marker.timestamp_sec + 5);
    onChangeSegments([
      { start_sec: Number(s.toFixed(2)), end_sec: Number(e.toFixed(2)) },
    ]);
    onSelectSegment(0);
    onSeek(marker.timestamp_sec);
  };

  const playheadPct = Math.min(
    100,
    Math.max(0, (currentTime / safeDur) * 100)
  );

  return (
    <div className="shrink-0 rounded-2xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-white/[0.06]">
      {/* Timeline toolbar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[rgb(var(--accent-rgb)/0.2)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-hover)] transition hover:bg-[var(--accent)] hover:text-white"
            title={t.timeline.splitHint}
          >
            <Scissors className="h-3.5 w-3.5" />
            {t.timeline.split}
          </button>

          <button
            type="button"
            onClick={setSegmentInAtCursor}
            className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1]"
            title={t.timeline.setInHint}
          >
            {t.timeline.setIn}
          </button>

          <button
            type="button"
            onClick={setSegmentOutAtCursor}
            className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-white/[0.1]"
            title={t.timeline.setOutHint}
          >
            {t.timeline.setOut}
          </button>

          <button
            type="button"
            onClick={addSegmentAfterCursor}
            className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-white/[0.1] hover:text-white"
            title={t.timeline.addSegmentHint}
          >
            <Plus className="h-3.5 w-3.5" />
            {t.timeline.addSegment.replace(/^\+\s*/, "")}
          </button>

          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={t.timeline.undoHint}
              className="rounded-lg bg-white/[0.05] p-1.5 text-slate-300 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title={t.timeline.redoHint}
              className="rounded-lg bg-white/[0.05] p-1.5 text-slate-300 transition hover:bg-white/[0.1] hover:text-white disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))
            }
            className="rounded p-1 hover:bg-white/[0.07] hover:text-white"
            title="Zoom -"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={1}
            max={8}
            step={0.5}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={sliderFillStyle(zoom, 1, 8)}
            className="ikoch-slider w-20"
          />
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(8, Number((z + 0.5).toFixed(1))))
            }
            className="rounded p-1 hover:bg-white/[0.07] hover:text-white"
            title="Zoom +"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <span className="w-7 font-mono text-[11px] text-slate-300">
            {zoom}x
          </span>
        </div>
      </div>

      {/* Clickable Bookmark Chips (F8 markers) */}
      {markers.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-amber-400/90">
            {t.timeline.markersRowLabel}
          </span>
          {markers.map((m) => (
            <div
              key={m.id}
              className="inline-flex items-center overflow-hidden rounded-lg bg-amber-500/10 text-[11px] ring-1 ring-amber-500/25"
            >
              <button
                type="button"
                onClick={() => onSeek(m.timestamp_sec)}
                className="inline-flex items-center gap-1 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-500/20"
                title={formatTimePrecise(m.timestamp_sec)}
              >
                <Bookmark className="h-3 w-3 fill-amber-400 text-amber-400" />
                {m.label} ({formatTimePrecise(m.timestamp_sec)})
              </button>
              <button
                type="button"
                onClick={() => snapAroundMarker(m)}
                className="border-l border-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25"
                title={t.timeline.extractSubclipTitle}
              >
                -10/+5{t.secShort}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Horizontal Zoomable Timeline Surface with Scrubbing & Inline Segment Ranges */}
      <div className="overflow-x-auto rounded-xl bg-[var(--bg-app)] p-2">
        <div
          ref={trackAreaRef}
          onPointerDown={(e) => {
            dragRef.current = { type: "scrub" };
            onSeek(timeFromClientX(e.clientX));
          }}
          style={{ width: `${zoom * 100}%`, minWidth: "100%" }}
          className="relative cursor-pointer select-none touch-none"
        >
          {/* Time Ruler + Bookmark Pins */}
          <div className="relative mb-1.5 h-5 border-b border-white/[0.06] text-[10px] font-mono text-slate-500">
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
              <span
                key={frac}
                style={{
                  left: `${frac * 100}%`,
                  transform:
                    frac === 1
                      ? "translateX(-100%)"
                      : frac > 0
                        ? "translateX(-50%)"
                        : undefined,
                }}
                className="absolute top-0"
              >
                {formatTimePrecise(frac * safeDur)}
              </span>
            ))}

            {markers.map((m) => {
              const leftPct = Math.min(
                100,
                Math.max(0, (m.timestamp_sec / safeDur) * 100)
              );
              return (
                <button
                  key={m.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(m.timestamp_sec);
                  }}
                  style={{ left: `${leftPct}%` }}
                  title={`${m.label} (${formatTimePrecise(m.timestamp_sec)})`}
                  className="absolute top-0 z-20 -translate-x-1/2 rounded bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-slate-950 shadow hover:bg-amber-400"
                >
                  ★
                </button>
              );
            })}
          </div>

          {/* Kept Segments Track with Embedded Exact Times, Drag Handles & Inline Delete */}
          <div className="relative mb-2 h-8 rounded-lg bg-white/[0.03]">
            {segments.map((seg, idx) => {
              const leftPct = Math.max(0, (seg.start_sec / safeDur) * 100);
              const widthPct = Math.max(
                2,
                ((seg.end_sec - seg.start_sec) / safeDur) * 100
              );
              const isSelected = idx === selectedSegmentIdx;
              const segDur = (seg.end_sec - seg.start_sec).toFixed(1);
              return (
                <div
                  key={`${idx}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectSegment(idx);
                    onSeek(timeFromClientX(e.clientX));
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute inset-y-0.5 flex items-center justify-between overflow-hidden rounded-none transition ${
                    isSelected
                      ? "bg-[rgb(var(--accent-rgb)/0.34)] text-white ring-1 ring-inset ring-[var(--accent-hover)]"
                      : "bg-emerald-500/20 text-emerald-200 ring-1 ring-inset ring-emerald-400/35 hover:bg-emerald-500/30"
                  }`}
                >
                  {/* Left trim drag handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onInteractionStart?.();
                      onSelectSegment(idx);
                      dragRef.current = { type: "edge_start", idx };
                    }}
                    title={t.timeline.resizeStartHint}
                    className="flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center border-r border-white/20 bg-white/10 hover:bg-[var(--accent)]"
                  >
                    <div className="h-full w-[2px] bg-white/80" />
                  </div>

                  <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1.5 font-mono text-[10px] font-semibold">
                    <span className="truncate">
                      #{idx + 1} • {formatTimePrecise(seg.start_sec)}–
                      {formatTimePrecise(seg.end_sec)} ({segDur}
                      {t.secShort})
                    </span>
                    {segments.length > 1 && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSegment(idx);
                        }}
                        title={t.timeline.deleteSegmentHint}
                        className="shrink-0 rounded p-0.5 text-white/70 hover:bg-rose-500 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {/* Right trim drag handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onInteractionStart?.();
                      onSelectSegment(idx);
                      dragRef.current = { type: "edge_end", idx };
                    }}
                    title={t.timeline.resizeEndHint}
                    className="flex h-full w-2.5 shrink-0 cursor-ew-resize items-center justify-center border-l border-white/20 bg-white/10 hover:bg-[var(--accent)]"
                  >
                    <div className="h-full w-[2px] bg-white/80" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Multi-track Smooth Gradient Waveforms */}
          <WaveformLanes
            waveforms={displayWaveforms}
            lang={lang}
            segments={segments}
            durationSec={safeDur}
            loadingMedia={loadingMedia}
            loadingLabel={t.timeline.loadingWaveforms}
            noAudioLabel={t.timeline.noAudioNotice}
            collapseHint={t.timeline.collapseTrackHint}
            expandHint={t.timeline.expandTrackHint}
            trackLevels={trackLevels}
            highlightedTrackKey={highlightedTrackKey}
            collapsedTrackKeys={collapsedTrackKeys}
            onToggleTrackCollapsed={onToggleTrackCollapsed}
          />

          {/* Playhead Scrubber */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]"
          >
            <div className="h-3 w-3 -translate-x-[5px] rounded-full bg-rose-500 ring-2 ring-white/80" />
          </div>
        </div>
      </div>
    </div>
  );
}
