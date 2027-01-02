import React from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Img,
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
export const PROMO_DURATION = 1440; // 48 s

const SCENES = {
  hook: 0,
  close: 120,
  f9: 300,
  keys: 480,
  audio: 660,
  editor: 840,
  yours: 1020,
  outro: 1200,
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
// Scene 1 — Hook (0–116)
// ---------------------------------------------------------------------------

const SceneHook: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const reveal = spring({
    frame: f - 58,
    fps,
    config: { damping: 13, mass: 0.7, stiffness: 130 },
  });
  const labelOpacity = smooth(f, 60, 74);
  const subOpacity = smooth(f, 76, 90);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f} />

      <div
        style={{
          position: "absolute",
          top: 80,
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
          top: 352,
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
          delay={2}
          stagger={3}
          exitFrame={50}
          style={{
            fontSize: 124,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
            color: C.ink,
          }}
        />
        <WordsReveal
          text="instant replay?"
          frame={f}
          delay={11}
          stagger={3}
          accentWords={["instant", "replay?"]}
          accentColor={C.indigoLight}
          exitFrame={50}
          style={{
            fontSize: 124,
            fontWeight: 700,
            lineHeight: 1.02,
            letterSpacing: "-0.045em",
            color: C.ink,
          }}
        />
      </div>

      {/* Phase 2: 70 MB reveal */}
      <div
        style={{
          position: "absolute",
          top: 292,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          opacity: smooth(f, 58, 66),
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 1100,
            height: 420,
            top: 40,
            background:
              "radial-gradient(ellipse, rgba(99,102,241,0.4), rgba(139,92,246,0.16) 45%, transparent 70%)",
            filter: "blur(30px)",
          }}
        />
        <div
          style={{
            fontFamily: MONO,
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: 5,
            color: C.muted,
            opacity: labelOpacity,
            transform: `translateY(${(1 - labelOpacity) * 14}px)`,
          }}
        >
          LEMIX IN THE TRAY · WHILE RECORDING
        </div>
        <div
          style={{
            fontFamily: DISPLAY,
            marginTop: 6,
            fontSize: 340,
            fontWeight: 700,
            lineHeight: 0.95,
            letterSpacing: "-0.06em",
            background: "linear-gradient(180deg, #FFFFFF 35%, #B9C3FF 100%)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            transform: `scale(${0.62 + 0.38 * reveal})`,
            opacity: Math.min(1, reveal * 1.4),
          }}
        >
          70 MB
        </div>
        <div
          style={{
            marginTop: 26,
            fontSize: 40,
            fontWeight: 500,
            color: C.soft,
            letterSpacing: "-0.015em",
            opacity: subOpacity,
            transform: `translateY(${(1 - subOpacity) * 20}px)`,
          }}
        >
          Capture, replay buffer and tray — all in about 70 MB.
        </div>
      </div>

      <TrayBar frame={f} appearFrame={86} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 2 — Close the window (120–296)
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
      <Backdrop frame={f + 120} />

      {/* Heading */}
      <div style={{ position: "absolute", top: 52, left: 0, right: 0 }}>
        <WordsReveal
          text="Close the window."
          frame={f}
          delay={0}
          stagger={4}
          exitFrame={54}
          style={{
            fontSize: 98,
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
              fontSize: 98,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
              color: C.ink,
            }}
          />
        </div>
      </div>

      {/* App window */}
      <div
        style={{
          position: "absolute",
          left: 292,
          top: 252,
          width: 1180,
          transformOrigin: "center center",
          transform: `translate(${collapse * 88}px, ${(1 - open) * 60 + collapse * 420}px) rotate(${
            -1.2 + collapse * 3.5
          }deg) scale(${(0.92 + 0.08 * open) * (1 - collapse * 0.945)})`,
          opacity: Math.min(1, open * 1.3) * (1 - collapse * 0.98),
        }}
      >
        <WindowShot src="library-en.png" width={1180} />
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
          <span style={{ fontSize: 30, fontWeight: 700, color: C.muted }}>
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
            fontSize: 22,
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
// Scene 3 — F9 Instant replay (300–476)
// ---------------------------------------------------------------------------

const SceneF9: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const pressFrame = 26;
  const phaseOut = smooth(f, 54, 63);

  // Phase B
  const shotIn = spring({
    frame: f - 64,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });
  const highlight = smooth(f, 92, 104);
  const highlightPulse = 0.65 + 0.35 * Math.sin(f / 5);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 300} />

      <div style={{ position: "absolute", top: 62, left: 0, right: 0 }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
          <WordsReveal
            text="Didn't hit record?"
            frame={f}
            delay={0}
            stagger={3}
            exitFrame={52}
            style={{
              fontSize: 108,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
              color: C.ink,
            }}
          />
        </div>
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
            }}
          />
        </div>
      </div>

      {/* Phase A: big centered F9 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 1 - phaseOut,
          transform: `translateY(${-50 * phaseOut}px) scale(${1 - phaseOut * 0.06})`,
        }}
      >
        <Keycap
          label="F9"
          frame={f}
          pressFrame={pressFrame}
          size={270}
          accent={C.indigo}
          appearFrame={2}
          style={{ left: 825, top: 330 }}
        />
        <div
          style={{
            position: "absolute",
            top: 650,
            left: 0,
            right: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: smooth(f, 28, 40),
            transform: `translateY(${(1 - smooth(f, 28, 40)) * 20}px)`,
          }}
        >
          <div style={{ fontSize: 42, fontWeight: 600, color: C.ink, letterSpacing: "-0.015em" }}>
            F9 saves the last 15 s to 5 min.
          </div>
          <div
            style={{
              marginTop: 14,
              fontFamily: MONO,
              fontSize: 20,
              letterSpacing: 4,
              color: C.muted,
              fontWeight: 600,
            }}
          >
            NO RECORDING NEEDED · REPLAY BUFFER IN RAM
          </div>
        </div>
      </div>

      {/* Phase B: bullets left + library screenshot right */}
      <div
        style={{
          position: "absolute",
          left: 104,
          top: 292,
          width: 660,
          opacity: smooth(f, 64, 78),
          transform: `translateY(${(1 - smooth(f, 64, 78)) * 30}px)`,
        }}
      >
        <Keycap
          label="F9"
          frame={f}
          size={132}
          accent={C.indigo}
          appearFrame={64}
          style={{ position: "relative", left: 0, top: 0 }}
        />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 16, marginTop: 44 }}>
          <Chip frame={f} delay={84} accent={C.indigo} style={{ fontSize: 25 }}>
            <b style={{ color: C.ink, fontWeight: 700 }}>15 s – 5 min</b>
            &nbsp;replay buffer
          </Chip>
          <Chip frame={f} delay={96} accent={C.cyan} style={{ fontSize: 25 }}>
            Instant save — no waiting
          </Chip>
          <Chip frame={f} delay={108} accent={C.violet} style={{ fontSize: 25 }}>
            Optional reset after each save
          </Chip>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: 800,
          top: 288,
          width: 1020,
          transformOrigin: "left top",
          transform: `translateY(${(1 - shotIn) * 90}px) translateX(${
            (1 - shotIn) * 120
          }px) rotate(${1.4 * shotIn}deg) scale(${0.93 + 0.07 * shotIn})`,
          opacity: Math.min(1, shotIn * 1.4),
        }}
      >
        <div
          style={{
            position: "relative",
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 55px 130px rgba(0,0,0,0.6), 0 16px 40px rgba(0,0,0,0.45)",
            lineHeight: 0,
            backgroundColor: "#0c0f1c",
          }}
        >
          <Img
            src={staticFile("library-en.png")}
            style={{ width: "100%", display: "block" }}
          />
          {/* highlight first clip card */}
          <div
            style={{
              position: "absolute",
              left: "4.55%",
              top: "22.5%",
              width: "14.45%",
              height: "22.6%",
              borderRadius: 14,
              border: `${3}px solid #A5B4FC`,
              boxShadow: `0 0 ${24 + highlightPulse * 34}px rgba(99,102,241,${
                0.45 + highlightPulse * 0.35
              }), inset 0 0 26px rgba(99,102,241,0.22)`,
              opacity: highlight,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "4.9%",
              top: "15.4%",
              padding: "8px 16px",
              borderRadius: 999,
              background: "linear-gradient(90deg, #6366F1, #8B5CF6)",
              color: "#FFFFFF",
              fontFamily: MONO,
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: 2,
              lineHeight: 1,
              boxShadow: "0 12px 34px rgba(99,102,241,0.5)",
              opacity: highlight,
              transform: `translateY(${(1 - highlight) * 14}px) scale(${
                0.9 + 0.1 * highlight
              })`,
            }}
          >
            NEW CLIP · 00:30
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 4 — F10 / F8 (480–656)
// ---------------------------------------------------------------------------

const SceneKeys: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const shotIn = spring({
    frame: f - 24,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });
  const row2 = smooth(f, 70, 86);
  const toast = spring({
    frame: f - 96,
    fps,
    config: { damping: 15, mass: 0.6, stiffness: 170 },
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 480} />

      <div style={{ position: "absolute", top: 58, left: 0, right: 0 }}>
        <MonoTab frame={f} delay={0} style={{ textAlign: "center" }}>
          Sessions &amp; bookmarks
        </MonoTab>
        <WordsReveal
          text="Replays are just the start."
          frame={f}
          delay={2}
          stagger={3}
          accentWords={["just", "the", "start."]}
          accentColor={C.indigoLight}
          style={{
            marginTop: 16,
            fontSize: 94,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
      </div>

      {/* Row 1: F10 */}
      <div style={{ position: "absolute", left: 100, top: 292, opacity: smooth(f, 14, 26) }}>
        <Keycap
          label="F10"
          frame={f}
          pressFrame={10}
          size={128}
          accent={C.rose}
          appearFrame={0}
          style={{ position: "relative", left: 0, top: 0 }}
        />
        <div
          style={{
            position: "absolute",
            left: 170,
            top: 18,
            width: 545,
            opacity: smooth(f, 16, 26),
          }}
        >
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 43,
              fontWeight: 700,
              letterSpacing: "-0.03em",
            }}
          >
            Record the whole session.
          </div>
          <div style={{ marginTop: 12, fontSize: 24, color: C.muted, lineHeight: 1.35 }}>
            Survives a crash. Saves as a{" "}
            <span style={{ color: C.soft, fontWeight: 600 }}>faststart MP4</span>.
          </div>
        </div>
      </div>

      {/* Row 2: F8 */}
      <div
        style={{
          position: "absolute",
          left: 100,
          top: 496,
          opacity: row2,
          transform: `translateY(${(1 - row2) * 26}px)`,
        }}
      >
        <Keycap
          label="F8"
          frame={f}
          pressFrame={84}
          size={128}
          accent={C.amber}
          appearFrame={70}
          style={{ position: "relative", left: 0, top: 0 }}
        />
        <div style={{ position: "absolute", left: 170, top: 18, width: 545 }}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 43,
              fontWeight: 700,
              letterSpacing: "-0.03em",
            }}
          >
            Tag the exact moment.
          </div>
          <div style={{ marginTop: 12, fontSize: 24, color: C.muted, lineHeight: 1.35 }}>
            Bookmarks land on the timeline and card.
          </div>
        </div>
      </div>

      {/* Row 3: extras */}
      <div style={{ position: "absolute", left: 100, top: 700 }}>
        <Chip frame={f} delay={112} accent={C.green}>
          Auto game detection · auto-pause when unfocused
        </Chip>
      </div>

      {/* Editor screenshot right */}
      <div
        style={{
          position: "absolute",
          left: 810,
          top: 286,
          width: 1020,
          transformOrigin: "center center",
          transform: `translateY(${(1 - shotIn) * 100}px) translateX(${
            (1 - shotIn) * 110
          }px) rotate(${1.4 * shotIn}deg) scale(${0.93 + 0.07 * shotIn})`,
          opacity: Math.min(1, shotIn * 1.4),
        }}
      >
        <WindowShot src="editor-en.png" width={1020} />
      </div>

      {/* bookmark toast */}
      <div
        style={{
          position: "absolute",
          left: 1520,
          top: 226,
          display: "inline-flex",
          alignItems: "center",
          gap: 12,
          padding: "12px 20px",
          borderRadius: 16,
          backgroundColor: "rgba(34,26,16,0.92)",
          border: "1px solid rgba(245,158,11,0.45)",
          boxShadow: "0 20px 50px rgba(0,0,0,0.45), 0 0 34px rgba(245,158,11,0.18)",
          fontFamily: MONO,
          fontSize: 19,
          fontWeight: 600,
          color: "#FCD34D",
          opacity: toast,
          transform: `translateY(${(1 - toast) * 20}px) scale(${0.9 + 0.1 * toast})`,
        }}
      >
        <span
          style={{
            width: 12,
            height: 12,
            backgroundColor: C.amber,
            transform: "rotate(45deg)",
            borderRadius: 2,
            boxShadow: `0 0 14px ${C.amber}`,
          }}
        />
        Bookmark · 00:12.4
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 5 — Audio tracks (660–836)
// ---------------------------------------------------------------------------

const WAVE_TRACKS = [
  { label: "Game", color: C.amber, muteAt: 9999, seed: 1.3 },
  { label: "Voice chat", color: C.cyan, muteAt: 68, seed: 3.7 },
  { label: "Music", color: C.violet, muteAt: 108, seed: 6.1 },
  { label: "Microphone", color: C.green, muteAt: 9999, seed: 9.4 },
];

const SceneAudio: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const panelIn = easeOut(f, 0, 16);
  const bars = 82;

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 660} />

      <div style={{ position: "absolute", left: 110, top: 72 }}>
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
            marginTop: 14,
            justifyContent: "flex-start",
            fontSize: 94,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
        <div
          style={{
            marginTop: 16,
            fontSize: 28,
            color: C.muted,
            opacity: smooth(f, 20, 34),
          }}
        >
          Game, voice chat, music and microphone record to their own tracks.
        </div>
      </div>

      {/* Mixer panel */}
      <div
        style={{
          position: "absolute",
          left: 110,
          top: 316,
          width: 1700,
          height: 486,
          padding: "26px 40px 24px",
          borderRadius: 30,
          backgroundColor: "rgba(17,21,42,0.86)",
          border: "1px solid rgba(255,255,255,0.11)",
          boxShadow: "0 45px 110px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)",
          opacity: panelIn,
          transform: `translateY(${(1 - panelIn) * 50}px)`,
          overflow: "hidden",
          boxSizing: "border-box",
        }}
      >
        {/* header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: 16,
            borderBottom: "1px solid rgba(255,255,255,0.07)",
            fontFamily: MONO,
            fontSize: 17,
            letterSpacing: 3,
            fontWeight: 600,
            color: C.muted,
          }}
        >
          <span>LEMIX EDITOR · MIXER</span>
          <span style={{ color: C.dim }}>4 TRACKS · SYNCED</span>
        </div>

        {/* playhead */}
        <div
          style={{
            position: "absolute",
            top: 72,
            bottom: 26,
            left: 40 + 250 + 28 + ((f * 3.1 + 140) % 1110),
            width: 2,
            backgroundColor: "rgba(255,255,255,0.55)",
            boxShadow: "0 0 12px rgba(255,255,255,0.35)",
            opacity: panelIn * 0.8,
          }}
        />

        {WAVE_TRACKS.map((tr, ti) => {
          const mute = smooth(f, tr.muteAt, tr.muteAt + 10);
          const muted = mute > 0.5;
          const rowIn = smooth(f, 8 + ti * 5, 22 + ti * 5);
          return (
            <div
              key={tr.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 28,
                height: 96,
                opacity: rowIn,
              }}
            >
              <div
                style={{
                  width: 250,
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    backgroundColor: tr.color,
                    boxShadow: `0 0 14px ${tr.color}`,
                    opacity: 1 - mute * 0.65,
                  }}
                />
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    color: muted ? C.dim : C.soft,
                    letterSpacing: "-0.01em",
                  }}
                >
                  {tr.label}
                </span>
              </div>

              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  height: 72,
                  opacity: 1 - mute * 0.72,
                }}
              >
                {Array.from({ length: bars }).map((_, i) => {
                  const base =
                    0.18 +
                    0.82 *
                      Math.abs(
                        Math.sin(i * 0.33 + tr.seed) *
                          Math.cos(i * 0.115 + tr.seed * 0.7)
                      );
                  const pulse =
                    0.82 +
                    0.18 * Math.sin(f * 0.32 + i * 0.55 + tr.seed * 2);
                  const h = Math.max(4, base * pulse * 62 * (1 - mute * 0.55));
                  return (
                    <span
                      key={i}
                      style={{
                        width: 8,
                        height: h,
                        borderRadius: 4,
                        backgroundColor: tr.color,
                        flexShrink: 0,
                      }}
                    />
                  );
                })}
              </div>

              <div
                style={{
                  width: 88,
                  textAlign: "right",
                  fontFamily: MONO,
                  fontSize: 22,
                  fontWeight: 600,
                  color: muted ? C.dim : C.muted,
                  flexShrink: 0,
                }}
              >
                {Math.round(100 * (1 - mute))}%
              </div>

              <div
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 14,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: muted
                    ? "rgba(251,113,133,0.18)"
                    : "rgba(255,255,255,0.05)",
                  border: `1.5px solid ${
                    muted ? C.rose : "rgba(255,255,255,0.13)"
                  }`,
                  color: muted ? C.rose : C.soft,
                  fontFamily: FONT,
                  fontWeight: 700,
                  fontSize: 20,
                  flexShrink: 0,
                  transform: `scale(${1 + 0.1 * Math.sin(Math.min(1, mute) * Math.PI)})`,
                  boxShadow: muted ? `0 0 24px rgba(251,113,133,0.28)` : undefined,
                }}
              >
                M
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 842,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <Chip
          frame={f}
          delay={124}
          accent={C.green}
          style={{ fontSize: 26, padding: "14px 24px" }}
          icon={<span style={{ color: C.green, fontWeight: 700, fontSize: 24 }}>✓</span>}
        >
          Friends too loud? Mute or boost any track after the clip is saved.
        </Chip>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 6 — Editor & export (840–1016)
// ---------------------------------------------------------------------------

const THEME_SWATCHES = [
  "#6366F1",
  "#4F6EF7",
  "#06B6D4",
  "#E11D48",
  "#10B981",
  "#38BDF8",
  "#A855F7",
  "#F59E0B",
];

const SceneEditor: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  const shotIn = spring({
    frame: f - 4,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 120 },
  });
  const themeCard = spring({
    frame: f - 94,
    fps,
    config: { damping: 15, mass: 0.6, stiffness: 170 },
  });

  const features = [
    { text: "0.25x – 4x speed", accent: C.cyan, delay: 22 },
    { text: "Discord compress · 10 / 50 MB", accent: C.amber, delay: 36 },
    { text: "GIF & PNG export", accent: C.violet, delay: 50 },
    { text: "Replace original or save as new", accent: C.indigo, delay: 64 },
    { text: "Copy clip to clipboard", accent: C.green, delay: 78 },
  ];

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink }}>
      <Backdrop frame={f + 840} />

      <div style={{ position: "absolute", top: 56, left: 0, right: 0 }}>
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
            marginTop: 14,
            fontSize: 92,
            fontWeight: 700,
            letterSpacing: "-0.04em",
            lineHeight: 1.05,
            color: C.ink,
          }}
        />
      </div>

      <div
        style={{
          position: "absolute",
          left: 58,
          top: 290,
          width: 1120,
          transformOrigin: "center center",
          transform: `translateY(${(1 - shotIn) * 100}px) rotate(${
            (-1.3 + (1 - shotIn) * 1.5) * shotIn
          }deg) scale(${(0.93 + 0.07 * shotIn) * (1 + 0.035 * smooth(f, 10, 180))})`,
          opacity: Math.min(1, shotIn * 1.4),
        }}
      >
        <WindowShot src="editor-en.png" width={1120} />
      </div>

      {/* Feature chips */}
      <div
        style={{
          position: "absolute",
          left: 1236,
          top: 294,
          width: 590,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 15,
        }}
      >
        {features.map((item) => (
          <Chip
            key={item.text}
            frame={f}
            delay={item.delay}
            accent={item.accent}
            style={{ fontSize: 25, padding: "13px 22px" }}
          >
            {item.text}
          </Chip>
        ))}
      </div>

      {/* Theme swatches card */}
      <div
        style={{
          position: "absolute",
          left: 1236,
          top: 664,
          width: 570,
          padding: "22px 26px",
          borderRadius: 22,
          backgroundColor: "rgba(17,21,42,0.82)",
          border: "1px solid rgba(255,255,255,0.11)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.4)",
          opacity: themeCard,
          transform: `translateY(${(1 - themeCard) * 26}px) scale(${
            0.94 + 0.06 * themeCard
          })`,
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
          8 THEMES + CUSTOM ACCENT
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 18 }}>
          {THEME_SWATCHES.map((color, i) => {
            const p = spring({
              frame: f - 100 - i * 3,
              fps,
              config: { damping: 12, stiffness: 220, mass: 0.5 },
            });
            return (
              <span
                key={color}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 999,
                  backgroundColor: color,
                  boxShadow:
                    i === 0
                      ? `0 0 0 3px #12162B, 0 0 0 5px ${color}, 0 0 26px ${color}`
                      : `0 8px 20px rgba(0,0,0,0.35)`,
                  transform: `scale(${p})`,
                  opacity: p,
                }}
              />
            );
          })}
        </div>
        <div style={{ marginTop: 16, fontSize: 22, color: C.soft, fontWeight: 500 }}>
          Pick a theme, dial in your accent.
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Scene 7 — Yours (light) (1020–1196)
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
      <Backdrop frame={f + 1020} variant="paper" />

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
                  fontWeight: 800,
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
              fontWeight: 800,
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
        {/* window chrome */}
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

        {/* brand row */}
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

        {/* terminal body */}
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
// Scene 8 — Outro (1200–1440)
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
  const fadeOut = interpolate(f, [226, 240], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const letters = ["L", "e", "m", "i", "x"];

  return (
    <AbsoluteFill style={{ fontFamily: FONT, color: C.ink, opacity: fadeOut }}>
      <Backdrop frame={f + 1200} glowStrength={1.25} />

      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          paddingBottom: 26,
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
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Root composition
// ---------------------------------------------------------------------------

export const LemixPromo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: "hidden" }}>
      <Html5Audio src={staticFile("music.wav")} volume={0.85} />

      {/* whooshes before scene cuts */}
      {[112, 292, 472, 652, 832, 1012, 1192].map((at) => (
        <Sfx key={at} at={at} src="whoosh.wav" volume={0.32} />
      ))}
      <Sfx at={60} src="impact.wav" volume={0.5} />
      <Sfx at={1204} src="impact.wav" volume={0.42} />

      {/* key presses & mixer clicks */}
      <Sfx at={326} src="click.wav" volume={0.55} />
      <Sfx at={490} src="click.wav" volume={0.5} />
      <Sfx at={564} src="click.wav" volume={0.5} />
      <Sfx at={728} src="click.wav" volume={0.45} />
      <Sfx at={768} src="click.wav" volume={0.45} />

      <Sequence from={SCENES.hook} durationInFrames={116}>
        <SceneHook />
      </Sequence>
      <Sequence from={SCENES.close} durationInFrames={180}>
        <SceneClose />
      </Sequence>
      <Sequence from={SCENES.f9} durationInFrames={180}>
        <SceneF9 />
      </Sequence>
      <Sequence from={SCENES.keys} durationInFrames={180}>
        <SceneKeys />
      </Sequence>
      <Sequence from={SCENES.audio} durationInFrames={180}>
        <SceneAudio />
      </Sequence>
      <Sequence from={SCENES.editor} durationInFrames={180}>
        <SceneEditor />
      </Sequence>
      <Sequence from={SCENES.yours} durationInFrames={180}>
        <SceneYours />
      </Sequence>
      <Sequence from={SCENES.outro} durationInFrames={240}>
        <SceneOutro />
      </Sequence>
    </AbsoluteFill>
  );
};
