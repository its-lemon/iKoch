# Lemix promo video

Remotion project for the 46.5-second Lemix promo (`1920×1080`, `30 fps`, real screen recording + gameplay + music).

## Run

```bash
cd promo
npm install
npm run studio   # live preview in Remotion Studio
npm run render   # renders out/lemix-promo.mp4
```

`npm run studio` / `render` / `still` automatically:

1. copy the current app screenshots and icon from `../docs/screenshots` and `../src-tauri/icons` into `public/` (`scripts/prepare-assets.mjs`);
2. synthesize the UI sound effects (`click.wav`, `whoosh.wav`, `impact.wav`) with `scripts/gen-audio.mjs`.

Media assets needed in `public/` (git-ignored, not committed):

- `music.mp3` — "Brain Dance" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0, trimmed to 46.5 s with a fade-out.
- `rec-editor.mp4` — screen recording of the Lemix library/editor, cropped to `1920×1040` to hide the Windows taskbar.
- `gameplay.mp4` — the SonsOfTheForest gameplay clip (audio stripped).

## Structure (24 bars at 124 BPM = 1394 frames)

- `0–3.9 s` hook: "How much RAM for instant replay?" → **70 MB** + RAM bar comparison vs Medal (`~1 GB`, "About 14× less RAM than Medal")
- `3.9–9.7 s` close the window: live library footage in a window card collapses into the tray; APP MEMORY drops `312 → 70 MB`
- `9.7–15.5 s` `F9` instant replay: gameplay clip full-bleed with F9 keycap → shrinks into a clip card (`NEW CLIP · 00:30`) with plain bullet list
- `15.5–21.3 s` library: real library footage + `F10 / F8 / F9` shortcut strip
- `21.3–27.1 s` audio: real 4-track editor footage (Game / Microphone / Discord / limusic) — "Four tracks. Zero bleed."
- `27.1–32.9 s` editor: real `Trim & compress` → `Replaced original` flow; plain feature list + real Appearance settings screenshot
- `32.9–38.7 s` light "Yours." scene (open source, privacy, Rust + Tauri v2)
- `38.7–46.5 s` Lemix logo, tagline, GitHub URL, music credit

## Customize

- Copy and timing: edit scenes and frame ranges in `src/LemixPromo.tsx` (`CUT` constants).
- Music: replace `public/music.mp3` (keep it 46.4667 s long for the current timing) and update the credit line in `SceneOutro`.
- Footage: replace `public/rec-editor.mp4` / `public/gameplay.mp4`; `startFrom` offsets are in `SceneClose`, `SceneF9`, `SceneLibrary`, `SceneAudio`, `SceneEditor`.

## Music credit

"Brain Dance" Kevin MacLeod (incompetech.com)  
Licensed under Creative Commons: By Attribution 4.0 License  
http://creativecommons.org/licenses/by/4.0/
