import type { AppLanguage, CaptureTarget, TrackKind } from "../types";

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatTimePrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${mins.toString().padStart(2, "0")}:${secs
    .toString()
    .padStart(2, "0")}.${tenths}`;
}

export function formatBytes(bytes: number, lang: AppLanguage = "en"): string {
  const units =
    lang === "en" ? ["B", "KB", "MB", "GB", "TB"] : ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${units[2]}`;
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const precision = idx >= 2 ? 1 : 0;
  return `${val.toFixed(precision)} ${units[idx]}`;
}

export function formatBytesCompact(bytes: number, lang: AppLanguage = "en"): string {
  const units =
    lang === "en" ? ["B", "KB", "MB", "GB", "TB"] : ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${units[2]}`;
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const precision = idx >= 2 && val < 10 ? 1 : 0;
  return `${val.toFixed(precision)} ${units[idx]}`;
}

export function formatDate(iso: string, lang: AppLanguage = "en"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(lang === "en" ? "en-US" : "ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}, ${hh}:${min}`;
}

export function formatDateRu(iso: string): string {
  return formatDate(iso, "ru");
}

export function captureTargetKey(target: CaptureTarget): string {
  switch (target.kind) {
    case "auto_game":
      return "auto_game";
    case "monitor":
      return `monitor:${target.monitor_id}`;
    case "specific_window":
      return `window:${target.hwnd}`;
  }
}

export function captureTargetLabel(
  target: CaptureTarget,
  lang: AppLanguage = "ru"
): string {
  switch (target.kind) {
    case "auto_game":
      return lang === "en" ? "Auto (Game)" : "Авто (Игра)";
    case "monitor":
      return target.name;
    case "specific_window":
      return `[${target.process_name}] ${target.title || (lang === "en" ? "Window" : "Окно")}`;
  }
}

export function trackKindKey(kind: TrackKind): string {
  return typeof kind === "string" ? kind : `audio_app_${kind.audio_app}`;
}

export function trackDisplayName(
  kind: TrackKind,
  fallback: string,
  lang: AppLanguage = "ru"
): string {
  if (lang === "en") {
    switch (kind) {
      case "audio_game":
        return "Game / System";
      case "audio_mic":
        return "Microphone";
      case "audio_secondary":
        return "Secondary (Discord/VM)";
      case "audio_mixed":
        return "Mixed Audio";
      default:
        return fallback;
    }
  }
  switch (kind) {
    case "audio_game":
      return "Игра / Система";
    case "audio_mic":
      return "Микрофон";
    case "audio_secondary":
      return "2-й канал (Discord/VM)";
    case "audio_mixed":
      return "Общий микс";
    default:
      return fallback;
  }
}

export function cleanExportPrefix(
  sourcePath: string,
  gameName?: string
): string {
  const rawGame = (gameName ?? "").trim();
  const gameLower = rawGame.toLowerCase();
  if (
    rawGame &&
    (gameLower === "screen" ||
      gameLower === "desktop" ||
      gameLower.startsWith("monitor") ||
      gameLower.startsWith("экран"))
  ) {
    return "Screen";
  }
  if (rawGame) {
    const cleaned = rawGame
      .replace(/\([^)]*\)/g, " ")
      .replace(/\.exe$/i, "")
      .replace(/[<>:"/\\|?*]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32)
      .trim();
    if (cleaned) return cleaned;
  }

  const slashIdx = Math.max(
    sourcePath.lastIndexOf("\\"),
    sourcePath.lastIndexOf("/")
  );
  const fileName = slashIdx >= 0 ? sourcePath.slice(slashIdx + 1) : sourcePath;
  const stem = fileName.replace(/\.[^.]+$/, "");
  if (
    /^monitor[_\s]/i.test(stem) ||
    /^screen([_\s]|$)/i.test(stem) ||
    /^desktop/i.test(stem)
  ) {
    return "Screen";
  }
  const stripped = stem
    .replace(
      /(_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}(-\d{2})?|_\d{8}_\d{6}_\d+).*$/,
      ""
    )
    .trim();
  return stripped || "Screen";
}

function pathSeparator(sample: string): "\\" | "/" {
  if (sample.includes("\\")) return "\\";
  if (sample.includes("/")) return "/";
  const isWindows =
    typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
  return isWindows ? "\\" : "/";
}

export function deriveExportPath(
  sourcePath: string,
  suffix: string,
  ext: "mp4" | "gif" | "png",
  gameName?: string,
  outputDir?: string
): string {
  const prefix = cleanExportPrefix(sourcePath, gameName);
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;

  // Use the separator native to the path we were given: Linux paths (`/mnt/...`) must
  // never be rewritten with backslashes, or ffmpeg treats them as relative filenames
  // inside the read-only AppImage mount and fails with "Read-only file system".
  const sep = pathSeparator(outputDir?.trim() || sourcePath);
  const trailingSep = sep === "\\" ? /\\+$/ : /\/+$/;
  const cleanOut = outputDir
    ?.trim()
    .replace(/[\\/]+/g, sep)
    .replace(trailingSep, "");
  if (cleanOut) {
    return `${cleanOut}${sep}Edited${sep}${prefix}_${stamp}_${suffix}.${ext}`;
  }

  const slashIdx = Math.max(
    sourcePath.lastIndexOf("\\"),
    sourcePath.lastIndexOf("/")
  );
  const dir = slashIdx >= 0 ? sourcePath.slice(0, slashIdx + 1) : "";
  if (/[\\/]Edited[\\/]$/i.test(dir)) {
    return `${dir}${prefix}_${stamp}_${suffix}.${ext}`;
  }
  return `${dir}Edited${sep}${prefix}_${stamp}_${suffix}.${ext}`;
}

export function localizeGameName(
  gameName: string | null | undefined,
  lang: AppLanguage
): string {
  const raw = (gameName ?? "").trim();
  const lower = raw.toLowerCase();
  if (
    !raw ||
    lower === "экран" ||
    lower === "screen" ||
    lower === "desktop" ||
    lower === "монитор" ||
    lower === "monitor"
  ) {
    return lang === "en" ? "Screen" : "Экран";
  }
  return raw;
}

export function localizeClipTitle(title: string, lang: AppLanguage): string {
  let next = title;
  if (lang === "en") {
    next = next
      .replace(/^Экран\s*\(Монитор\s*(\d+)\)/i, "Screen (Monitor $1)")
      .replace(/^Экран(?=$|\s*•)/i, "Screen")
      .replace(/\s*•\s*Сессия$/i, " • Session")
      .replace(/\s*•\s*Монтаж$/i, " • Edited");
  } else {
    next = next
      .replace(/^Screen\s*\(Monitor\s*(\d+)\)/i, "Экран (Монитор $1)")
      .replace(/^Screen(?=$|\s*•)/i, "Экран")
      .replace(/\s*•\s*Session$/i, " • Сессия")
      .replace(/\s*•\s*Edited$/i, " • Монтаж");
  }
  return next;
}
