# Lemix promo video

Remotion project for the 48-second Lemix promo (`1920×1080`, `30 fps`, music + SFX).

## Run

```bash
cd promo
npm install
npm run studio   # live preview in Remotion Studio
npm run render   # renders out/lemix-promo.mp4
```

`npm run studio` / `render` / `still` automatically:

1. copy the current app screenshots and icon from `../docs/screenshots` and `../src-tauri/icons` into `public/` (`scripts/prepare-assets.mjs`);
2. synthesize the soundtrack and UI sound effects into `public/` (`scripts/gen-audio.mjs`).

## Structure

- `src/LemixPromo.tsx` — timeline, scenes and all on-screen copy (48 s = 1440 frames):
  - `0–4 s` hook: the recorder is running → **0 MB UI** when the window is closed
  - `4–10 s` close the window, UI RAM counter drops to 0, tray keeps recording
  - `10–16 s` `F9` instant replay → new clip highlighted in the library
  - `16–22 s` `F10` session recording + `F8` bookmarks
  - `22–28 s` per-app audio mixer (mute voice/music after recording)
  - `28–34 s` editor & export features + themes
  - `34–40 s` light "Yours." scene (open source, privacy, Rust + Tauri v2)
  - `40–48 s` lemix logo, tagline, GitHub URL
- `src/components.tsx` — shared visual kit: backdrops, keycaps, chips, window shots, word reveals.
- `scripts/gen-audio.mjs` — dependency-free synth: 120 BPM arrangement (pad, bass, pluck arp, lead, drums) and `click.wav` / `whoosh.wav`.
- `public/` — generated / copied assets (ignored by git).

## Customize

- Copy and timing: edit text and frame ranges in `src/LemixPromo.tsx`.
- Music: arrangement, chords and melody live in `scripts/gen-audio.mjs`; re-run `node scripts/gen-audio.mjs` after edits.
- To use your own gameplay clip, drop it into `public/` and add a `<Video>` / `<OffthreadVideo>` layer in the desired `<Sequence>`.
