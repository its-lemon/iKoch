// Synthesizes the promo soundtrack + UI sound effects with zero dependencies.
// Run: node scripts/gen-audio.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SR = 44100;
const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s
const BAR = BEAT * 4; // 2 s
const BARS = 24;
const DURATION = BARS * BAR; // 48 s
const N = Math.round(SR * DURATION);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public");
mkdirSync(outDir, { recursive: true });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const panGains = (p) => {
  const a = ((p + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

function createTrack(seconds) {
  const len = Math.round(SR * seconds);
  return { len, l: new Float64Array(len), r: new Float64Array(len) };
}

function put(track, idx, l, r) {
  if (idx >= 0 && idx < track.len) {
    track.l[idx] += l;
    track.r[idx] += r;
  }
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

function addKick(track, startSec, amp) {
  const start = Math.round(startSec * SR);
  let phase = 0;
  const rnd = mulberry32(Math.round(startSec * 1000) + 7);
  for (let i = 0; i < 0.36 * SR; i++) {
    const t = i / SR;
    const f = 44 + 120 * Math.exp(-t / 0.045);
    phase += (2 * Math.PI * f) / SR;
    const env = Math.exp(-t / 0.115) * Math.min(1, t / 0.002);
    const click = (rnd() * 2 - 1) * Math.exp(-t / 0.004) * 0.22;
    const s = (Math.sin(phase) * 0.9 + click) * env * amp;
    put(track, start + i, s, s);
  }
}

function addHat(track, startSec, amp, open = false, pan = 0.25) {
  const start = Math.round(startSec * SR);
  const decay = open ? 0.11 : 0.024;
  const rnd = mulberry32(Math.round(startSec * 1000) + 11);
  let prevX = 0;
  let prevY = 0;
  const [gl, gr] = panGains(pan);
  for (let i = 0; i < 0.28 * SR; i++) {
    const t = i / SR;
    const x = rnd() * 2 - 1;
    const y = 0.86 * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    const env = Math.exp(-t / decay) * Math.min(1, t / 0.001);
    const s = y * env * amp;
    put(track, start + i, s * gl, s * gr);
  }
}

function addClap(track, startSec, amp) {
  const start = Math.round(startSec * SR);
  const rnd = mulberry32(Math.round(startSec * 1000) + 19);
  let hpX = 0;
  let hpY = 0;
  let lp = 0;
  for (let i = 0; i < 0.32 * SR; i++) {
    const t = i / SR;
    const x = rnd() * 2 - 1;
    hpY = 0.93 * (hpY + x - hpX);
    hpX = x;
    lp += 0.32 * (hpY - lp);
    const bursts =
      Math.exp(-t / 0.085) * Math.min(1, t / 0.002) +
      (t > 0.011 ? 0.6 * Math.exp(-(t - 0.011) / 0.05) : 0) +
      (t > 0.024 ? 0.35 * Math.exp(-(t - 0.024) / 0.04) : 0);
    const s = lp * bursts * amp * 0.8;
    put(track, start + i, s * 0.92, s);
  }
}

function addCrash(track, startSec, amp) {
  const start = Math.round(startSec * SR);
  const rnd = mulberry32(Math.round(startSec * 1000) + 31);
  let hpX = 0;
  let hpY = 0;
  for (let i = 0; i < 1.4 * SR; i++) {
    const t = i / SR;
    const x = rnd() * 2 - 1;
    hpY = 0.9 * (hpY + x - hpX);
    hpX = x;
    const env = Math.exp(-t / 0.42) * Math.min(1, t / 0.002);
    const s = hpY * env * amp;
    put(track, start + i, s * 0.9, s);
  }
}

function addBass(track, startSec, durSec, freq, amp) {
  const start = Math.round(startSec * SR);
  let ph = 0;
  let lp = 0;
  const total = Math.round((durSec + 0.09) * SR);
  const a = 1 - Math.exp((-2 * Math.PI * 320) / SR);
  for (let i = 0; i < total; i++) {
    const t = i / SR;
    ph += freq / SR;
    if (ph >= 1) ph -= 1;
    const saw = 2 * ph - 1;
    const sq = ph < 0.5 ? 1 : -1;
    const sub = Math.sin(2 * Math.PI * ph);
    const raw = saw * 0.5 + sq * 0.22 + sub * 0.55;
    lp += a * (raw - lp);
    const env =
      Math.min(1, t / 0.006) *
      (t < durSec ? 1 : Math.max(0, 1 - (t - durSec) / 0.08)) *
      (0.75 + 0.25 * Math.exp(-t / 0.12));
    const s = lp * env * amp;
    put(track, start + i, s, s);
  }
}

function addPad(track, startSec, durSec, notes, amp) {
  const start = Math.round(startSec * SR);
  const release = 1.1;
  const total = Math.round((durSec + release) * SR);
  const a = 1 - Math.exp((-2 * Math.PI * 1300) / SR);
  notes.forEach((note, ni) => {
    const base = midi(note);
    for (const det of [-0.0045, 0.0045, 0.0015]) {
      const freq = base * (1 + det);
      const [gl, gr] = panGains(((ni % 3) - 1) * 0.45 + det * 20);
      let ph = (ni * 0.17 + det * 10) % 1;
      let lp = 0;
      for (let i = 0; i < total; i++) {
        const t = i / SR;
        ph += freq / SR;
        if (ph >= 1) ph -= 1;
        const raw = 2 * ph - 1;
        lp += a * (raw - lp);
        const env =
          Math.min(1, t / 0.55) *
          (t > durSec ? Math.max(0, 1 - (t - durSec) / release) : 1);
        const s = lp * env * amp * 0.33;
        put(track, start + i, s * gl, s * gr);
      }
    }
  });
}

function addPluck(track, startSec, freq, amp, pan = 0) {
  const start = Math.round(startSec * SR);
  let ph = 0;
  const [gl, gr] = panGains(pan);
  for (let i = 0; i < 0.42 * SR; i++) {
    const t = i / SR;
    ph += freq / SR;
    if (ph >= 1) ph -= 1;
    const w =
      Math.sin(2 * Math.PI * ph) * 0.65 +
      Math.sin(4 * Math.PI * ph) * 0.18 +
      Math.sin(6 * Math.PI * ph) * 0.06;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.115);
    const s = w * env * amp;
    put(track, start + i, s * gl, s * gr);
  }
}

function addLead(track, startSec, durSec, freq, amp) {
  const start = Math.round(startSec * SR);
  let ph = 0;
  let lp = 0;
  const total = Math.round((durSec + 0.1) * SR);
  const a = 1 - Math.exp((-2 * Math.PI * 2100) / SR);
  for (let i = 0; i < total; i++) {
    const t = i / SR;
    const vib = 1 + Math.sin(2 * Math.PI * 5.4 * t) * 0.0035;
    ph += (freq * vib) / SR;
    if (ph >= 1) ph -= 1;
    const raw = (2 * ph - 1) * 0.6 + (ph < 0.5 ? 1 : -1) * 0.16;
    lp += a * (raw - lp);
    const env =
      Math.min(1, t / 0.008) *
      (0.65 + 0.35 * Math.exp(-t / 0.09)) *
      (t < durSec ? 1 : Math.max(0, 1 - (t - durSec) / 0.09));
    const s = lp * env * amp;
    put(track, start + i, s * 0.72, s * 0.72);
  }
}

function addRiser(track, startSec, durSec, amp) {
  const start = Math.round(startSec * SR);
  const rnd = mulberry32(991);
  const total = Math.round(durSec * SR);
  let lp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SR;
    const p = t / durSec;
    const a = 1 - Math.exp((-2 * Math.PI * (300 + 5200 * p * p)) / SR);
    const x = rnd() * 2 - 1;
    lp += a * (x - lp);
    const env = p * p * (1 - Math.pow(p, 12));
    const s = lp * env * amp;
    put(track, start + i, s * (0.6 + 0.4 * Math.sin(p * Math.PI)), s * (0.6 + 0.4 * Math.cos(p * Math.PI)));
  }
}

// ---------------------------------------------------------------------------
// Arrangement (24 bars of 4/4 at 120 BPM)
// ---------------------------------------------------------------------------

const track = createTrack(DURATION);
const chords = [
  { bass: 33, notes: [57, 60, 64] }, // Am
  { bass: 29, notes: [53, 57, 60] }, // F
  { bass: 36, notes: [60, 64, 67] }, // C
  { bass: 31, notes: [55, 59, 62] }, // G
];
const arpPattern = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2];
const melodies = [
  [76, 76, 74, 72, 69, 72, 74, 76],
  [72, 72, 69, 65, 69, 72, 74, 72],
  [76, 76, 79, 76, 74, 72, 74, 76],
  [74, 74, 71, 67, 71, 74, 76, 74],
];

for (let bar = 0; bar < BARS; bar++) {
  const t0 = bar * BAR;
  const chord = chords[bar % 4];
  const section =
    bar < 2 ? "intro" : bar < 17 ? "groove" : bar < 20 ? "light" : "outro";

  // Pad runs through everything except the final hit bar.
  if (bar < 23) {
    const padAmp = section === "light" ? 0.07 : 0.055;
    addPad(track, t0, BAR + 0.15, chord.notes, padAmp);
  }

  if (section === "intro") {
    addKick(track, t0, 0.34);
    for (let s = 0; s < 8; s++) {
      addHat(track, t0 + s * 0.25, s % 2 === 0 ? 0.045 : 0.02, false, 0.3);
    }
    for (let s = 0; s < 8; s++) {
      const note = chord.notes[arpPattern[s] % 3] + 12;
      addPluck(track, t0 + s * 0.25, midi(note), 0.045, s % 2 ? 0.35 : -0.35);
    }
  }

  if (section === "groove") {
    for (let beat = 0; beat < 4; beat++) {
      addKick(track, t0 + beat * BEAT, 0.52);
    }
    for (let step = 0; step < 16; step++) {
      const t = t0 + step * 0.125;
      const beatPos = step % 4; // 16th index inside a beat
      if (beatPos === 2) addHat(track, t, 0.115, false, 0.28);
      else if (beatPos === 0 && step % 8 === 4) addHat(track, t, 0.05, true, -0.2);
      else if (beatPos === 3 && bar % 2 === 1) addHat(track, t, 0.04, false, 0.15);
    }
    addClap(track, t0 + 1 * BEAT, 0.2);
    addClap(track, t0 + 3 * BEAT, 0.2);

    for (let s = 0; s < 8; s++) {
      let note = chord.bass + (s === 7 && bar % 4 === 3 ? 12 : 0);
      if (s === 3 || s === 6) note += 12;
      const freq = midi(note);
      addBass(track, t0 + s * 0.25, 0.21, freq, 0.2);
    }

    for (let step = 0; step < 16; step++) {
      const idx = arpPattern[step];
      const octave = step % 8 >= 4 ? 24 : 12;
      const note = chord.notes[idx] + octave;
      addPluck(
        track,
        t0 + step * 0.125,
        midi(note),
        bar % 4 === 0 && step === 0 ? 0.075 : 0.05,
        step % 2 ? 0.42 : -0.42
      );
    }

    if (bar >= 12 && bar <= 16) {
      const melody = melodies[bar % 4];
      for (let s = 0; s < 8; s++) {
        addLead(track, t0 + s * 0.25, 0.2, midi(melody[s]), 0.09);
      }
    }
  }

  if (section === "light") {
    for (let s = 0; s < 8; s++) {
      addHat(track, t0 + s * 0.25 + 0.125, 0.04, false, 0.3);
    }
    addClap(track, t0 + 3 * BEAT, 0.09);
    for (let s = 0; s < 4; s++) {
      const note = chord.notes[(s + bar) % 3] + 12;
      addPluck(track, t0 + s * 0.5, midi(note), 0.065, s % 2 ? 0.4 : -0.4);
    }
    addBass(track, t0, BAR - 0.05, midi(chord.bass), 0.1);
  }

  if (section === "outro") {
    if (bar < 23) {
      for (let beat = 0; beat < 4; beat++) {
        addKick(track, t0 + beat * BEAT, 0.52);
      }
      for (let step = 0; step < 16; step++) {
        if (step % 4 === 2) addHat(track, t0 + step * 0.125, 0.11, false, 0.28);
      }
      addClap(track, t0 + 1 * BEAT, 0.2);
      addClap(track, t0 + 3 * BEAT, 0.2);
      for (let s = 0; s < 8; s++) {
        addBass(track, t0 + s * 0.25, 0.21, midi(chord.bass), 0.2);
      }
      for (let step = 0; step < 16; step++) {
        const note = chord.notes[arpPattern[step] % 3] + (step % 8 >= 4 ? 24 : 12);
        addPluck(track, t0 + step * 0.125, midi(note), 0.052, step % 2 ? 0.42 : -0.42);
      }
      const melody = melodies[bar % 4];
      for (let s = 0; s < 8; s++) {
        addLead(track, t0 + s * 0.25, 0.2, midi(melody[s]), 0.095);
      }
    } else {
      // Final bar (46–48s): big sustained hit, then fade out.
      addKick(track, t0, 0.58);
      addCrash(track, t0, 0.16);
      addPad(track, t0, 1.75, [45, 57, 60, 64, 69, 72], 0.095);
      addBass(track, t0, 1.72, midi(33), 0.24);
      addPluck(track, t0, midi(81), 0.09, -0.2);
      addPluck(track, t0 + 0.125, midi(76), 0.08, 0.2);
      addLead(track, t0, 1.5, midi(76), 0.085);
    }
  }
}

// Section accents.
addCrash(track, 2 * BAR, 0.12); // 4s groove entry
addCrash(track, 12 * BAR, 0.09); // 24s full feature section
addCrash(track, 20 * BAR, 0.13); // 40s outro
addRiser(track, 2 * BAR - 1.25, 1.25, 0.16); // into 4s
addRiser(track, 20 * BAR - 1.5, 1.5, 0.18); // into 40s

// Ping-pong delay on the plucks is baked in the mix above (dry); add subtle
// widening by copying every echo through a short feedback delay.
{
  const delay = Math.round(0.375 * SR);
  const wetL = new Float64Array(N);
  const wetR = new Float64Array(N);
  for (let i = N - 1; i >= delay; i--) {
    wetL[i] = track.r[i - delay] * 0.22 + wetR[i - delay] * 0.18;
    wetR[i] = track.l[i - delay] * 0.22 + wetL[i - delay] * 0.18;
  }
  for (let i = 0; i < N; i++) {
    track.l[i] += wetL[i];
    track.r[i] += wetR[i];
  }
}

// Master: fades, peak normalization, soft-clip, 16-bit PCM WAV.
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  let fade = 1;
  if (t < 0.04) fade = t / 0.04;
  if (t > DURATION - 1.0) fade = Math.max(0, (DURATION - t) / 1.0);
  track.l[i] *= fade;
  track.r[i] *= fade;
  peak = Math.max(peak, Math.abs(track.l[i]), Math.abs(track.r[i]));
}
const gain = peak > 0 ? 0.9 / peak : 1;

function writeWav(path, left, right) {
  const len = left.length;
  const buf = Buffer.alloc(44 + len * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + len * 4, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(len * 4, 40);
  for (let i = 0; i < len; i++) {
    const l = Math.max(-1, Math.min(1, Math.tanh(left[i] * 1.15)));
    const r = Math.max(-1, Math.min(1, Math.tanh(right[i] * 1.15)));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
  }
  writeFileSync(path, buf);
}

// The promo uses a licensed track (`public/music.mp3`); the synth bed is opt-in.
if (process.argv.includes("--music")) {
  writeWav(
    resolve(outDir, "music.wav"),
    track.l.map((v) => v * gain),
    track.r.map((v) => v * gain)
  );
}

// ---------------------------------------------------------------------------
// UI sound effects
// ---------------------------------------------------------------------------

function makeClick() {
  const t = createTrack(0.22);
  const rnd = mulberry32(4242);
  let phase = 0;
  for (let i = 0; i < 0.22 * SR; i++) {
    const s = i / SR;
    const f = 72 + 95 * Math.exp(-s / 0.018);
    phase += (2 * Math.PI * f) / SR;
    const thock = Math.sin(phase) * Math.exp(-s / 0.045);
    const tick = (rnd() * 2 - 1) * Math.exp(-s / 0.0025) * 0.35;
    const high =
      Math.sin(2 * Math.PI * 1650 * s) * Math.exp(-s / 0.006) * 0.12;
    const v = (thock + tick + high) * Math.min(1, s / 0.0008);
    put(t, i, v, v);
  }
  return t;
}

function makeWhoosh() {
  const t = createTrack(0.8);
  const rnd = mulberry32(5150);
  const dur = 0.8;
  let lp = 0;
  let lp2 = 0;
  for (let i = 0; i < dur * SR; i++) {
    const s = i / SR;
    const p = s / dur;
    const env = Math.pow(Math.sin(Math.PI * p), 2);
    const x = rnd() * 2 - 1;
    const a = 1 - Math.exp((-2 * Math.PI * (450 + 4200 * p)) / SR);
    lp += a * (x - lp);
    lp2 += a * (lp - lp2);
    const sweep = Math.sin(2 * Math.PI * (180 + 620 * p * p) * s) * 0.12;
    const v = (lp2 * 0.85 + sweep) * env;
    const pan = p;
    const [gl, gr] = panGains((pan - 0.5) * 0.8);
    put(t, i, v * gl, v * gr);
  }
  return t;
}

function makeImpact() {
  const t = createTrack(1.8);
  const rnd = mulberry32(6060);
  let phase = 0;
  let hpX = 0;
  let hpY = 0;
  for (let i = 0; i < 1.8 * SR; i++) {
    const s = i / SR;
    const f = 36 + 78 * Math.exp(-s / 0.05);
    phase += (2 * Math.PI * f) / SR;
    const sub = Math.sin(phase) * Math.exp(-s / 0.34) * 0.95;
    const x = rnd() * 2 - 1;
    hpY = 0.9 * (hpY + x - hpX);
    hpX = x;
    const air = hpY * Math.exp(-s / 0.26) * 0.26;
    const v = (sub + air) * Math.min(1, s / 0.004);
    put(t, i, v, v);
  }
  return t;
}

function normalizeAndWrite(t, name, peakTarget) {
  let peak = 0;
  for (let i = 0; i < t.len; i++) {
    peak = Math.max(peak, Math.abs(t.l[i]), Math.abs(t.r[i]));
  }
  const g = peak > 0 ? peakTarget / peak : 1;
  writeWav(
    resolve(outDir, name),
    t.l.map((v) => v * g),
    t.r.map((v) => v * g)
  );
}

normalizeAndWrite(makeClick(), "click.wav", 0.85);
normalizeAndWrite(makeWhoosh(), "whoosh.wav", 0.6);
normalizeAndWrite(makeImpact(), "impact.wav", 0.85);

console.log(`Generated UI sound effects in ${outDir}`);
