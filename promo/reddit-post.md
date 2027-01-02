# Reddit post kit

## Title options

1. I built an open-source Medal/ShadowPlay alternative that uses ~70 MB of RAM in the tray (Rust + Tauri, Windows & Linux)
2. Lemix — a lightweight open-source replay recorder with a built-in multi-track editor (Windows & Linux, MIT)
3. Medal eats ~1 GB of RAM. I got tired of it and built Lemix — ~70 MB, open source, Windows + Linux

## Body

```md
Hey everyone,

I've been using clip recorders for a while and got tired of how heavy they are — an Electron window, an account, telemetry, ~1 GB of RAM in the background. So I built **Lemix**, a free open-source (MIT) replay recorder in Rust + Tauri v2.

**What it does**
- **Instant replay** (`F9`) — saves the last 15 s to 5 min from a GOP-aligned RAM buffer; no need to hit record.
- **Session recording** (`F10`) — crash-safe capture, remuxed to a faststart MP4.
- **Bookmarks** (`F8`) — drop a marker on the timeline.
- **Per-app audio** — game, voice chat, music and microphone recorded to separate tracks (WASAPI process loopback on Windows, PipeWire/PulseAudio on Linux); mute, solo or boost each track in the mixer.
- **Mic chain** — RNNoise denoise, noise gate, soft limiter, push-to-talk / push-to-mute.
- **Editor** — multi-track timeline with waveforms, multi-segment cut, `0.25x–4x` speed, Discord compression presets (10 / 50 / custom MB), replace original or save as new, copy file to clipboard.
- **Runs light** — closing the window destroys the WebView UI; the recorder keeps running in the tray (~70 MB on my machine while recording, compared to roughly 1 GB for Medal).
- **Open** — MIT license, no account, no ads, no telemetry, no DLL injection into games. Windows 10/11 + Linux (Wayland & X11), 8 themes, RU/EN UI.

**Links**
- GitHub: https://github.com/its-lemon/Lemix
- Download v1.0.0 (Windows .exe/.msi, Linux .deb/.AppImage): https://github.com/its-lemon/Lemix/releases/latest

It's at 1.0.0 and I'd love feedback — especially on Linux/Wayland compatibility, audio track separation in different games, and what else you'd want in the editor.

Music in the video: "Brain Dance" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/
```

## Where to post

Read each subreddit's self-promotion rules before posting — some require flair, mod approval, or a minimum account age/karma.

- **r/opensource** — FOSS showcase, usually friendly to MIT projects.
- **r/coolgithubprojects** — GitHub project discovery.
- **r/linux_gaming** — lead with Wayland/X11 support + AppImage/.deb (check promo rules).
- **r/software** — general software; disclose that you're the developer.
- **r/Windows11** / **r/Windows10** — only if promo rules allow; focus on "lightweight alternative".
- **r/pcgaming** — very strict on self-promotion; only with mod permission.
- Avoid competitor subreddits (e.g. r/MedalTV).

## Assets

- Horizontal video (16:9, 46.5 s): `promo/out/lemix-promo.mp4`
- Poster: `promo/out/lemix-promo-poster.png`
- Screenshots: `docs/screenshots/*.png`

Tip: upload the MP4 natively to Reddit, put the GitHub link in the body (not the title), and stay around to reply to comments. For TikTok, a vertical 9:16 cut is preferred.
