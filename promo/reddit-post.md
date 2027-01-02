# Reddit post kit — vibe-coded tone

## Title options

1. Medal was eating ~1 GB of RAM, so I vibe-coded my own open-source clipper
2. I vibe-coded a lightweight Medal/ShadowPlay alternative — ~70 MB in the tray, MIT, Windows + Linux
3. My AI-assisted side project: Lemix, an open-source replay recorder that doesn't live in 1 GB of RAM

## Body

```md
Not a company, not a startup launch — I got annoyed that Medal was sitting at ~1 GB of RAM in the background, started building my own with Claude, and kept going until it turned into an actual app.

Meet **Lemix** — a free open-source (MIT) replay recorder for Windows 10/11 and Linux (Wayland/X11). Yes, it's vibe-coded: I described what I wanted, the AI wrote a lot of Rust + Tauri, I tested it on my own games, broke things, fixed things, and repeated until it worked.

What it actually does:
- **F9** saves the last 15 s – 5 min from a RAM buffer — no need to hit record first
- **F10** records the whole session, **F8** drops a bookmark
- game, voice chat, music and mic are recorded to **separate audio tracks** (WASAPI process loopback on Windows, PipeWire/PulseAudio on Linux), with a mixer to mute/boost tracks afterwards
- mic chain: RNNoise denoise, noise gate, limiter, push-to-talk
- editor: multi-segment cut, 0.25x–4x speed, Discord size presets (10 / 50 MB), replace original or save as new, copy file to clipboard
- closing the window kills the WebView UI; the recorder stays in the tray — **~70 MB while recording on my machine** (vs ~1 GB for Medal)
- 8 themes, RU/EN, autostart, disk limits, no account, no ads, no telemetry, no DLL injection

It's at v1.0.0, so it's definitely still a bit cursed in places — especially on Linux/Wayland and with some games' audio capture. That's why I'm posting: I need people to try it and tell me what breaks. Happy to answer questions about the code or the AI-assisted workflow too.

GitHub: https://github.com/its-lemon/Lemix
Download (Windows .exe/.msi, Linux .deb/.AppImage): https://github.com/its-lemon/Lemix/releases/latest

Music in the video: "Brain Dance" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/
```

## Shorter version (for r/SideProject / vibe-coding subs)

```md
I got tired of Medal eating ~1 GB of RAM, so I vibe-coded my own open-source alternative.

It's called **Lemix** — Rust + Tauri v2, MIT license, Windows + Linux. Closing the window leaves the recorder in the tray at ~70 MB on my machine, still recording the replay buffer.

- F9 = save last 15 s – 5 min
- F10 = full session recording, F8 = bookmark
- separate audio tracks for game / voice chat / music / mic + mixer in the editor
- trim, compress for Discord (10/50 MB), replace original or save as new

It's v1.0.0 and I'm sure there are buggy corners (Linux/Wayland especially). Roast it / test it / tell me what to fix.

https://github.com/its-lemon/Lemix
```

## Where to post

Read each subreddit's self-promotion rules first — some require flair, mod approval, or a minimum account age/karma.

- **r/SideProject** — best fit for the "I vibe-coded it" angle; people love screenshots + honest dev stories.
- **r/opensource** — FOSS showcase, usually friendly to MIT projects.
- **r/coolgithubprojects** — GitHub project discovery.
- **r/linux_gaming** — lead with Wayland/X11 + AppImage/.deb (check promo rules).
- **r/software** — general software; disclose that you're the developer.
- **r/vibecoding** / **r/ClaudeAI** / **r/ChatGPT** — sharing what was built with AI usually goes down well there.
- **r/Windows11** / **r/Windows10** — only if promo rules allow; focus on "lightweight alternative".
- **r/pcgaming** — very strict on self-promotion; only with mod permission.
- Avoid competitor subreddits (e.g. r/MedalTV).

## Assets

- Video: embedded in README via GitHub user-attachment (`https://github.com/user-attachments/assets/d9bb46e1-398c-4a83-9700-b39f61d0b4b7`), high-quality file at `promo/out/lemix-promo.mp4`
- Screenshots: `docs/screenshots/*.png`
