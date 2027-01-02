# Contributing to Lemix

## Setup

Requirements: Rust 1.82+, Node.js 20+, and the platform toolchain (MSVC on Windows, WebKitGTK 4.1 + GStreamer dev packages on Linux).

```bash
npm ci
bash scripts/fetch-ffmpeg.sh   # Linux x86_64 sidecars
pwsh scripts/fetch-ffmpeg.ps1  # Windows x64 sidecars
npx tauri build
```

See [README.md](README.md) for build details and the project layout.

## Checks

```bash
npx tsc --noEmit && npm run build
cargo clippy --workspace --all-targets
cargo test --workspace
```

For website changes:

```bash
cd website
npm ci
npx tsc --noEmit
npm run build
```

## Conventions

- User-facing strings live in both `src/i18n/en.ts` and `src/i18n/ru.ts`; keep them in sync.
- The website simulator (`website/src/simulator/`) mirrors `src/`. When you change an app component that exists in the simulator, update its copy too.
- Keep GPU-friendly animations (`transform`/`opacity` only) and respect `prefers-reduced-motion`.
- Do not use fake settings/stubs; every visible control must do something.
- Local-only files such as `AGENTS.md`, `$out/` and temporary artifacts must not be committed.

## Version bumps

```bash
npm run bump -- 0.5.1
```

Updates `Cargo.toml`, `Cargo.lock` (workspace crates), `package.json` and `src-tauri/tauri.conf.json`.

## Security

Please report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
