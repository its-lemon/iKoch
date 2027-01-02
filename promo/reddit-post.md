# Reddit post kit

## Title options

1. I built an open-source Medal/ShadowPlay alternative — ~70 MB in the tray, MIT, Windows and Linux
2. Made my own game clipper because Medal was using ~1 GB of RAM (open source, Windows + Linux)
3. Lemix — open-source replay recorder and editor for Windows and Linux

## Main body

```md
I got tired of Medal eating around 1 GB of RAM in the background, so I built my own game recorder. It's called Lemix: MIT-licensed, written in Rust + Tauri v2, works on Windows 10/11 and Linux (Wayland/X11).

What it does:

- F9 saves the last 15 s to 5 min from a replay buffer in RAM, so you don't have to hit record ahead of time. F10 records a full session, F8 adds a bookmark.
- Game, voice chat, music and microphone are recorded as separate audio tracks. In the editor you can mute or change the volume of any track afterwards.
- The editor has a multi-track timeline, multi-segment trimming, 0.25x–4x speed, Discord size presets (10 / 50 MB), replace the original or save as new.
- Mic chain: RNNoise denoise, noise gate, soft limiter, push-to-talk.
- When you close the window the UI/WebView is gone, and the recorder keeps running from the tray. On my machine it sits at around 70 MB while recording.
- No account, no ads, no telemetry, no injecting DLLs into games.

It's at 1.0.0 and still has rough edges — Linux/Wayland and per-app audio in some games are the most likely places to break. If you try it and something doesn't work, please tell me; issues and PRs are welcome.

GitHub: https://github.com/its-lemon/Lemix
Downloads: https://github.com/its-lemon/Lemix/releases/latest

Music in the video: "Brain Dance" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 — http://creativecommons.org/licenses/by/4.0/
```

## Short version (r/SideProject / subreddits that prefer a brief post)

```md
I built a lightweight open-source alternative to Medal/ShadowPlay after getting annoyed at how much RAM it eats.

Lemix is a replay recorder + editor in Rust/Tauri, MIT licensed, Windows + Linux. F9 saves the last 15 s – 5 min from a RAM buffer, F10 records a full session. Audio is recorded as separate tracks (game, voice chat, music, mic) and can be mixed afterwards. Close the window and the recorder stays in the tray at ~70 MB on my machine.

It's 1.0.0 and still has bugs, especially around Linux/Wayland and per-app audio. Testing and feedback would be really helpful.

https://github.com/its-lemon/Lemix
```

## Where to post

Read each subreddit's self-promotion rules first — some require flair, mod approval, or a minimum account age/karma.

- **r/opensource** — FOSS showcase, usually friendly to MIT projects.
- **r/coolgithubprojects** — GitHub project discovery.
- **r/linux_gaming** — lead with Wayland/X11 + AppImage/.deb (check promo rules).
- **r/software** — general software; disclose that you're the developer.
- **r/SideProject** — good for showing the app + what you learned building it.
- **r/Windows11** / **r/Windows10** — only if promo rules allow; focus on the lightweight angle.
- **r/pcgaming** — very strict on self-promotion; only with mod permission.
- Avoid competitor subreddits (e.g. r/MedalTV).

## Assets

- Video: embedded in README via GitHub user-attachment (`https://github.com/user-attachments/assets/d9bb46e1-398c-4a83-9700-b39f61d0b4b7`), high-quality file at `promo/out/lemix-promo.mp4`
- Screenshots: `docs/screenshots/*.png`
