#!/usr/bin/env bash
set -euo pipefail

REPO="its-lemon/iKoch"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"
ICON_URL="https://raw.githubusercontent.com/${REPO}/main/src-tauri/icons/128x128.png"

FORCE_APPIMAGE=0
for arg in "$@"; do
  case "$arg" in
    --appimage)
      FORCE_APPIMAGE=1
      ;;
    -h|--help)
      cat <<'EOF'
iKoch Linux quick installer

Usage:
  curl -fsSL https://raw.githubusercontent.com/its-lemon/iKoch/main/install.sh | bash
  bash install.sh [--appimage]

Options:
  --appimage   Install the universal .AppImage to ~/.local/bin/ikoch even on Debian/Ubuntu
EOF
      exit 0
      ;;
  esac
done

OS="$(uname -s)"
ARCH="$(uname -m)"
if [ "$OS" != "Linux" ]; then
  echo "Error: install.sh is for Linux only (detected: $OS)." >&2
  exit 1
fi
if [ "$ARCH" != "x86_64" ] && [ "$ARCH" != "amd64" ]; then
  echo "Error: unsupported architecture '$ARCH' (only x86_64/amd64 is supported)." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "Error: 'curl' is required to download iKoch." >&2
  exit 1
fi

echo "==> Fetching latest iKoch release from GitHub..."
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: iKoch-Installer" "$API_URL")"

extract_asset_url() {
  local pattern="$1"
  printf '%s\n' "$RELEASE_JSON" \
    | grep -oE '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]+"' \
    | cut -d'"' -f4 \
    | grep -iE "$pattern" \
    | head -n1 || true
}

DEB_URL="$(extract_asset_url '\.deb$')"
APPIMAGE_URL="$(extract_asset_url '\.AppImage$')"

if [ "$FORCE_APPIMAGE" -eq 0 ] && [ -f /etc/debian_version ] && command -v apt >/dev/null 2>&1 && [ -n "$DEB_URL" ]; then
  TMP_DEB="$(mktemp --suffix=.deb)"
  trap 'rm -f "$TMP_DEB"' EXIT
  echo "==> Downloading Debian package: $DEB_URL"
  curl -fL --progress-bar "$DEB_URL" -o "$TMP_DEB"
  echo "==> Installing via sudo apt install..."
  sudo apt install -y "$TMP_DEB"
  echo "==> iKoch installed! Launch 'ikoch' from your terminal or application menu."
  exit 0
fi

if [ -z "$APPIMAGE_URL" ]; then
  echo "Error: could not find a .AppImage asset in the latest GitHub release." >&2
  echo "Check https://github.com/${REPO}/releases/latest" >&2
  exit 1
fi

BIN_DIR="${HOME}/.local/bin"
APP_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/128x128/apps"
INSTALL_BIN="${BIN_DIR}/ikoch"
DESKTOP_FILE="${APP_DIR}/ikoch.desktop"
ICON_FILE="${ICON_DIR}/ikoch.png"

mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"

TMP_APP="$(mktemp "${BIN_DIR}/.ikoch.XXXXXX")"
trap 'rm -f "$TMP_APP"' EXIT

echo "==> Downloading AppImage: $APPIMAGE_URL"
curl -fL --progress-bar "$APPIMAGE_URL" -o "$TMP_APP"
chmod +x "$TMP_APP"
mv -f "$TMP_APP" "$INSTALL_BIN"

curl -fsSL "$ICON_URL" -o "$ICON_FILE" >/dev/null 2>&1 || true

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=iKoch
Comment=Lightweight open-source game replay recorder & clip editor
Exec=${INSTALL_BIN}
Icon=${ICON_FILE}
Categories=AudioVideo;Video;Recorder;
Terminal=false
StartupWMClass=ikoch
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
fi

echo "==> Installed iKoch AppImage to: ${INSTALL_BIN}"
echo "==> Created desktop entry: ${DESKTOP_FILE}"
case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    echo "Note: add ${BIN_DIR} to your PATH to run 'ikoch' directly from any shell."
    ;;
esac
echo "Tip: install 'gpu-screen-recorder' and 'ffmpeg' for best Wayland/X11 capture & editing."
