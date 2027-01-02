# Reddit post kit

## Title options

1. Medal was eating ~1 GB of RAM, so I vibe-coded my own open-source clipper
2. I vibe-coded an open-source Medal/ShadowPlay alternative — ~70 MB in the tray, Windows + Linux
3. Vibe-coded my own game recorder: open source, Rust + Tauri, ~70 MB in the tray

## Main body

```md
Medal was sitting at around 1 GB of RAM in the background and I got tired of it, so I vibe-coded my own recorder. It's called Lemix — open source (MIT), Rust + Tauri v2, Windows 10/11 and Linux (Wayland/X11).

What's in it:

- F9 saves the last 15 s to 5 min from a replay buffer in RAM, no need to hit record first. F10 records a full session, F8 adds a bookmark.
- Game, voice chat, music and mic are recorded as separate audio tracks, so you can mute or boost any of them in the editor afterwards.
- Multi-track timeline, multi-segment trim, 0.25x–4x speed, Discord size presets (10 / 50 MB), replace original or save as new.
- Mic chain: RNNoise denoise, noise gate, soft limiter, push-to-talk.
- Close the window and the UI/WebView is gone — the recorder stays in the tray. On my PC it's around 70 MB while recording.
- No account, no ads, no telemetry, no DLL injection into games.

It's at 1.0.0. Since it's vibe-coded and mostly tested by me, expect rough edges — Linux/Wayland and per-app audio in some games are the most likely to break first. If you try it, tell me what's broken; issues and PRs are welcome.

GitHub: https://github.com/its-lemon/Lemix
Downloads: https://github.com/its-lemon/Lemix/releases/latest

Music in the video: "Brain Dance" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/
```

## Short version (r/SideProject / subreddits that prefer a brief post)

```md
I got tired of Medal eating ~1 GB of RAM, so I vibe-coded my own open-source clipper.

It's called Lemix — Rust + Tauri v2, MIT, Windows + Linux. F9 saves the last 15 s – 5 min from a RAM buffer, F10 records a full session. Game, voice chat, music and mic are separate audio tracks and can be mixed after recording. Close the window and it keeps recording from the tray at ~70 MB on my PC.

It's v1.0.0 and definitely still buggy in places (Linux/Wayland especially). Would love if you test it and tell me what breaks.

https://github.com/its-lemon/Lemix
```

## Where to post

Read each subreddit's self-promotion rules first — some require flair, mod approval, or a minimum account age/karma.

- **r/SideProject** — good fit for the vibe-coded angle; people like seeing the app + the story.
- **r/opensource** — FOSS showcase, usually friendly to MIT projects.
- **r/coolgithubprojects** — GitHub project discovery.
- **r/linux_gaming** — lead with Wayland/X11 + AppImage/.deb (check promo rules).
- **r/software** — general software; disclose that you're the developer.
- **r/vibecoding** / **r/ClaudeAI** — sharing what was built with AI usually goes down well there.
- **r/Windows11** / **r/Windows10** — only if promo rules allow; focus on the lightweight angle.
- **r/pcgaming** — very strict on self-promotion; only with mod permission.
- Avoid competitor subreddits (e.g. r/MedalTV).

## Assets

- Video: embedded in README via GitHub user-attachment (`https://github.com/user-attachments/assets/d9bb46e1-398c-4a83-9700-b39f61d0b4b7`), high-quality file at `promo/out/lemix-promo.mp4`
- Screenshots: `docs/screenshots/*.png`
