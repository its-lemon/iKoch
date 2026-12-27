export interface TrackTheme {
  /** Canvas gradient stops: bottom, middle, top. */
  stops: [string, string, string];
  /** Tailwind classes for the #N badge: background, text and ring. */
  badge: string;
  /** Tailwind background class for the mixer level meter. */
  meter: string;
}

// Each displayed audio track gets its own colour by position. Timeline lanes
// and mixer badges both call `trackTheme(index)` with the same track order so
// #1 is always the same colour in both places.
const TRACK_THEMES: TrackTheme[] = [
  {
    stops: ["#0369a1", "#38bdf8", "#a5f3fc"],
    badge: "bg-sky-500/15 text-sky-300 ring-sky-400/35",
    meter: "bg-sky-400",
  },
  {
    stops: ["#047857", "#34d399", "#a7f3d0"],
    badge: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/35",
    meter: "bg-emerald-400",
  },
  {
    stops: ["#6d28d9", "#a78bfa", "#e9d5ff"],
    badge: "bg-violet-500/15 text-violet-300 ring-violet-400/35",
    meter: "bg-violet-400",
  },
  {
    stops: ["#c2410c", "#fb923c", "#fed7aa"],
    badge: "bg-orange-500/15 text-orange-300 ring-orange-400/35",
    meter: "bg-orange-400",
  },
  {
    stops: ["#be185d", "#f472b6", "#fbcfe8"],
    badge: "bg-pink-500/15 text-pink-300 ring-pink-400/35",
    meter: "bg-pink-400",
  },
  {
    stops: ["#b45309", "#fbbf24", "#fde68a"],
    badge: "bg-amber-500/15 text-amber-300 ring-amber-400/35",
    meter: "bg-amber-400",
  },
  {
    stops: ["#4338ca", "#818cf8", "#c7d2fe"],
    badge: "bg-indigo-500/15 text-indigo-300 ring-indigo-400/35",
    meter: "bg-indigo-400",
  },
  {
    stops: ["#be123c", "#fb7185", "#fecdd3"],
    badge: "bg-rose-500/15 text-rose-300 ring-rose-400/35",
    meter: "bg-rose-400",
  },
];

export const MUTED_WAVEFORM_STOPS: [string, string, string] = [
  "#475569",
  "#94a3b8",
  "#cbd5e1",
];

export function trackTheme(index: number): TrackTheme {
  const len = TRACK_THEMES.length;
  const safe = ((Math.trunc(index) % len) + len) % len;
  return TRACK_THEMES[safe];
}

// Waveforms keep some headroom at 100% so 100–500% mixer boost stays visible.
export function waveformHeightScale(volume: number): number {
  const v = Math.max(0, Math.min(5, volume));
  if (v <= 1) return v * 0.7;
  return 0.7 + ((v - 1) / 4) * 0.3;
}
