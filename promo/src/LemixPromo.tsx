import React from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  Backdrop,
  C,
  Chip,
  DISPLAY,
  FONT,
  Keycap,
  MONO,
  MonoTab,
  Sfx,
  WindowShot,
  WordsReveal,
  easeOut,
  smooth,
} from "./components";

export const PROMO_FPS = 30;
// 24 bars at 124 BPM (Brain Dance by Kevin MacLeod) -> 46.47 s
export const PROMO_DURATION = 1394;

const CUT = {
  hook: 0,
  close: 116,
  f9: 290,
  library: 465,
  audio: 639,
  editor: 813,
  yours: 987,
  outro: 1161,
  end: 1394,
} as const;

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

const TrayBar: React.FC<{ frame: number; appearFrame: number }> = ({
  frame,
  appearFrame,
}) => {
  const { fps } = useVideoConfig();
  const p = spring({
    frame: frame - appearFrame,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 150 },
  });
  const pulse = 0.5 + 0.5 * Math.sin(frame / 6);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 38,
        display: "flex",
        justifyContent: "center",
        opacity: p,
        transform: `translateY(${(1 - p) * 90}px)`,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 18,
          padding: "13px 22px",
          borderRadius: 22,
          backgroundColor: "rgba(14,18,38,0.92)",
          border: "1px solid rgba(255,255,255,0.13)",
          boxShadow:
            "0 28px 80px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08), 0 0 0 1px rgba(99,102,241,0.12)",
        }}
      >
        <Img
          src={staticFile("lemix-icon.png")}
          style={{ width: 34, height: 34, borderRadius: 9 }}
        />
        <span
          style={{
            fontFamily: DISPLAY,
            fontSize: 27,
            fontWeight: 700,
            letterSpacing: "-0.02em",
            color: C.ink,
          }}
        >
          Lemix
        </span>
        <span style={{ width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 11,
              height: 11,
              borderRadius: 999,
              backgroundColor: C.green,
              boxShadow: `0 0 ${8 + pulse * 10}px ${C.green}`,
            }}
          />
          <span style={{ fontSize: 22, fontWeight: 600, color: C.soft }}>
            Still recording
          </span>
        </span>
        <span style={{ width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <span
          style={{
            fontFamily: MONO,
            fontSize: 19,
            color: C.muted,
            letterSpacing: 1,
          }}
        >
          Buffer 00:27 / 00:30
        </span>
        <span style={{ width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            fontSize: 21,
            color: C.soft,
            fontWeight: 600,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 48,
              height: 36,
              padding: "0 10px",
              borderRadius: 10,
              background: "linear-gradient(180deg, #2C3360, #191E3E)",
              border: "1px solid rgba(255,255,255,0.18)",
              boxShadow: "0 3px 0 #070913",
              fontFamily: DISPLAY,
              fontWeight: 700,
              fontSize: 18,
              color: C.ink,
            }}
          >
            F9
          </span>
          saves clip
        </span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Scene 1 — Hook: 70 MB + comparison with Medal (0–116)
// ---------------------------------------------------------------------------

const SceneHook: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const reveal = spring({
    frame: f - 54,
    fps,
    config: { damping: 13, mass: 0.7, stiffness: 130 },
  });
  const phase2In = smooth(f, 52, 58);
  const labelOpacity = smooth(f, 58, 70);
  const panelIn = smooth(f, 58, 72);
  const subOpacity = smooth(f, 74, 88);
  const medalFill = easeOut(f, 60, 84);
  const lemixFill = easeOut(f, 64, 86);

  const MEDAL_GB = 1000;
  const LEMIX_MB = 70;

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f} />

      <div
        style={{
          position: "absolute",
          top: 62,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: easeOut(f, 0, 12),
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 14,
            padding: "12px 24px",
            borderRadius: 999,
            backgroundColor: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 999,
              backgroundColor: C.green,
              boxShadow: `0 0 ${10 + 8 * Math.sin(f / 5)}px ${C.green}`,
            }}
          />
          <span
            style={{
              fontFamily: MONO,
              fontSize: 20,
              letterSpacing: 4,
              color: C.soft,
              fontWeight: 600,
            }}
          >
            LEMIX · REPLAY RECORDER
          </span>
        </div>
      </div>

      {/* Phase 1: question */}
      <div
        style={{
          position: "absolute",
          top: 336,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <WordsReveal
          text="How much RAM for"
          frame={f}
          delay={0}
          stagger={2}
          exitFrame={44}
          style={{
            fontSize: 118,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
            color: C.ink,
          }}
        />
        <WordsReveal
          text="instant replay?"
          frame={f}
          delay={8}
          stagger={2}
          accentWords={["instant", "replay?"]}
          accentColor={C.indigoLight}
          exitFrame={44}
          style={{
            fontSize: 118,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
            color: C.ink,
          }}
        />
      </div>

      {/* Phase 2: 70 MB + comparison */}
      <div
        style={{
          position: "absolute",
          top: 232,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          opacity: phase2In,
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 1150,
            height: 420,
            top: 10,
            background:
              "radial-gradient(ellipse, rgba(99,102,241,0.36), rgba(139,92,246,0.14) 45%, transparent 70%)",
            filter: "blur(30px)",
          }}
        />
        <div
          style={{
            fontFamily: MONO,
            fontSize: 21,
            fontWeight: 600,
            letterSpacing: 5,
            color: C.muted,
            opacity: labelOpacity,
            transform: `translateY(${(1 - labelOpacity) * 14}px)`,
          }}
        >
          REPLAY BUFFER · WHILE RECORDING
        </div>
        <div
          style={{
            fontFamily: DISPLAY,
            marginTop: 2,
            fontSize: 268,
            fontWeight: 700,
            lineHeight: 0.95,
            letterSpacing: "-0.06em",
            background: "linear-gradient(180deg, #FFFFFF 35%, #B9C3FF 100%)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            transform: `scale(${0.62 + 0.38 * reveal})`,
            opacity: Math.min(1, reveal * 1.5),
          }}
        >
          70 MB
        </div>

        {/* RAM comparison: Medal vs Lemix */}
        <div
          style={{
            marginTop: 18,
            width: 1080,
            padding: "20px 30px",
            borderRadius: 24,
            backgroundColor: "rgba(17,22,44,0.75)",
            border: "1px solid rgba(255,255,255,0.1)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.4)",
            opacity: panelIn,
            transform: `translateY(${(1 - panelIn) * 22}px)`,
            boxSizing: "border-box",
          }}
        >
          {[
            {
              label: "MEDAL",
              value: "~1 GB",
              fill: 1,
              progress: medalFill,
              fillBg: "linear-gradient(90deg, #4A5175, #646C92)",
              labelColor: C.muted,
              valueColor: C.muted,
            },
            {
              label: "LEMIX",
              value: "70 MB",
              fill: LEMIX_MB / MEDAL_GB,
              progress: lemixFill,
              fillBg: "linear-gradient(90deg, #6366F1, #8B5CF6)",
              labelColor: C.indigoLight,
              valueColor: C.ink,
            },
          ].map((row) => (
            <div
              key={row.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 22,
                height: 42,
              }}
            >
              <span
                style={{
                  width: 104,
                  fontFamily: MONO,
                  fontSize: 19,
                  fontWeight: 700,
                  letterSpacing: 3,
                  color: row.labelColor,
                }}
              >
                {row.label}
              </span>
              <span
                style={{
                  flex: 1,
                  height: 16,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.07)",
                  overflow: "hidden",
                }}
              >
                <span
                  style={{
                    display: "block",
                    height: "100%",
                    width: `${row.fill * row.progress * 100}%`,
                    borderRadius: 999,
                    background: row.fillBg,
                    boxShadow:
                      row.label === "LEMIX"
                        ? "0 0 20px rgba(99,102,241,0.7)"
                        : undefined,
                  }}
                />
              </span>
              <span
                style={{
                  width: 110,
                  textAlign: "right",
                  fontFamily: DISPLAY,
                  fontSize: 30,
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  color: row.valueColor,
                  opacity: row.progress,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 18,
            fontSize: 32,
            fontWeight: 500,
            color: C.soft,
            letterSpacing: "-0.015em",
            opacity: subOpacity,
            transform: `translateY(${(1 - subOpacity) * 16}px)`,
          }}
        >
          About{" "}
          <b style={{ color: C.indigoLight, fontWeight: 700 }}>14× less RAM</b>{" "}
          than Medal.
        </div>
      </div>

      <TrayBar frame={f} appearFrame={70} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 2 — Close the window (116–290)
// ---------------------------------------------------------------------------

const SceneClose: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const open = spring({
    frame: f - 2,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 130 },
  });
  const collapse = easeOut(f, 74, 108);
  const ramValue = interpolate(f, [76, 106], [312, 70], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ramPct = ramValue / 312;
  const hudIn = smooth(f, 0, 12);
  const closed = f >= 106;

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 116} />

      {/* Heading */}
      <div style={{ position: "absolute", top: 52, left: 0, right: 0 }}>
        <WordsReveal
          text="Close the window."
          frame={f}
          delay={0}
          stagger={3}
          exitFrame={54}
          style={{
            fontSize: 96,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
          }}
        >
          <WordsReveal
            text="It keeps recording."
            frame={f}
            delay={66}
            stagger={3}
            accentWords={["keeps", "recording."]}
            accentColor={C.indigoLight}
            style={{
              fontSize: 96,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
              color: C.ink,
            }}
          />
        </div>
      </div>

      {/* Live library window */}
      <div
        style={{
          position: "absolute",
          left: 292,
          top: 248,
          width: 1180,
          transformOrigin: "center center",
          transform: `translate(${collapse * 88}px, ${(1 - open) * 60 + collapse * 420}px) rotate(${
            -1.2 + collapse * 3.5
          }deg) scale(${(0.92 + 0.08 * open) * (1 - collapse * 0.945)})`,
          opacity: Math.min(1, open * 1.3) * (1 - collapse * 0.98),
        }}
      >
        <div
          style={{
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 55px 130px rgba(0,0,0,0.6), 0 16px 40px rgba(0,0,0,0.45)",
            backgroundColor: "#0c0f1c",
            lineHeight: 0,
          }}
        >
          <OffthreadVideo
            src={staticFile("rec-editor.mp4")}
            startFrom={48}
            muted
            style={{ width: "100%", display: "block" }}
          />
        </div>
      </div>

      {/* RAM HUD */}
      <div
        style={{
          position: "absolute",
          right: 66,
          top: 300,
          width: 304,
          padding: "26px 28px",
          borderRadius: 24,
          backgroundColor: "rgba(17,22,44,0.86)",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.45)",
          opacity: hudIn,
          transform: `translateY(${(1 - hudIn) * 24}px)`,
        }}
      >
        <div
          style={{
            fontFamily: MONO,
            fontSize: 15,
            letterSpacing: 3,
            color: C.muted,
            fontWeight: 600,
          }}
        >
          APP MEMORY
        </div>
        <div
          style={{
            marginTop: 10,
            display: "flex",
            alignItems: "baseline",
            gap: 10,
          }}
        >
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 70,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
              color: closed ? C.green : C.ink,
            }}
          >
            {Math.round(ramValue)}
          </span>
          <span style={{ fontSize: 28, fontWeight: 700, color: C.muted }}>
            MB
          </span>
        </div>
        <div
          style={{
            marginTop: 18,
            height: 10,
            borderRadius: 999,
            backgroundColor: "rgba(255,255,255,0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${ramPct * 100}%`,
              height: "100%",
              borderRadius: 999,
              background: "linear-gradient(90deg, #6366F1, #8B5CF6)",
            }}
          />
        </div>
        <div
          style={{
            marginTop: 18,
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 21,
            fontWeight: 600,
            color: C.soft,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: C.green,
              boxShadow: `0 0 12px ${C.green}`,
            }}
          />
          Buffer stays in RAM
        </div>
        <div
          style={{
            marginTop: 10,
            fontSize: 20,
            color: closed ? C.green : C.muted,
            fontWeight: 600,
            opacity: smooth(f, 74, 84),
          }}
        >
          {closed ? "✓ WebView closed" : "Window open…"}
        </div>
      </div>

      <TrayBar frame={f} appearFrame={84} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 3 — F9 instant replay with gameplay clip (290–465)
// ---------------------------------------------------------------------------

const F9_LIST = [
  "15 s – 5 min replay buffer",
  "Instant save — no waiting",
  "Optional reset after each save",
];

const SceneF9: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const pressFrame = 28;
  const shrink = spring({
    frame: f - 60,
    fps,
    config: { damping: 20, mass: 0.9, stiffness: 95 },
  });

  const cardW = interpolate(shrink, [0, 1], [1920, 1020], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardH = cardW * (1080 / 1920);
  const cardL = interpolate(shrink, [0, 1], [0, 800], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardT = interpolate(shrink, [0, 1], [0, 290], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const radius = interpolate(shrink, [0, 1], [0, 18], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const dim = 1 - shrink;
  const leftIn = smooth(f, 70, 86);
  const badgeIn = smooth(f, 94, 106);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink, backgroundColor: C.bg }}>
      <Backdrop frame={f + 290} />

      {/* Heading A */}
      <div style={{ position: "absolute", top: 54, left: 0, right: 0, zIndex: 3 }}>
        <WordsReveal
          text="Didn't hit record?"
          frame={f}
          delay={0}
          stagger={3}
          exitFrame={54}
          style={{
            fontSize: 108,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
            textShadow: "0 8px 40px rgba(0,0,0,0.6)",
          }}
        />
        <div style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
          <WordsReveal
            text="You didn't need to."
            frame={f}
            delay={64}
            stagger={3}
            accentWords={["need"]}
            accentColor={C.indigoLight}
            style={{
              fontSize: 108,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
              color: C.ink,
              textShadow: "0 8px 40px rgba(0,0,0,0.6)",
            }}
          />
        </div>
      </div>

      {/* Gameplay video that morphs from full-bleed into a card */}
      <div
        style={{
          position: "absolute",
          left: cardL,
          top: cardT,
          width: cardW,
          height: cardH,
          borderRadius: radius,
          overflow: "hidden",
          border:
            shrink > 0.02
              ? "1px solid rgba(255,255,255,0.16)"
              : "1px solid transparent",
          boxShadow: `0 ${44 * shrink}px ${110 * shrink}px rgba(0,0,0,${
            0.6 * shrink
          })`,
          zIndex: 1,
          backgroundColor: "#000",
        }}
      >
        <OffthreadVideo
          src={staticFile("gameplay.mp4")}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        {/* readability gradient while full-bleed */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `linear-gradient(180deg, rgba(5,7,18,${
              0.74 * dim
            }) 0%, rgba(5,7,18,${0.22 * dim}) 42%, rgba(5,7,18,${
              0.8 * dim
            }) 100%)`,
          }}
        />
        {/* badge on the clip card */}
        <div
          style={{
            position: "absolute",
            left: 22,
            top: 20,
            padding: "9px 16px",
            borderRadius: 999,
            background: "linear-gradient(90deg, #6366F1, #8B5CF6)",
            color: "#FFFFFF",
            fontFamily: MONO,
            fontSize: 17,
            fontWeight: 700,
            letterSpacing: 2,
            lineHeight: 1,
            boxShadow: "0 12px 34px rgba(99,102,241,0.5)",
            opacity: badgeIn * shrink,
            transform: `translateY(${(1 - badgeIn) * 14}px) scale(${
              0.9 + 0.1 * badgeIn
            })`,
          }}
        >
          NEW CLIP · 00:30
        </div>
      </div>

      {/* Phase A: big F9 keycap */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 2,
          opacity: 1 - smooth(f, 52, 62),
          transform: `translateY(${-40 * smooth(f, 52, 62)}px)`,
        }}
      >
        <Keycap
          label="F9"
          frame={f}
          pressFrame={pressFrame}
          size={250}
          accent={C.indigo}
          appearFrame={2}
          style={{ left: 835, top: 438 }}
        />
        <div
          style={{
            position: "absolute",
            top: 720,
            left: 0,
            right: 0,
            textAlign: "center",
            fontSize: 40,
            fontWeight: 600,
            letterSpacing: "-0.015em",
            color: "#FFFFFF",
            textShadow: "0 6px 30px rgba(0,0,0,0.65)",
            opacity: smooth(f, 28, 40),
            transform: `translateY(${(1 - smooth(f, 28, 40)) * 16}px)`,
          }}
        >
          F9 saves the last 15 s to 5 min.
        </div>
      </div>

      {/* Phase B: plain bullet list left */}
      <div
        style={{
          position: "absolute",
          left: 104,
          top: 286,
          width: 610,
          zIndex: 2,
          opacity: leftIn,
          transform: `translateY(${(1 - leftIn) * 26}px)`,
        }}
      >
        <Keycap
          label="F9"
          frame={f}
          size={120}
          accent={C.indigo}
          appearFrame={68}
          style={{ position: "relative", left: 0, top: 0 }}
        />
        <div style={{ marginTop: 40 }}>
          {F9_LIST.map((item) => (
            <div
              key={item}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                height: 56,
                borderBottom: "1px solid rgba(255,255,255,0.09)",
                fontSize: 25,
                fontWeight: 500,
                letterSpacing: "-0.015em",
                color: C.ink,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: C.indigo,
                  boxShadow: `0 0 12px ${C.indigo}`,
                  flexShrink: 0,
                }}
              />
              {item}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 4 — Library + F10/F8 (465–639)
// ---------------------------------------------------------------------------

const SceneLibrary: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardIn = spring({
    frame: f - 4,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });
  const stripIn = smooth(f, 38, 54);

  const hints: { key: string; text: string }[] = [
    { key: "F10", text: "Record full sessions" },
    { key: "F8", text: "Bookmark the moment" },
    { key: "F9", text: "Instant replay" },
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 465} />

      <div style={{ position: "absolute", top: 42, left: 0, right: 0 }}>
        <MonoTab frame={f} delay={0} style={{ textAlign: "center" }}>
          Library · Sessions · Bookmarks
        </MonoTab>
        <WordsReveal
          text="Replays are just the start."
          frame={f}
          delay={2}
          stagger={3}
          accentWords={["just", "the", "start."]}
          accentColor={C.indigoLight}
          style={{
            marginTop: 12,
            fontSize: 88,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
      </div>

      {/* Live library footage */}
      <div
        style={{
          position: "absolute",
          left: 270,
          top: 224,
          width: 1380,
          transformOrigin: "center center",
          transform: `translateY(${(1 - cardIn) * 60}px) scale(${
            0.94 + 0.06 * cardIn
          } * ${1 + 0.022 * smooth(f, 0, 174)})`,
          opacity: Math.min(1, cardIn * 1.4),
        }}
      >
        <div
          style={{
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 50px 120px rgba(0,0,0,0.55), 0 14px 36px rgba(0,0,0,0.4)",
            backgroundColor: "#0c0f1c",
            lineHeight: 0,
          }}
        >
          <OffthreadVideo
            src={staticFile("rec-editor.mp4")}
            startFrom={162}
            muted
            style={{ width: "100%", display: "block" }}
          />
        </div>
      </div>

      {/* Shortcut strip */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 996,
          display: "flex",
          justifyContent: "center",
          opacity: stripIn,
          transform: `translateY(${(1 - stripIn) * 18}px)`,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 26,
            padding: "12px 26px",
            borderRadius: 18,
            backgroundColor: "rgba(15,19,38,0.85)",
            border: "1px solid rgba(255,255,255,0.11)",
            boxShadow: "0 24px 60px rgba(0,0,0,0.4)",
          }}
        >
          {hints.map((h, i) => (
            <React.Fragment key={h.key}>
              {i > 0 && (
                <span
                  style={{
                    width: 4,
                    height: 4,
                    borderRadius: 999,
                    backgroundColor: C.dim,
                  }}
                />
              )}
              <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 34,
                    padding: "0 11px",
                    borderRadius: 9,
                    background: "linear-gradient(180deg, #2C3360, #191E3E)",
                    border: "1px solid rgba(255,255,255,0.18)",
                    boxShadow: "0 3px 0 #070913",
                    fontFamily: DISPLAY,
                    fontWeight: 700,
                    fontSize: 17,
                    color: C.ink,
                  }}
                >
                  {h.key}
                </span>
                <span style={{ fontSize: 21, fontWeight: 500, color: C.soft }}>
                  {h.text}
                </span>
              </span>
            </React.Fragment>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 5 — Audio: real 4-track editor (639–813)
// ---------------------------------------------------------------------------

const SceneAudio: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardIn = spring({
    frame: f - 4,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 639} />

      <div style={{ position: "absolute", left: 110, top: 44 }}>
        <MonoTab frame={f} delay={0}>
          Separate audio tracks
        </MonoTab>
        <WordsReveal
          text="Four tracks. Zero bleed."
          frame={f}
          delay={2}
          stagger={3}
          accentWords={["Zero", "bleed."]}
          accentColor={C.indigoLight}
          style={{
            marginTop: 12,
            justifyContent: "flex-start",
            fontSize: 86,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
        <div
          style={{
            marginTop: 14,
            fontSize: 27,
            color: C.muted,
            opacity: smooth(f, 20, 34),
          }}
        >
          Game, voice chat, music and microphone record to their own tracks.
        </div>
      </div>

      {/* Real editor footage: timeline with 4 tracks + mixer */}
      <div
        style={{
          position: "absolute",
          left: 230,
          top: 238,
          width: 1460,
          transformOrigin: "58% 58%",
          transform: `translateY(${(1 - cardIn) * 60}px) scale(${
            0.95 + 0.05 * cardIn
          } * ${1 + 0.028 * smooth(f, 4, 174)})`,
          opacity: Math.min(1, cardIn * 1.4),
        }}
      >
        <div
          style={{
            position: "relative",
            borderRadius: 20,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 55px 130px rgba(0,0,0,0.6), 0 16px 40px rgba(0,0,0,0.45)",
            backgroundColor: "#0c0f1c",
            lineHeight: 0,
          }}
        >
          <OffthreadVideo
            src={staticFile("rec-editor.mp4")}
            startFrom={393}
            muted
            style={{ width: "100%", display: "block" }}
          />
          <div
            style={{
              position: "absolute",
              left: 18,
              top: 18,
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 14px",
              borderRadius: 12,
              backgroundColor: "rgba(10,13,28,0.82)",
              border: "1px solid rgba(255,255,255,0.14)",
              fontFamily: MONO,
              fontSize: 15,
              fontWeight: 600,
              letterSpacing: 2,
              color: C.soft,
              lineHeight: 1,
              boxShadow: "0 10px 30px rgba(0,0,0,0.4)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: C.green,
                boxShadow: `0 0 10px ${C.green}`,
              }}
            />
            REAL SESSION · 4 SEPARATE TRACKS
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 6 — Editor, trim & export (813–987)
// ---------------------------------------------------------------------------

const EDITOR_FEATURES = [
  "0.25x – 4x speed",
  "Multi-segment cut & fast trim",
  "Discord compress · 10 / 50 MB",
  "Replace original or save as new",
  "Copy clip to clipboard",
];

const SceneEditor: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const shotIn = spring({
    frame: f - 2,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });
  const rightIn = easeOut(f, 18, 34);

  const phase = f < 44 ? "Trim & compress" : f < 65 ? "Compressing…" : "Replaced original";

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 813} />

      <div style={{ position: "absolute", top: 46, left: 0, right: 0 }}>
        <MonoTab frame={f} delay={0} style={{ textAlign: "center" }}>
          Editor &amp; export
        </MonoTab>
        <WordsReveal
          text="Edit without leaving Lemix."
          frame={f}
          delay={2}
          stagger={3}
          accentWords={["leaving", "Lemix."]}
          accentColor={C.indigoLight}
          style={{
            marginTop: 12,
            fontSize: 88,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
      </div>

      {/* Live trim & compress flow */}
      <div
        style={{
          position: "absolute",
          left: 58,
          top: 272,
          width: 1120,
          transformOrigin: "center center",
          transform: `translateY(${(1 - shotIn) * 80}px) rotate(${
            (-1.2 + (1 - shotIn) * 1.4) * shotIn
          }deg) scale(${(0.94 + 0.06 * shotIn) * (1 + 0.02 * smooth(f, 10, 174))})`,
          opacity: Math.min(1, shotIn * 1.4),
        }}
      >
        <div
          style={{
            position: "relative",
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 50px 120px rgba(0,0,0,0.55), 0 14px 36px rgba(0,0,0,0.4)",
            backgroundColor: "#0c0f1c",
            lineHeight: 0,
          }}
        >
          <Sequence from={6} durationInFrames={38} layout="none">
            <OffthreadVideo
              src={staticFile("rec-editor.mp4")}
              startFrom={786}
              muted
              style={{ width: "100%", display: "block" }}
            />
          </Sequence>
          <Sequence from={44} durationInFrames={21} layout="none">
            <OffthreadVideo
              src={staticFile("rec-editor.mp4")}
              startFrom={825}
              playbackRate={3}
              muted
              style={{ width: "100%", display: "block" }}
            />
          </Sequence>
          <Sequence from={65} durationInFrames={109} layout="none">
            <OffthreadVideo
              src={staticFile("rec-editor.mp4")}
              startFrom={891}
              muted
              style={{ width: "100%", display: "block" }}
            />
          </Sequence>

          {/* current action badge */}
          <div
            style={{
              position: "absolute",
              left: 16,
              top: 16,
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 14px",
              borderRadius: 12,
              backgroundColor: "rgba(10,13,28,0.86)",
              border: "1px solid rgba(255,255,255,0.14)",
              fontFamily: MONO,
              fontSize: 16,
              fontWeight: 600,
              letterSpacing: 1.5,
              color: C.soft,
              lineHeight: 1,
              boxShadow: "0 10px 30px rgba(0,0,0,0.4)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: f < 65 ? C.amber : C.green,
                boxShadow: `0 0 10px ${f < 65 ? C.amber : C.green}`,
              }}
            />
            {phase}
          </div>

          {/* cover the real toast (it contains a local file path) */}
          <div
            style={{
              position: "absolute",
              right: 0,
              bottom: 0,
              width: 310,
              height: 64,
              borderRadius: "14px 0 0 0",
              backgroundColor: "rgba(15,19,38,0.98)",
              borderLeft: "1px solid rgba(255,255,255,0.12)",
              borderTop: "1px solid rgba(255,255,255,0.12)",
              boxSizing: "border-box",
              padding: "0 18px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 2,
              boxShadow: "-10px -10px 30px rgba(0,0,0,0.35)",
            }}
          >
            <span
              style={{
                fontFamily: FONT,
                fontSize: 18,
                fontWeight: 700,
                color: "#6EE7B7",
                lineHeight: 1.2,
              }}
            >
              ✓ Clip replaced
            </span>
            <span
              style={{
                fontFamily: FONT,
                fontSize: 14,
                fontWeight: 500,
                color: C.muted,
                lineHeight: 1.2,
              }}
            >
              Trim &amp; compress · saved
            </span>
          </div>
        </div>
      </div>

      {/* Plain feature list + real Appearance settings screenshot */}
      <div
        style={{
          position: "absolute",
          left: 1236,
          top: 286,
          width: 590,
          opacity: rightIn,
          transform: `translateY(${(1 - rightIn) * 24}px)`,
        }}
      >
        <div
          style={{
            fontFamily: MONO,
            fontSize: 16,
            letterSpacing: 3,
            fontWeight: 600,
            color: C.muted,
          }}
        >
          WHAT'S INSIDE
        </div>
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column" }}>
          {EDITOR_FEATURES.map((text) => (
            <div
              key={text}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                height: 50,
                borderBottom: "1px solid rgba(255,255,255,0.08)",
                fontSize: 26,
                fontWeight: 500,
                letterSpacing: "-0.015em",
                color: C.ink,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: C.indigo,
                  boxShadow: `0 0 12px ${C.indigo}`,
                  flexShrink: 0,
                }}
              />
              {text}
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 22,
            fontFamily: MONO,
            fontSize: 15,
            letterSpacing: 3,
            fontWeight: 600,
            color: C.muted,
          }}
        >
          8 THEMES · SETTINGS → APPEARANCE
        </div>
        <div style={{ marginTop: 10, position: "relative" }}>
          <WindowShot
            src="settings-appearance-en.png"
            width={520}
            style={{
              position: "relative",
              borderRadius: 14,
              boxShadow: "0 28px 70px rgba(0,0,0,0.5)",
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 7 — Yours (light) (987–1161)
// ---------------------------------------------------------------------------

const YOURS_LIST = [
  "MIT licensed — read every line",
  "Rust + Tauri v2, not Electron",
  "Windows 10/11 & Linux (Wayland / X11)",
  "Clips and settings stay on your disk",
];

const TERMINAL_LINES = [
  { prompt: true, text: "cargo tauri build" },
  { prompt: false, text: "Windows .exe + .msi" },
  { prompt: false, text: "Linux .deb + .AppImage" },
  { prompt: false, text: "SHA256SUMS verified" },
];

const SceneYours: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const title = spring({
    frame: f - 2,
    fps,
    config: { damping: 15, mass: 0.8, stiffness: 110 },
  });
  const underline = easeOut(f, 12, 34);
  const cardIn = spring({
    frame: f - 8,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 130 },
  });
  const cta = spring({
    frame: f - 96,
    fps,
    config: { damping: 15, mass: 0.6, stiffness: 170 },
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.paperInk }}>
      <Backdrop frame={f + 987} variant="paper" />

      <div style={{ position: "absolute", left: 110, top: 92 }}>
        <MonoTab frame={f} delay={0} color="#4F46E5">
          Open source · MIT · v1.0.0
        </MonoTab>
      </div>

      {/* Giant Yours. */}
      <div
        style={{
          position: "absolute",
          left: 100,
          top: 118,
          fontFamily: DISPLAY,
          fontSize: 286,
          fontWeight: 700,
          letterSpacing: "-0.055em",
          lineHeight: 0.9,
          color: C.paperInk,
          transform: `translateY(${(1 - title) * 50}px) scale(${0.86 + 0.14 * title})`,
          transformOrigin: "left bottom",
          opacity: Math.min(1, title * 1.5),
        }}
      >
        Yours.
      </div>
      <div
        style={{
          position: "absolute",
          left: 118,
          top: 418,
          height: 18,
          width: 548 * underline,
          borderRadius: 9,
          background: "linear-gradient(90deg, #6366F1, #8B5CF6 70%, #F59E0B)",
        }}
      />

      <div style={{ position: "absolute", left: 114, top: 474, width: 1020 }}>
        <WordsReveal
          text="No account. No ads. No telemetry."
          frame={f}
          delay={24}
          stagger={2}
          style={{
            fontFamily: FONT,
            justifyContent: "flex-start",
            fontSize: 44,
            fontWeight: 700,
            letterSpacing: "-0.025em",
            lineHeight: 1.2,
            color: "#232850",
          }}
        />
        <WordsReveal
          text="No game injection."
          frame={f}
          delay={34}
          stagger={2}
          style={{
            fontFamily: FONT,
            justifyContent: "flex-start",
            fontSize: 44,
            fontWeight: 700,
            letterSpacing: "-0.025em",
            lineHeight: 1.2,
            color: "#232850",
          }}
        />
      </div>

      <div style={{ position: "absolute", left: 114, top: 596 }}>
        {YOURS_LIST.map((item, i) => {
          const p = spring({
            frame: f - 48 - i * 10,
            fps,
            config: { damping: 16, mass: 0.6, stiffness: 170 },
          });
          return (
            <div
              key={item}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 18,
                height: 58,
                opacity: p,
                transform: `translateX(${(1 - p) * -26}px)`,
              }}
            >
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 999,
                  backgroundColor: "#4F46E5",
                  color: "#FFFFFF",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                ✓
              </span>
              <span
                style={{
                  fontSize: 31,
                  fontWeight: 600,
                  color: C.paperInk,
                  letterSpacing: "-0.015em",
                }}
              >
                {item}
              </span>
            </div>
          );
        })}
      </div>

      {/* CTA pill */}
      <div
        style={{
          position: "absolute",
          left: 114,
          top: 872,
          opacity: cta,
          transform: `translateY(${(1 - cta) * 24}px) scale(${0.92 + 0.08 * cta})`,
          transformOrigin: "left center",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 16,
            padding: "18px 28px",
            borderRadius: 20,
            backgroundColor: C.paperInk,
            color: "#F5F7FF",
            boxShadow: "0 28px 60px rgba(16,18,38,0.35)",
          }}
        >
          <Img
            src={staticFile("lemix-icon.png")}
            style={{ width: 42, height: 42, borderRadius: 11 }}
          />
          <span style={{ fontFamily: MONO, fontSize: 25, fontWeight: 600 }}>
            github.com/its-lemon/Lemix
          </span>
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 999,
              backgroundColor: "#6366F1",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            ↗
          </span>
        </div>
      </div>

      {/* Terminal / build card */}
      <div
        style={{
          position: "absolute",
          left: 1226,
          top: 236,
          width: 610,
          borderRadius: 26,
          backgroundColor: "#0D1022",
          border: "1px solid rgba(255,255,255,0.14)",
          boxShadow:
            "0 50px 120px rgba(40,34,90,0.35), 0 18px 40px rgba(0,0,0,0.25)",
          overflow: "hidden",
          transformOrigin: "center center",
          transform: `translateY(${(1 - cardIn) * 70}px) rotate(${
            1.8 * cardIn
          }deg) scale(${0.93 + 0.07 * cardIn})`,
          opacity: Math.min(1, cardIn * 1.4),
          color: C.ink,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            padding: "18px 22px",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <span style={{ width: 13, height: 13, borderRadius: 999, backgroundColor: "#FB7185" }} />
          <span style={{ width: 13, height: 13, borderRadius: 999, backgroundColor: "#F59E0B" }} />
          <span style={{ width: 13, height: 13, borderRadius: 999, backgroundColor: "#34D399" }} />
          <span
            style={{
              marginLeft: 14,
              fontFamily: MONO,
              fontSize: 17,
              color: C.muted,
            }}
          >
            lemix — build
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            padding: "24px 28px",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          <Img
            src={staticFile("lemix-icon.png")}
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              boxShadow: "0 0 40px rgba(99,102,241,0.45)",
            }}
          />
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 46,
              fontWeight: 700,
              letterSpacing: "-0.035em",
            }}
          >
            Lemix
          </span>
          <span
            style={{
              marginLeft: "auto",
              padding: "8px 14px",
              borderRadius: 999,
              backgroundColor: "rgba(99,102,241,0.2)",
              border: "1px solid rgba(99,102,241,0.5)",
              fontFamily: MONO,
              fontSize: 18,
              fontWeight: 700,
              color: C.indigoLight,
            }}
          >
            v1.0.0
          </span>
        </div>

        <div
          style={{
            padding: "24px 28px 28px",
            fontFamily: MONO,
            fontSize: 22,
            lineHeight: 1.85,
            color: C.soft,
          }}
        >
          {TERMINAL_LINES.map((line, i) => {
            const visible = smooth(f, 28 + i * 9, 36 + i * 9);
            return (
              <div
                key={line.text}
                style={{
                  opacity: visible,
                  transform: `translateX(${(1 - visible) * -14}px)`,
                  whiteSpace: "nowrap",
                }}
              >
                {line.prompt ? (
                  <>
                    <span style={{ color: C.indigoLight }}>$ </span>
                    <span style={{ color: C.ink }}>{line.text}</span>
                    <span
                      style={{
                        display: "inline-block",
                        width: 11,
                        height: 23,
                        marginLeft: 8,
                        backgroundColor: C.indigoLight,
                        verticalAlign: "text-bottom",
                        opacity: Math.floor((f / 15) % 2) === 0 ? 1 : 0.15,
                      }}
                    />
                  </>
                ) : (
                  <>
                    <span style={{ color: C.green }}>✔ </span>
                    <span>{line.text}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 8 — Outro (1161–1394)
// ---------------------------------------------------------------------------

const SceneOutro: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const icon = spring({
    frame: f - 6,
    fps,
    config: { damping: 12, mass: 0.7, stiffness: 130 },
  });
  const tagline = smooth(f, 34, 50);
  const url = spring({
    frame: f - 74,
    fps,
    config: { damping: 15, mass: 0.6, stiffness: 170 },
  });
  const foot = smooth(f, 94, 110);
  const credit = smooth(f, 130, 150);
  const fadeOut = interpolate(f, [218, 233], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const letters = ["L", "e", "m", "i", "x"];

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink, opacity: fadeOut }}>
      <Backdrop frame={f + 1161} glowStrength={1.25} />

      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          paddingBottom: 20,
        }}
      >
        {/* icon + rotating halo */}
        <div
          style={{
            position: "relative",
            width: 190,
            height: 190,
            marginBottom: 18,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: -60,
              top: -60,
              width: 310,
              height: 310,
              borderRadius: "50%",
              background:
                "conic-gradient(from 0deg, #6366F1, #8B5CF6, #22D3EE, transparent 55%, #6366F1)",
              filter: "blur(34px)",
              opacity: 0.55,
              transform: `rotate(${f * 0.7}deg) scale(${0.8 + 0.2 * icon})`,
            }}
          />
          <Img
            src={staticFile("lemix-icon.png")}
            style={{
              position: "relative",
              width: 190,
              height: 190,
              borderRadius: 44,
              boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
              transform: `scale(${0.4 + 0.6 * icon}) rotate(${(1 - icon) * -14}deg)`,
              opacity: Math.min(1, icon * 1.6),
            }}
          />
        </div>

        {/* wordmark */}
        <div
          style={{
            display: "flex",
            fontFamily: DISPLAY,
            fontSize: 214,
            fontWeight: 700,
            letterSpacing: "-0.055em",
            lineHeight: 1,
            marginTop: 4,
          }}
        >
          {letters.map((letter, i) => {
            const p = spring({
              frame: f - 16 - i * 3,
              fps,
              config: { damping: 15, mass: 0.6, stiffness: 150 },
            });
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  transform: `translateY(${(1 - p) * 80}px)`,
                  opacity: p,
                  background:
                    "linear-gradient(180deg, #FFFFFF 32%, #A5B4FC 100%)",
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                {letter}
              </span>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 12,
            fontSize: 44,
            fontWeight: 500,
            color: C.soft,
            letterSpacing: "-0.015em",
            opacity: tagline,
            transform: `translateY(${(1 - tagline) * 20}px)`,
          }}
        >
          Lightweight open-source clipping.
        </div>

        <div
          style={{
            display: "flex",
            gap: 16,
            marginTop: 34,
          }}
        >
          <Chip frame={f} delay={52} accent={C.green} style={{ fontSize: 23 }}>
            Free &amp; open source
          </Chip>
          <Chip frame={f} delay={58} accent={C.cyan} style={{ fontSize: 23 }}>
            Windows · Linux
          </Chip>
          <Chip frame={f} delay={64} accent={C.violet} style={{ fontSize: 23 }}>
            Rust + Tauri v2
          </Chip>
        </div>

        <div
          style={{
            marginTop: 34,
            opacity: url,
            transform: `translateY(${(1 - url) * 24}px) scale(${0.92 + 0.08 * url})`,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 16,
              padding: "17px 30px",
              borderRadius: 20,
              backgroundColor: "rgba(99,102,241,0.14)",
              border: "1px solid rgba(129,140,248,0.5)",
              boxShadow:
                "0 24px 60px rgba(0,0,0,0.45), 0 0 46px rgba(99,102,241,0.22)",
              fontFamily: MONO,
              fontSize: 29,
              fontWeight: 600,
              color: "#E0E7FF",
            }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 999,
                backgroundColor: C.indigo,
                boxShadow: `0 0 16px ${C.indigo}`,
              }}
            />
            github.com/its-lemon/Lemix
          </div>
        </div>

        <div
          style={{
            marginTop: 42,
            fontFamily: MONO,
            fontSize: 18,
            letterSpacing: 4,
            fontWeight: 600,
            color: C.muted,
            opacity: foot,
          }}
        >
          PRESS F9 TO KEEP THE MOMENT
        </div>
      </AbsoluteFill>

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 26,
          textAlign: "center",
          fontFamily: MONO,
          fontSize: 13,
          letterSpacing: 1,
          color: C.muted,
          opacity: credit * 0.72,
        }}
      >
        Music: "Brain Dance" — Kevin MacLeod (incompetech.com) · CC BY 4.0
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Root composition
// ---------------------------------------------------------------------------

export const LemixPromo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <Html5Audio src={staticFile("music.mp3")} volume={0.82} />

      {/* whooshes before scene cuts */}
      {[94, 268, 443, 617, 791, 965, 1139].map((at) => (
        <Sfx key={at} at={at} src="whoosh.wav" volume={0.22} />
      ))}
      <Sfx at={58} src="impact.wav" volume={0.45} />
      <Sfx at={1164} src="impact.wav" volume={0.38} />
      <Sfx at={318} src="click.wav" volume={0.5} />

      <Sequence from={CUT.hook} durationInFrames={116}>
        <SceneHook />
      </Sequence>
      <Sequence from={CUT.close} durationInFrames={174}>
        <SceneClose />
      </Sequence>
      <Sequence from={CUT.f9} durationInFrames={175}>
        <SceneF9 />
      </Sequence>
      <Sequence from={CUT.library} durationInFrames={174}>
        <SceneLibrary />
      </Sequence>
      <Sequence from={CUT.audio} durationInFrames={174}>
        <SceneAudio />
      </Sequence>
      <Sequence from={CUT.editor} durationInFrames={174}>
        <SceneEditor />
      </Sequence>
      <Sequence from={CUT.yours} durationInFrames={174}>
        <SceneYours />
      </Sequence>
      <Sequence from={CUT.outro} durationInFrames={233}>
        <SceneOutro />
      </Sequence>
    </AbsoluteFill>
  );
};
