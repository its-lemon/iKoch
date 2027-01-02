import React from "react";
import {
  AbsoluteFill,
  Easing,
  Html5Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useVideoConfig,
} from "remotion";

export const FONT = "'Inter Variable', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
export const DISPLAY = "'Space Grotesk Variable', 'Inter Variable', 'Segoe UI', Arial, sans-serif";
export const MONO = "'JetBrains Mono Variable', 'Cascadia Code', 'Consolas', 'Segoe UI Symbol', monospace";

export const C = {
  bg: "#090B14",
  panel: "#12162B",
  panel2: "#181D38",
  ink: "#F5F7FF",
  soft: "#C3C9E6",
  muted: "#8C94B8",
  dim: "#3A4166",
  indigo: "#6366F1",
  indigoLight: "#A5B4FC",
  violet: "#8B5CF6",
  cyan: "#22D3EE",
  green: "#34D399",
  amber: "#F59E0B",
  rose: "#FB7185",
  paper: "#F2EEE4",
  paperInk: "#101226",
  paperMuted: "#4B5178",
} as const;

export const CLAMP = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

export const smooth = (frame: number, start: number, end: number) =>
  interpolate(frame, [start, end], [0, 1], CLAMP);

export const easeOut = (frame: number, start: number, end: number) =>
  interpolate(frame, [start, end], [0, 1], {
    ...CLAMP,
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

export const Backdrop: React.FC<{
  frame: number;
  variant?: "dark" | "paper";
  glowStrength?: number;
}> = ({ frame, variant = "dark", glowStrength = 1 }) => {
  if (variant === "paper") {
    return (
      <AbsoluteFill style={{ backgroundColor: C.paper, overflow: "hidden" }}>
        <AbsoluteFill
          style={{
            backgroundImage:
              "linear-gradient(rgba(16,18,38,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(16,18,38,0.06) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 1100,
            height: 1100,
            right: -260,
            top: -380,
            background:
              "radial-gradient(circle, rgba(99,102,241,0.28), transparent 65%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 950,
            height: 950,
            left: -300,
            bottom: -420,
            background:
              "radial-gradient(circle, rgba(245,158,11,0.24), transparent 65%)",
          }}
        />
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 60%, rgba(80,60,30,0.14) 100%)",
          }}
        />
      </AbsoluteFill>
    );
  }

  const drift = Math.sin(frame / 70) * 40;
  const drift2 = Math.cos(frame / 85) * 30;
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(950px 720px at ${22 + drift / 30}% ${
            16 + drift2 / 40
          }%, rgba(99,102,241,${0.3 * glowStrength}), transparent 66%),
            radial-gradient(900px 700px at ${82 - drift / 40}% ${
              82 - drift2 / 40
            }%, rgba(139,92,246,${0.24 * glowStrength}), transparent 66%),
            radial-gradient(700px 500px at 58% 0%, rgba(34,211,238,${
              0.08 * glowStrength
            }), transparent 62%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.085) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
          opacity: 0.5,
          maskImage:
            "radial-gradient(ellipse at center, black 25%, transparent 78%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, black 25%, transparent 78%)",
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,0.55) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};

export const MonoTab: React.FC<{
  children: React.ReactNode;
  frame: number;
  delay?: number;
  color?: string;
  style?: React.CSSProperties;
}> = ({ children, frame, delay = 0, color = C.indigoLight, style }) => {
  const p = easeOut(frame, delay, delay + 14);
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: 20,
        fontWeight: 700,
        letterSpacing: 5,
        textTransform: "uppercase",
        color,
        opacity: p,
        transform: `translateY(${(1 - p) * 18}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const WordsReveal: React.FC<{
  text: string;
  frame: number;
  delay?: number;
  stagger?: number;
  accentWords?: string[];
  accentColor?: string;
  exitFrame?: number;
  style?: React.CSSProperties;
}> = ({
  text,
  frame,
  delay = 0,
  stagger = 3,
  accentWords = [],
  accentColor = C.indigoLight,
  exitFrame,
  style,
}) => {
  const { fps } = useVideoConfig();
  const words = text.split(" ");
  const exit = exitFrame === undefined ? 0 : smooth(frame, exitFrame, exitFrame + 10);
  return (
    <div
      style={{
        fontFamily: DISPLAY,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        opacity: 1 - exit,
        transform: `translateY(${-70 * exit}px)`,
        ...style,
      }}
    >
      {words.map((word, i) => {
        const p = spring({
          frame: frame - delay - i * stagger,
          fps,
          config: { damping: 18, mass: 0.5, stiffness: 170 },
        });
        const accent = accentWords.includes(word.replace(/[.,!?]$/, ""));
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: "inline-block",
              marginRight: "0.24em",
              transform: `translateY(${(1 - p) * 56}px)`,
              opacity: p,
              color: accent ? accentColor : undefined,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

export const Keycap: React.FC<{
  label: string;
  frame: number;
  pressFrame?: number;
  size?: number;
  accent?: string;
  appearFrame?: number;
  style?: React.CSSProperties;
}> = ({
  label,
  frame,
  pressFrame,
  size = 220,
  accent = C.indigo,
  appearFrame = 0,
  style,
}) => {
  const { fps } = useVideoConfig();
  const appear = spring({
    frame: frame - appearFrame,
    fps,
    config: { damping: 14, mass: 0.6, stiffness: 170 },
  });
  const pressed = pressFrame !== undefined && frame >= pressFrame;
  const down = pressed
    ? spring({
        frame: frame - pressFrame,
        fps,
        config: { damping: 11, stiffness: 320, mass: 0.4 },
      })
    : 0;
  const ripple = pressed
    ? interpolate(frame, [pressFrame, pressFrame + 22], [0, 1], CLAMP)
    : 1;
  const glow = pressed
    ? interpolate(
        frame,
        [pressFrame, pressFrame + 4, pressFrame + 34],
        [0, 1, 0.5],
        CLAMP
      )
    : 0;

  const scale = interpolate(appear, [0, 1], [0.55, 1]) * (1 - down * 0.085);
  return (
    <div
      style={{
        position: "absolute",
        width: size,
        height: size,
        opacity: appear,
        transform: `scale(${scale}) translateY(${down * size * 0.04}px)`,
        ...style,
      }}
    >
      {/* press ripple */}
      <div
        style={{
          position: "absolute",
          inset: -size * 0.08,
          borderRadius: size * 0.3,
          border: `${Math.max(3, size * 0.016)}px solid ${accent}`,
          opacity: pressed ? (1 - ripple) * 0.9 : 0,
          transform: `scale(${1 + ripple * 0.38})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: size * 0.22,
          background:
            "linear-gradient(180deg, #3B4274 0%, #22284E 48%, #14183A 100%)",
          border: `${Math.max(2, size * 0.012)}px solid ${
            glow > 0.35 ? accent : "rgba(255,255,255,0.26)"
          }`,
          boxShadow: `0 ${size * 0.065}px 0 #060812, 0 ${
            size * 0.14
          }px ${size * 0.28}px rgba(0,0,0,0.55), inset 0 ${
            size * 0.02
          }px 0 rgba(255,255,255,0.22), 0 0 ${
            glow * size * 0.5
          }px ${accent}aa`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span
          style={{
            fontFamily: DISPLAY,
            fontWeight: 700,
            fontSize: size * 0.42,
            letterSpacing: "-0.03em",
            color: glow > 0.35 ? "#FFFFFF" : "#F5F7FF",
            textShadow: `0 0 ${glow * 40}px ${accent}`,
          }}
        >
          {label}
        </span>
      </div>
    </div>
  );
};

export const WindowShot: React.FC<{
  src: string;
  width: number;
  style?: React.CSSProperties;
  borderColor?: string;
}> = ({ src, width, style, borderColor = "rgba(255,255,255,0.16)" }) => (
  <div
    style={{
      position: "absolute",
      width,
      borderRadius: 18,
      overflow: "hidden",
      border: `1px solid ${borderColor}`,
      boxShadow:
        "0 55px 130px rgba(0,0,0,0.6), 0 16px 40px rgba(0,0,0,0.45)",
      backgroundColor: "#0c0f1c",
      lineHeight: 0,
      ...style,
    }}
  >
    <Img src={staticFile(src)} style={{ width: "100%", display: "block" }} />
  </div>
);

export const Chip: React.FC<{
  children: React.ReactNode;
  frame: number;
  delay?: number;
  accent?: string;
  light?: boolean;
  mono?: boolean;
  icon?: React.ReactNode;
  style?: React.CSSProperties;
}> = ({
  children,
  frame,
  delay = 0,
  accent = C.indigo,
  light = false,
  mono = false,
  icon,
  style,
}) => {
  const { fps } = useVideoConfig();
  const p = spring({
    frame: frame - delay,
    fps,
    config: { damping: 16, mass: 0.6, stiffness: 190 },
  });
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 12,
        padding: "13px 20px",
        borderRadius: 16,
        backgroundColor: light ? "rgba(16,18,38,0.06)" : "rgba(255,255,255,0.055)",
        border: `1px solid ${
          light ? "rgba(16,18,38,0.14)" : "rgba(255,255,255,0.12)"
        }`,
        fontFamily: mono ? MONO : FONT,
        fontSize: mono ? 21 : 24,
        fontWeight: mono ? 600 : 600,
        color: light ? C.paperInk : C.soft,
        opacity: p,
        transform: `translateY(${(1 - p) * 26}px) scale(${0.9 + 0.1 * p})`,
        ...style,
      }}
    >
      {icon ?? (
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 999,
            backgroundColor: accent,
            boxShadow: `0 0 14px ${accent}`,
            flexShrink: 0,
          }}
        />
      )}
      {children}
    </div>
  );
};

export const Sfx: React.FC<{ at: number; src: string; volume?: number }> = ({
  at,
  src,
  volume = 0.7,
}) => (
  <Sequence from={at} durationInFrames={36} layout="none">
    <Html5Audio src={staticFile(src)} volume={volume} />
  </Sequence>
);
