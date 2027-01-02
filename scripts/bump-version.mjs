import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const version = (process.argv[2] ?? "").trim().replace(/^v/, "");

if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error("Usage: npm run bump -- <version>  (e.g. npm run bump -- 0.5.1)");
  process.exit(1);
}

function replaceJsonVersion(relPath) {
  const file = resolve(root, relPath);
  const text = readFileSync(file, "utf8");
  const next = text.replace(/("version"\s*:\s*")[^"]+(")/, `$1${version}$2`);
  if (next === text) {
    throw new Error(`No version field updated in ${relPath}`);
  }
  writeFileSync(file, next);
}

replaceJsonVersion("package.json");
replaceJsonVersion("src-tauri/tauri.conf.json");

const cargoTomlPath = resolve(root, "Cargo.toml");
const cargoToml = readFileSync(cargoTomlPath, "utf8");
const cargoNext = cargoToml.replace(
  /(\[workspace\.package\][\s\S]*?\bversion\s*=\s*")[^"]+(")/,
  `$1${version}$2`
);
if (cargoNext === cargoToml) {
  throw new Error("Failed to update [workspace.package] version in Cargo.toml");
}
writeFileSync(cargoTomlPath, cargoNext);

// Keep workspace crate entries in Cargo.lock in sync without requiring a cargo/msvc environment.
const workspaceNames = new Set([
  "core-types",
  "core-capture",
  "core-encode",
  "core-audio",
  "core-mux",
  "recorder-daemon",
  "ikoch",
]);
const lockPath = resolve(root, "Cargo.lock");
const lock = readFileSync(lockPath, "utf8");
let updatedCrates = 0;
const blocks = lock.split(/(?=\[\[package\]\]\n)/);
const nextBlocks = blocks.map((block) => {
  const name = block.match(/^name = "([^"]+)"/m)?.[1];
  if (!name || !workspaceNames.has(name)) {
    return block;
  }
  const next = block.replace(/^version = "[^"]+"/m, `version = "${version}"`);
  if (next !== block) {
    updatedCrates += 1;
  }
  return next;
});
if (updatedCrates !== workspaceNames.size) {
  throw new Error(`Expected to update ${workspaceNames.size} workspace crates in Cargo.lock, updated ${updatedCrates}`);
}
writeFileSync(lockPath, nextBlocks.join(""));

console.log(`Bumped version to ${version}`);
