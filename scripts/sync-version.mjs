import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function detectEol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function jsonTextWithEol(value, eol) {
  let nextText = `${JSON.stringify(value, null, 2)}\n`;
  if (eol === "\r\n") {
    nextText = nextText.replace(/\n/g, "\r\n");
  }
  return nextText;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const version = args.find((arg) => !arg.startsWith("--")) ?? process.env.VERSION;
if (!version) {
  fail("Missing version argument. Usage: node scripts/sync-version.mjs <version> [--check]");
}

if (!VERSION_PATTERN.test(version)) {
  fail(`Invalid version "${version}". Expected SemVer like 1.0.0 or 1.1.0-beta.1`);
}

const packageJsonPath = resolve(root, "package.json");
const packageLockPath = resolve(root, "package-lock.json");
const tauriConfigPath = resolve(root, "src-tauri", "tauri.conf.json");
const cargoTomlPath = resolve(root, "src-tauri", "Cargo.toml");
const cargoLockPath = resolve(root, "src-tauri", "Cargo.lock");
const indexHtmlPath = resolve(root, "index.html");

const pending = [];
function queueText(relPath, absPath, nextText) {
  const currentText = readFileSync(absPath, "utf8");
  if (currentText !== nextText) {
    pending.push({ relPath, absPath, nextText });
  }
}

const packageJsonCurrent = readFileSync(packageJsonPath, "utf8");
const packageJson = JSON.parse(packageJsonCurrent);
packageJson.version = version;
queueText("package.json", packageJsonPath, jsonTextWithEol(packageJson, detectEol(packageJsonCurrent)));

if (existsSync(packageLockPath)) {
  const packageLockCurrent = readFileSync(packageLockPath, "utf8");
  const packageLock = JSON.parse(packageLockCurrent);
  packageLock.version = version;
  if (packageLock.packages && packageLock.packages[""]) {
    packageLock.packages[""].version = version;
  }
  queueText(
    "package-lock.json",
    packageLockPath,
    jsonTextWithEol(packageLock, detectEol(packageLockCurrent)),
  );
}

const tauriConfigCurrent = readFileSync(tauriConfigPath, "utf8");
const tauriConfig = JSON.parse(tauriConfigCurrent);
tauriConfig.version = version;
queueText(
  "src-tauri/tauri.conf.json",
  tauriConfigPath,
  jsonTextWithEol(tauriConfig, detectEol(tauriConfigCurrent)),
);

const cargoToml = readFileSync(cargoTomlPath, "utf8");
const packageVersionPattern = /(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/m;
if (!packageVersionPattern.test(cargoToml)) {
  fail("Could not find [package] version in src-tauri/Cargo.toml");
}
const packageNameMatch = cargoToml.match(/\[package\][\s\S]*?\nname\s*=\s*"([^"]+)"/);
const cargoPackageName = packageNameMatch ? packageNameMatch[1] : "darkroom-pro";
queueText(
  "src-tauri/Cargo.toml",
  cargoTomlPath,
  cargoToml.replace(packageVersionPattern, `$1${version}$2`),
);

if (existsSync(cargoLockPath)) {
  const cargoLock = readFileSync(cargoLockPath, "utf8");
  const lockVersionPattern = new RegExp(
    `(\\[\\[package\\]\\]\\r?\\nname = "${escapeRegExp(cargoPackageName)}"\\r?\\nversion = ")[^"]+(")`,
  );
  if (!lockVersionPattern.test(cargoLock)) {
    fail(`Could not find package "${cargoPackageName}" in src-tauri/Cargo.lock`);
  }
  queueText(
    "src-tauri/Cargo.lock",
    cargoLockPath,
    cargoLock.replace(lockVersionPattern, `$1${version}$2`),
  );
}

const indexHtml = readFileSync(indexHtmlPath, "utf8");
const titleVersionPattern =
  /(<title>DarkroomPro )v[^<\s]+( - Professional Film Development Calculator<\/title>)/;
if (!titleVersionPattern.test(indexHtml)) {
  fail("Could not find the DarkroomPro version in index.html <title>");
}
const pillVersionPattern = /(<span class="version-pill">)v[^<]+(<\/span>)/;
if (!pillVersionPattern.test(indexHtml)) {
  fail("Could not find the DarkroomPro version in index.html .version-pill");
}
queueText(
  "index.html",
  indexHtmlPath,
  indexHtml
    .replace(titleVersionPattern, `$1v${version}$2`)
    .replace(pillVersionPattern, `$1v${version}$2`),
);

if (check) {
  if (pending.length > 0) {
    console.error(`Version ${version} is not synchronized. Out-of-date files: ${pending.map((file) => file.relPath).join(", ")}`);
    console.error(`Run: npm run sync:version ${version}`);
    process.exit(1);
  }
  console.log(`All project files are synchronized to ${version}.`);
} else {
  for (const file of pending) {
    writeFileSync(file.absPath, file.nextText, "utf8");
  }
  console.log(`Synchronized project versions to ${version}`);
  if (pending.length > 0) {
    console.log(`Updated files: ${pending.map((file) => file.relPath).join(", ")}`);
  } else {
    console.log("No file updates were needed.");
  }
}
