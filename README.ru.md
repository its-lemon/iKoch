<div align="center">

# iKoch

**Быстрый и лёгкий open-source аналог Medal.tv и NVIDIA ShadowPlay для Windows и Linux**

[![Release](https://img.shields.io/badge/version-v0.2.9-4f6ef7?style=flat-square)](https://github.com/its-lemon/iKoch/releases/latest)
[![Windows](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6?style=flat-square)](https://github.com/its-lemon/iKoch/releases/latest)
[![Linux](https://img.shields.io/badge/Linux-Wayland%20%2F%20X11%20%E2%80%A2%20Experimental-E95420?style=flat-square)](https://github.com/its-lemon/iKoch/tree/linux)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](Cargo.toml)

[English](README.md) • [Русский](README.ru.md) • [Скачать последний релиз](https://github.com/its-lemon/iKoch/releases/latest)

</div>

---

**iKoch** — это быстрый и лёгкий **open-source аналог Medal.tv и NVIDIA ShadowPlay** на **Rust + Tauri v2**:
- **Windows (ветка `main`):** захват через **Windows Graphics Capture (WGC)** с аппаратным кодированием GPU (**NVIDIA NVENC / AMD AMF / Intel QuickSync**) и многодорожечный звук **WASAPI**.
- **Linux (ветка `linux` — Experimental / CI-Verified):** захват через `gpu-screen-recorder` (или `ashpd` + GStreamer), `evdev`/portal хоткеи и трей `libayatana-appindicator3`.

<p align="center">
  <img src="docs/screenshots/preview-ru.png" alt="iKoch Русский интерфейс" width="900" />
</p>

### ✨ Возможности (`v0.2.9`)
- **Zero-Copy GPU захват:** `Windows.Graphics.Capture` / `DXGI Desktop Duplication` на Windows и `gpu-screen-recorder` / `ashpd` + PipeWire + GStreamer на Linux с аппаратным кодированием **H.264 / HEVC / AV1**.
- **Мгновенные откаты (`F9`) и запись сессий (`F10`):** кольцевой `Replay Buffer` в ОЗУ (15с–5м, с опцией **сброса буфера после клипа**), отказоустойчивая запись сессий в `fMP4` с ремуксом в `faststart` MP4 и закладки (`F8`).
- **Авто-детект игр:** умный Whitelist/Blacklist игр с авто-паузой при сворачивании (Alt+Tab) или ручной выбор цели (**Игра / Окно / Монитор**), включая нативные игры и Proton/Wine на Linux.
- **Разделение звука по приложениям:** `WASAPI Process Loopback` (Windows) и PipeWire/PulseAudio (Linux) с усилением **0–500%**, шумодавом `nnnoiseless` (**RNNoise**), **Noise Gate**, **Soft Limiter** и **Push-to-Talk / Push-to-Mute**.
- **Встроенный видеоредактор:** многодорожечный микшер (`0–500%` + Mute) и волны по каждой дорожке, закладки `F8`, нарезка сегментов одного клипа, **«Заменить текущий клип»** / **«Сохранить как новый»**, скорость `0.25x–4.0x`, сжатие под Discord (`10 / 50 / Custom МБ`), копирование файла в буфер (`Ctrl+V`), экспорт в `GIF` и `PNG`.
- **Полная кастомизация:** 8 тем + конструктор своей темы, `RU/EN` языки, подсказки `(?)`, авто-очистка кэша, квота диска, автозапуск и автообновление через GitHub Releases.

---

### 🐧 Поддержка Linux (ветка `linux` — Experimental / CI-Verified)

- **Захват экрана и окон:** приоритетный бэкенд `gpu-screen-recorder` (с fallback на `ashpd` + PipeWire + GStreamer).
- **Звук:** PipeWire / PulseAudio (`libpulse-binding`) с `nnnoiseless` (RNNoise) и Soft Limiter.
- **Системная интеграция:** Wayland `GlobalShortcuts` / X11 / `evdev`, системный трей `libayatana-appindicator3` и автозапуск `~/.config/autostart/ikoch.desktop`.

<details>
<summary><b>🛠 Технические детали и сборка из исходников</b></summary>

1. Установите **Rust (1.82+)** и **Node.js (20+)**.
2. Поместите бинарники `ffmpeg` и `ffprobe` в `src-tauri/binaries/`.
3. Выполните:
   ```powershell
   npm install
   npx tauri build
   ```

#### Linux (ветка `linux`)
1. Клонируйте ветку `linux`:
   ```bash
   git clone -b linux https://github.com/its-lemon/iKoch.git
   cd iKoch
   ```
2. Установите системные зависимости (**Rust 1.82+**, **Node.js 20+**, `webkit2gtk-4.1`, `gstreamer`, `pipewire`, `libpulse`):
   - **Ubuntu / Debian:**
     ```bash
     sudo apt update
     sudo apt install -y \
       libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libssl-dev \
       libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev \
       gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav \
       libpipewire-0.3-dev libpulse-dev libasound2-dev libxdo-dev ffmpeg
     ```
   - **Arch / CachyOS:**
     ```bash
     sudo pacman -S --needed \
       webkit2gtk-4.1 libayatana-appindicator librsvg openssl patchelf \
       gstreamer gst-plugins-base gst-plugins-good gst-plugins-bad gst-plugins-ugly gst-libav \
       pipewire libpulse alsa-lib xdotool ffmpeg
     ```
   - *(Опционально для максимальной производительности на Wayland)* установите `gpu-screen-recorder` и добавьте пользователя в группу `input` для `evdev`-хоткеев:
     ```bash
     sudo usermod -aG input "$USER"
     ```
3. Скопируйте или сделайте симлинки системных `ffmpeg` и `ffprobe` в `src-tauri/binaries/`:
   ```bash
   mkdir -p src-tauri/binaries
   ln -sf "$(which ffmpeg)" src-tauri/binaries/ffmpeg-x86_64-unknown-linux-gnu
   ln -sf "$(which ffprobe)" src-tauri/binaries/ffprobe-x86_64-unknown-linux-gnu
   ```
4. Установите фронтенд-зависимости и соберите `.deb` / `.AppImage`:
   ```bash
   npm install
   npx tauri build
   ```
