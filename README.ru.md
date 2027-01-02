<div align="center">

# Lemix

**Лёгкий open-source аналог Medal.tv / ShadowPlay для Windows и Linux**

[![Последний релиз](https://img.shields.io/github/v/release/its-lemon/Lemix?style=flat-square&color=4f6ef7)](https://github.com/its-lemon/Lemix/releases/latest)
[![Платформы](https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20Linux%20(Wayland%20%2F%20X11)-0078D6?style=flat-square)](#поддержка-платформ)
[![Лицензия](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

[Скачать](https://github.com/its-lemon/Lemix/releases/latest) • [Промо-видео](docs/video/lemix-promo.mp4) • [English](README.md) • [Issues](https://github.com/its-lemon/Lemix/issues)

</div>

---

<p align="center">
  <a href="docs/video/lemix-promo.mp4">
    <img src="docs/video/lemix-promo-poster.png" alt="Смотреть промо-видео Lemix (46 с)" width="920" />
  </a>
  <br />
  <sub>▶ <a href="docs/video/lemix-promo.mp4">Смотреть 46-секундное промо-видео</a> (MP4, 18 МБ)</sub>
</p>

## Почему Lemix

Обычный клиппер — это Electron-приложение, аккаунт, телеметрия и пара сотен мегабайт ОЗУ, которые висят постоянно. Lemix — нативное приложение на Rust + Tauri v2:

- **Без рекламы, аккаунтов, телеметрии и рискованных для античитов DLL-инъекций.**
- **Мало ОЗУ:** буфер повтора живёт в памяти, а закрытие окна полностью выгружает интерфейс (0 МБ) — рекордер продолжает работать в фоне.
- **Аппаратное кодирование:** H.264 / HEVC / AV1 через NVENC, AMF или QuickSync; Media Foundation на Windows, GStreamer на Linux.
- **Одно приложение на обе платформы:** общее ядро записи, настройки и редактор.

<p align="center">
  <img src="docs/screenshots/library-en.png" alt="Библиотека клипов и сессий Lemix" width="920" />
  <br />
  <sub>Библиотека клипов и сессий: фильтры, теги игр, длительность и размер на каждой карточке, редактор в один клик.</sub>
</p>

## Возможности

| | |
|---|---|
| **Мгновенный повтор** | `F9` сохраняет последние 15 с – 5 мин из GOP-буфера в ОЗУ, при желании буфер сбрасывается после клипа. |
| **Запись сессии** | `F10` пишет отказоустойчивый фрагментированный MP4 и ремуксит его в `faststart` MP4, который нормально играется и перематывается везде. |
| **Закладки** | `F8` ставит метку на таймлайне; метки видны на карточке клипа и в редакторе. |
| **Авто-детект игр** | Определение игры по whitelist/blacklist, авто-пауза при потере фокуса, ручной выбор цели (игра / окно / монитор). |
| **Звук по приложениям** | Игра, голосовой чат, музыка/браузер и микрофон пишутся в отдельные дорожки MP4 (WASAPI process loopback на Windows, PipeWire/PulseAudio на Linux) с громкостью и мьютом по каждой дорожке. |
| **Цепочка микрофона** | Шумодав RNNoise (`nnnoiseless`), noise gate, soft limiter, push-to-talk / push-to-mute. |
| **Редактор** | Многодорожечный микшер с волнами, нарезка на несколько сегментов, «заменить оригинал» или «сохранить как новый», скорость `0.25x–4x`, сжатие под Discord (10 / 50 / свой МБ), копирование файла в буфер. |
| **Хозяйство** | 8 тем плюс свой акцентный цвет, интерфейс RU/EN, автозапуск, квота диска и срок хранения, очистка кэша редактора, обновления из GitHub Releases. |

## Скриншоты

<p align="center">
  <img src="docs/screenshots/editor-en.png" alt="Редактор Lemix с таймлайном и аудиомикшером" width="920" />
  <br />
  <sub><b>Редактор</b>: многодорожечный таймлайн, аудиомикшер с волнами, нарезка и быстрый экспорт.</sub>
</p>

<table align="center">
  <tr>
    <th colspan="2" align="center">Настройки</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/settings-recording-en.png" alt="Настройки записи" width="440" /></td>
    <td><img src="docs/screenshots/settings-audio-en.png" alt="Настройки звука и микрофона" width="440" /></td>
  </tr>
  <tr>
    <td><b>Запись</b> — буфер повтора, запись сессии, качество, кодек и FPS.</td>
    <td><b>Звук и микрофон</b> — дорожки по приложениям, цепочка микрофона и громкость.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/settings-appearance-en.png" alt="Настройки оформления" width="440" /></td>
    <td><img src="docs/screenshots/settings-keys-disk-en.png" alt="Настройки горячих клавиш и диска" width="440" /></td>
  </tr>
  <tr>
    <td><b>Оформление</b> — темы и акцентный цвет.</td>
    <td><b>Клавиши и диск</b> — горячие клавиши, папка клипов, лимиты хранения и корзина.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/settings-system-en.png" alt="Настройки системы и обновлений" width="440" />
  <br />
  <sub><b>Система и обновления</b> — автозапуск, поведение в трее, диагностика и обновления.</sub>
</p>

## Поддержка платформ

| | Windows 10 / 11 | Linux (Wayland и X11) |
|---|---|---|
| Захват | WGC + DXGI Desktop Duplication (zero-copy D3D11) | `gpu-screen-recorder` (KMS / portal), фолбэк на GStreamer |
| Кодирование | Media Foundation: H.264 / HEVC / AV1 | GStreamer: NVENC / VAAPI / x264 |
| Звук | WASAPI, loopback по процессам, многодорожечный AAC | PipeWire / PulseAudio, многодорожечный AAC |
| Хоткеи | Win32 `RegisterHotKey` | `evdev` + `xdg-desktop-portal` GlobalShortcuts |
| Пакеты | `.exe` (NSIS), `.msi` | `.AppImage` (+ `.zsync`), `.deb` |

Разделение звука по приложениям на Windows требует Windows 11 или Windows 10 сборки 20348+; на более старых сборках автоматически используется системный loopback. На чистом Wayland нативные окна перечислить нельзя — захват окна идёт через портал рабочего стола.

## Установка

### Windows

Скачайте `Lemix_<версия>_x64-setup.exe` или `Lemix_<версия>_x64_en-US.msi` из [Releases](https://github.com/its-lemon/Lemix/releases/latest).

> SmartScreen может предупредить при первом запуске: проект бесплатный и открытый, поэтому установщик не подписан коммерческим сертификатом. Нажмите **Подробнее → Выполнить в любом случае** — весь исходный код открыт в этом репозитории.

### Linux

```bash
# Debian / Ubuntu: ставит .deb
curl -fsSL https://raw.githubusercontent.com/its-lemon/Lemix/main/install.sh | bash

# Arch / CachyOS / Fedora и остальные: кладёт AppImage в ~/.local/bin/lemix
curl -fsSL https://raw.githubusercontent.com/its-lemon/Lemix/main/install.sh | bash
```

Вручную:

```bash
sudo apt install ./Lemix_<версия>_amd64.deb      # Debian / Ubuntu
chmod +x Lemix_<версия>_amd64.AppImage && ./Lemix_<версия>_amd64.AppImage
```

Рекомендуемые пакеты:

- `gpu-screen-recorder` — основной бэкенд захвата (лучшая производительность на Wayland/X11)
- `libayatana-appindicator3` — иконка в трее
- `gstreamer1.0-libav` — воспроизведение H.264/HEVC в редакторе на дистрибутивах, где кодеки вынесены отдельно
- членство в группе `input` — глобальные хоткеи через `/dev/input/event*`, если портал их не отдаёт

## Горячие клавиши

| Клавиша | Действие |
|---|---|
| `F9` | Сохранить мгновенный повтор |
| `F10` | Начать / остановить запись сессии |
| `F8` | Поставить закладку |
| `Ctrl+Shift+M` | Включить / выключить микрофон |
| `Ctrl+Shift+P` | Режим приватности (пауза записи, очистка буфера) |

Те же действия доступны из командной строки — удобно для биндов в оконном менеджере:

```bash
lemix --save-clip | --toggle-session | --add-bookmark | --toggle-mic-mute | --toggle-privacy
```

## Где лежат клипы

По умолчанию `Видео/Lemix` (меняется в настройках):

```
Видео/Lemix/
├── Clips/<Игра или Screen>/      мгновенные повторы (F9)
├── Edited/                       обрезка, ускорение, сжатие
└── Sessions/<Игра или Screen>/   полные записи (F10)
```

Сайдкары метаданных (`.json`), превью и стемы звука для редактора лежат в кэше приложения (`%LOCALAPPDATA%\Lemix\cache` на Windows, `~/.cache/Lemix` на Linux), настройки — в `%APPDATA%\Lemix` / `~/.config/Lemix`.

## Если что-то не работает

- **Чёрное видео в виртуалке** — виртуальные GPU (VMware SVGA3D, VirtualBox) часто дают чёрные кадры и не имеют VAAPI. Запись продолжает работать через CPU-фолбэк; чёрная картинка в ВМ — не баг приложения.
- **Редактор пишет, что кодек не поддерживается (Linux)** — установите `gstreamer1.0-libav` (Debian/Ubuntu) или `gst-libav` (Arch) и перезапустите Lemix.
- **Захват окна недоступен на Wayland** — нативные окна Wayland не перечисляются; используйте выбор через портал (`gpu-screen-recorder -w portal`).
- **Хоткеи не работают на Wayland** — добавьте пользователя в группу `input` и перелогиньтесь; Lemix сам переходит на `evdev`, если портал принимает привязки, но не присылает события.
- **Не обновляется AppImage** — используйте соответствующий `.AppImage.zsync` из релиза; апдейтер заменяет файл на месте.

## Сборка из исходников

Нужны Rust 1.82+, Node.js 20+ и тулчейн платформы (MSVC на Windows, WebKitGTK 4.1 + dev-пакеты GStreamer на Linux).

```bash
npm ci
npx tauri build
```

`tauri-build` ожидает сайдкары FFmpeg в `src-tauri/binaries/` (`ffmpeg-<target-triple>` и `ffprobe-<target-triple>`, с `.exe` на Windows) — они не коммитятся из-за лимита GitHub в 100 МиБ. Скачать настоящие статические сборки FFmpeg помогут скрипты (пустых заглушек достаточно для `cargo check`):

```bash
bash scripts/fetch-ffmpeg.sh   # Linux x86_64
pwsh scripts/fetch-ffmpeg.ps1  # Windows x64
```

Релизы собирает `.github/workflows/release.yml` по тегам `v*`; к ассетам релиза прикладывается `SHA256SUMS`, который встроенный апдейтер и `install.sh` проверяют перед установкой.

Проверки, которые гоняет CI:

```bash
npx tsc --noEmit && npm run build
cargo clippy --workspace --all-targets
cargo test --workspace
```

## Структура проекта

| Путь | Что внутри |
|---|---|
| `crates/core-types` | Общие настройки, события, метаданные клипов, пакеты, ошибки |
| `crates/core-capture` | Захват WGC / DXGI (Windows), перечисление мониторов и целей (Linux) |
| `crates/core-encode` | Кодировщики Media Foundation (Windows) и GStreamer (Linux) |
| `crates/core-audio` | WASAPI + process loopback (Windows), PipeWire/Pulse (Linux), AAC, шумодав |
| `crates/core-mux` | MP4-писатель, кольцевой буфер, маршрутизация дорожек |
| `crates/recorder-daemon` | Состояние захвата, буфер повтора, сессии, детект игр, хоткеи, хранилище |
| `src-tauri` | Оболочка Tauri: команды, трей, настройки, экспорт из редактора, медиасервер, апдейтер |
| `src` | Интерфейс React 19 + TypeScript + Tailwind (библиотека, редактор, настройки) |

## Лицензия

MIT — см. [LICENSE](LICENSE).
