// Copies UI screenshots and the app icon from the main repo into promo/public.
// Run automatically before studio / render / still via package.json scripts.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const publicDir = resolve(root, "promo", "public");
mkdirSync(publicDir, { recursive: true });

const files = [
  ["docs/screenshots/library-en.png", "library-en.png"],
  ["docs/screenshots/editor-en.png", "editor-en.png"],
  ["docs/screenshots/settings-recording-en.png", "settings-recording-en.png"],
  ["docs/screenshots/settings-audio-en.png", "settings-audio-en.png"],
  ["docs/screenshots/settings-appearance-en.png", "settings-appearance-en.png"],
  ["docs/screenshots/settings-keys-disk-en.png", "settings-keys-disk-en.png"],
  ["docs/screenshots/settings-system-en.png", "settings-system-en.png"],
  ["src-tauri/icons/128x128.png", "lemix-icon.png"],
];

for (const [from, to] of files) {
  copyFileSync(resolve(root, from), resolve(publicDir, to));
}

console.log(`Prepared ${files.length} image assets in ${publicDir}`);
