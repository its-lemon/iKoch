<div align="center">

# Lemix

**Lightweight open-source Medal.tv / ShadowPlay alternative for Windows and Linux**

[![Latest release](https://img.shields.io/github/v/release/its-lemon/Lemix?style=flat-square&color=4f6ef7)](https://github.com/its-lemon/Lemix/releases/latest)
[![Platforms](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20Linux%20(Wayland%20%2F%20X11)-0078D6?style=flat-square)](#platform-support)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

[Download](https://github.com/its-lemon/Lemix/releases/latest) • [Promo video](docs/video/lemix-promo.mp4) • [Русский](README.ru.md) • [Issues](https://github.com/its-lemon/Lemix/issues)

</div>

---

<p align="center">
  <a href="docs/video/lemix-promo.mp4">
    <img src="docs/video/lemix-promo-poster.png" alt="Watch the Lemix promo video (46 s)" width="920" />
  </a>
  <br />
  <sub>▶ <a href="docs/video/lemix-promo.mp4">Watch the 46-second promo video</a> (MP4, 18 MB)</sub>
</p>

## Why Lemix

Replay clippers usually mean an Electron app, an account, telemetry and a few hundred megabytes of RAM running all the time. Lemix is a native Rust + Tauri v2 app instead:

- **No ads, no account, no telemetry, no anti-cheat-risky DLL injection.**
- **Low RAM:** the replay buffer lives in GPU/CPU memory; closing the window destroys the UI completely (0 MB) and the recorder keeps running in the background.
- **Hardware encoding:** H.264 / HEVC / AV1 through NVENC, AMF or QuickSync; Media Foundation on Windows, GStreamer on Linux.
- **One app for both platforms:** Windows and Linux builds share the same recorder core, settings and editor.

<p align="center">
  <img src="docs/screenshots/library-en.png" alt="Lemix clips and sessions library" width="920" />
  <br />
  <sub>Clips &amp; Sessions library: filters, game tags, duration and size on every card, one-click editor.</sub>
</p>

## Features

| | |
|---|---|
| **Instant replay** | `F9` saves the last 15 s – 5 min from a GOP-aligned RAM buffer, optionally resetting the buffer after each clip. |
| **Session recording** | `F10` records crash-safe fragmented MP4, then remuxes it to a `faststart` MP4 that plays and seeks everywhere. |
| **Bookmarks** | `F8` drops a marker on the timeline; markers show up in the library card and in the editor. |
| **Game detection** | Whitelist / blacklist based auto-detection, auto-pause when the game loses focus, manual target selection (game / window / monitor). |
| **Per-app audio** | Game, voice chat, music/browser and microphone recorded into separate MP4 tracks (WASAPI process loopback on Windows, PipeWire/PulseAudio on Linux), with per-track volume and mute. |
| **Microphone chain** | RNNoise denoise (`nnnoiseless`), noise gate, soft limiter, push-to-talk / push-to-mute. |
| **Editor** | Multi-track mixer with waveforms, multi-segment cut, replace-the-original or save-as-new, `0.25x–4x` speed, Discord compression presets (10 / 50 / custom MB), copy file to clipboard. |
| **Housekeeping** | 8 themes plus a custom accent builder, RU/EN UI, autostart, disk quota and age limits, editor cache cleanup, updates from GitHub Releases. |

## Screenshots

<p align="center">
  <img src="docs/screenshots/editor-en.png" alt="Lemix editor with timeline and audio mixer" width="920" />
  <br />
  <sub><b>Editor</b>: multi-track timeline, audio mixer with waveforms, trimming and quick exports.</sub>
</p>

<table align="center">
  <tr>
    <th colspan="2" align="center">Settings</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/settings-recording-en.png" alt="Recording settings" width="440" /></td>
    <td><img src="docs/screenshots/settings-audio-en.png" alt="Audio and microphone settings" width="440" /></td>
  </tr>
  <tr>
    <td><b>Recording</b> — replay buffer, session recording, quality, codec and FPS.</td>
    <td><b>Audio &amp; Mic</b> — per-app audio tracks, microphone chain and volume controls.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/settings-appearance-en.png" alt="Appearance settings" width="440" /></td>
    <td><img src="docs/screenshots/settings-keys-disk-en.png" alt="Hotkeys and disk settings" width="440" /></td>
  </tr>
  <tr>
    <td><b>Appearance</b> — themes and accent color.</td>
    <td><b>Keys &amp; Disk</b> — hotkeys, clip folder, storage limits and trash.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/settings-system-en.png" alt="System and updates settings" width="440" />
  <br />
  <sub><b>System &amp; Updates</b> — autostart, tray behavior, diagnostics and updates.</sub>
</p>

## Platform support

| | Windows 10 / 11 | Linux (Wayland & X11) |
|---|---|---|
| Capture | WGC + DXGI Desktop Duplication (zero-copy D3D11) | `gpu-screen-recorder` (KMS / portal), GStreamer fallback |
| Encoding | Media Foundation: H.264 / HEVC / AV1 | GStreamer: NVENC / VAAPI / x264 |
| Audio | WASAPI, per-process loopback, multi-track AAC | PipeWire / PulseAudio, multi-track AAC |
| Hotkeys | Win32 `RegisterHotKey` | `evdev` + `xdg-desktop-portal` GlobalShortcuts |
| Package | `.exe` (NSIS), `.msi` | `.AppImage` (+ `.zsync`), `.deb` |

Per-app audio separation on Windows requires Windows 11 or Windows 10 build 20348+; older builds fall back to system loopback automatically. On pure Wayland, native window enumeration is not possible — window capture goes through the desktop portal picker.

## Install

### Windows

Download `Lemix_<version>_x64-setup.exe` or `Lemix_<version>_x64_en-US.msi` from [Releases](https://github.com/its-lemon/Lemix/releases/latest).

> SmartScreen may warn on first launch: the project is free and open source, so the installer is not commercially code-signed. Choose **More info → Run anyway**; the full source is in this repository.

### Linux

```bash
# Debian / Ubuntu: installs the .deb
curl -fsSL https://raw.githubusercontent.com/its-lemon/Lemix/main/install.sh | bash

# Arch / CachyOS / Fedora / anything else: puts the AppImage into ~/.local/bin/lemix
curl -fsSL https://raw.githubusercontent.com/its-lemon/Lemix/main/install.sh | bash
```

Manual install:

```bash
sudo apt install ./Lemix_<version>_amd64.deb      # Debian / Ubuntu
chmod +x Lemix_<version>_amd64.AppImage && ./Lemix_<version>_amd64.AppImage
```

Recommended packages:

- `gpu-screen-recorder` — primary capture backend (best performance on Wayland/X11)
- `libayatana-appindicator3` — tray icon
- `gstreamer1.0-libav` — H.264/HEVC playback in the editor on distributions that split codecs out
- membership in the `input` group — `/dev/input/event*` global hotkeys when the portal does not deliver them

## Hotkeys

| Shortcut | Action |
|---|---|
| `F9` | Save instant replay clip |
| `F10` | Start / stop session recording |
| `F8` | Add a bookmark |
| `Ctrl+Shift+M` | Mute / unmute microphone |
| `Ctrl+Shift+P` | Privacy mode (pause capture, clear buffer) |

The same actions are available from the command line, which is handy for keybindings in your window manager:

```bash
lemix --save-clip | --toggle-session | --add-bookmark | --toggle-mic-mute | --toggle-privacy
```

## Where clips are stored

Default root is `Videos/Lemix` (changeable in Settings):

```
Videos/Lemix/
├── Clips/<Game or Screen>/      instant replays (F9)
├── Edited/                      trimmed, sped-up, compressed exports
└── Sessions/<Game or Screen>/   full recordings (F10)
```

Metadata sidecars (`.json`), thumbnails and editor audio stems live in the app cache folder (`%LOCALAPPDATA%\Lemix\cache` on Windows, `~/.cache/Lemix` on Linux); settings live in `%APPDATA%\Lemix` / `~/.config/Lemix`.

## Troubleshooting

- **Black video in a VM** — virtual GPUs (VMware SVGA3D, VirtualBox) often produce black frames and have no VAAPI. CPU fallback keeps recording working; black output in a VM is not an app bug.
- **Editor says the codec is unsupported (Linux)** — install `gstreamer1.0-libav` (Debian/Ubuntu) or `gst-libav` (Arch) and restart Lemix.
- **Window capture is greyed out on Wayland** — native Wayland windows cannot be enumerated; use the portal picker (`gpu-screen-recorder -w portal`).
- **Hotkeys do nothing on Wayland** — make sure your user is in the `input` group and re-login; Lemix falls back to `evdev` when the portal accepts bindings but never delivers events.
- **Updates fail from the AppImage** — use the matching `.AppImage.zsync` asset of the release; the updater replaces the file in place.

## Build from source

Requirements: Rust 1.82+, Node.js 20+, and the platform toolchain (MSVC on Windows, WebKitGTK 4.1 + GStreamer dev packages on Linux).

```bash
npm ci
npx tauri build
```

`tauri-build` expects FFmpeg sidecars in `src-tauri/binaries/` (`ffmpeg-<target-triple>` and `ffprobe-<target-triple>`, `.exe` on Windows) — they are not committed because of GitHub's 100 MiB file limit. Fetch real static FFmpeg builds with the helper scripts (empty placeholders are enough for `cargo check`):

```bash
bash scripts/fetch-ffmpeg.sh   # Linux x86_64
pwsh scripts/fetch-ffmpeg.ps1  # Windows x64
```

Releases are built by `.github/workflows/release.yml` on `v*` tags; the release assets include `SHA256SUMS`, which the in-app updater and `install.sh` verify before installing.

Checks used by CI:

```bash
npx tsc --noEmit && npm run build
cargo clippy --workspace --all-targets
cargo test --workspace
```

## Project layout

| Path | Contents |
|---|---|
| `crates/core-types` | Shared settings, events, clip metadata, packets, errors |
| `crates/core-capture` | WGC / DXGI capture (Windows), monitor and target resolution (Linux) |
| `crates/core-encode` | Media Foundation (Windows), GStreamer (Linux) encoders |
| `crates/core-audio` | WASAPI + process loopback (Windows), PipeWire/Pulse (Linux), AAC, denoise |
| `crates/core-mux` | MP4 writer, ring buffer, per-track routing |
| `crates/recorder-daemon` | Capture state machine, replay buffer, sessions, game detection, hotkeys, storage |
| `src-tauri` | Tauri shell: commands, tray, settings, editor exports, media server, updater |
| `src` | React 19 + TypeScript + Tailwind UI (library, editor, settings) |

## License

MIT — see [LICENSE](LICENSE).
