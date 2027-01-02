# Security Policy

## Supported versions

Security fixes are shipped in the latest published release of Lemix.

## Reporting a vulnerability

Please do **not** open a public issue for security problems. Report them privately via GitHub Security Advisories:

<https://github.com/its-lemon/Lemix/security/advisories/new>

Include the affected version, platform and steps to reproduce. Reports are reviewed on a best-effort basis.

## Update and download integrity

- Release assets are published together with `SHA256SUMS`.
- The in-app updater downloads `SHA256SUMS` from the same GitHub release and verifies the SHA-256 of the installer/AppImage before installing it.
- `install.sh` verifies the SHA-256 of the downloaded `.deb`/AppImage against the release `SHA256SUMS` before installing.
- Windows executables are currently not commercially code-signed, so SmartScreen may still warn on first launch; verify the checksum if you download manually.
- The Linux media server only listens on `127.0.0.1` with a per-launch random token and only serves files inside explicitly allowed directories.
