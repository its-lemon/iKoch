#!/usr/bin/env bash
set -euo pipefail

REPO="its-lemon/Lemix"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"

FORCE_APPIMAGE=0
for arg in "$@"; do
  case "$arg" in
    --appimage)
      FORCE_APPIMAGE=1
      ;;
    -h|--help)
      cat <<'EOF'
Lemix Linux quick installer

Usage:
  curl -fsSL https://raw.githubusercontent.com/its-lemon/Lemix/main/install.sh | bash
  bash install.sh [--appimage]

Options:
  --appimage   Install the universal .AppImage to ~/.local/bin/lemix even on Debian/Ubuntu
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
  echo "Error: 'curl' is required to download Lemix." >&2
  exit 1
fi
if ! command -v sha256sum >/dev/null 2>&1; then
  echo "Error: 'sha256sum' is required to verify the download." >&2
  exit 1
fi

echo "==> Fetching latest Lemix release from GitHub..."
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" -H "User-Agent: Lemix-Installer" "$API_URL")"
TAG="$(printf '%s\n' "$RELEASE_JSON" \
  | grep -oE '"tag_name"[[:space:]]*:[[:space:]]*"[^"]+"' \
  | head -n1 | cut -d'"' -f4)"
if [ -z "$TAG" ]; then
  echo "Error: could not determine the latest release tag." >&2
  exit 1
fi
ICON_URL="https://raw.githubusercontent.com/${REPO}/${TAG}/src-tauri/icons/128x128.png"
SUMS_URL="https://github.com/${REPO}/releases/download/${TAG}/SHA256SUMS"

TMP_DEB=""
TMP_APP=""
TMP_SUMS=""
cleanup() {
  if [ -n "${TMP_DEB:-}" ]; then rm -f "$TMP_DEB"; fi
  if [ -n "${TMP_APP:-}" ]; then rm -f "$TMP_APP"; fi
  if [ -n "${TMP_SUMS:-}" ]; then rm -f "$TMP_SUMS"; fi
}
trap cleanup EXIT

verify_sha256() {
  local file="$1" url="$2"
  local name="${url##*/}"
  if [ -z "$TMP_SUMS" ]; then
    TMP_SUMS="$(mktemp)"
    if ! curl -fsSL "$SUMS_URL" -o "$TMP_SUMS"; then
      echo "Error: release ${TAG} has no SHA256SUMS; refusing to install an unverified download." >&2
      exit 1
    fi
  fi
  local expected
  expected="$(awk -v f="$name" '{ n=$2; sub(/^\*/, "", n); sub(/^\.\//, "", n); if (n == f) { print $1; exit } }' "$TMP_SUMS")"
  if [ -z "$expected" ]; then
    echo "Error: SHA256SUMS has no entry for ${name}; refusing to install an unverified download." >&2
    exit 1
  fi
  local actual
  actual="$(sha256sum "$file" | awk '{print $1}')"
  if [ "${actual,,}" != "${expected,,}" ]; then
    echo "Error: SHA-256 mismatch for ${name} (expected ${expected}, got ${actual}); refusing to install." >&2
    exit 1
  fi
  echo "==> SHA-256 verified: ${name}"
}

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
  echo "==> Downloading Debian package: $DEB_URL"
  curl -fL --progress-bar "$DEB_URL" -o "$TMP_DEB"
  verify_sha256 "$TMP_DEB" "$DEB_URL"
  echo "==> Installing via sudo apt install..."
  sudo apt install -y "$TMP_DEB"
  echo "==> Lemix installed! Launch 'lemix' from your terminal or application menu."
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
INSTALL_BIN="${BIN_DIR}/lemix"
DESKTOP_FILE="${APP_DIR}/lemix.desktop"
ICON_FILE="${ICON_DIR}/lemix.png"

mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"

TMP_APP="$(mktemp "${BIN_DIR}/.lemix.XXXXXX")"

echo "==> Downloading AppImage: $APPIMAGE_URL"
curl -fL --progress-bar "$APPIMAGE_URL" -o "$TMP_APP"
verify_sha256 "$TMP_APP" "$APPIMAGE_URL"
chmod +x "$TMP_APP"
mv -f "$TMP_APP" "$INSTALL_BIN"

curl -fsSL "$ICON_URL" -o "$ICON_FILE" >/dev/null 2>&1 || true

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Lemix
Comment=Lightweight open-source game replay recorder & clip editor
Exec=${INSTALL_BIN}
Icon=${ICON_FILE}
Categories=AudioVideo;Video;Recorder;
Terminal=false
StartupWMClass=lemix
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
fi

echo "==> Installed Lemix AppImage to: ${INSTALL_BIN}"
echo "==> Created desktop entry: ${DESKTOP_FILE}"
case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    echo "Note: add ${BIN_DIR} to your PATH to run 'lemix' directly from any shell."
    ;;
esac
echo "Tip: install 'gpu-screen-recorder' and 'ffmpeg' for best Wayland/X11 capture & editing."
