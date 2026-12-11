#!/usr/bin/env node
// Keeps DynastyIQ's version the same everywhere, and checks a release tag against it.
//
//   node scripts/version.mjs set 0.5.2     (npm run version:set -- 0.5.2)
//   node scripts/version.mjs check v0.5.2  (used by the release workflow)
//
// The version lives in src-tauri/tauri.conf.json (what the app and the updater
// report), src-tauri/Cargo.toml and Cargo.lock, and package.json and package-lock.json.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const files = {
  tauri: join(root, "src-tauri", "tauri.conf.json"),
  cargo: join(root, "src-tauri", "Cargo.toml"),
  cargoLock: join(root, "src-tauri", "Cargo.lock"),
  npm: join(root, "package.json"),
  npmLock: join(root, "package-lock.json"),
};

// Windows checkouts have CRLF line endings, so line breaks are matched as \r?\n.
const PATTERNS = {
  cargo: /^(\[package\][^[]*?\r?\nversion = ")([^"]+)(")/m,
  cargoLock: /(\[\[package\]\]\r?\nname = "dynastyiq"\r?\nversion = ")([^"]+)(")/,
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The version each file holds, by file. */
export function readVersions() {
  const read = (file) => readFileSync(files[file], "utf8");
  const json = (file) => JSON.parse(read(file));
  const match = (file) => read(file).match(PATTERNS[file])?.[2];
  return {
    "src-tauri/tauri.conf.json": json("tauri").version,
    "src-tauri/Cargo.toml": match("cargo"),
    "src-tauri/Cargo.lock": match("cargoLock"),
    "package.json": json("npm").version,
    "package-lock.json": json("npmLock").version,
    "package-lock.json (root package)": json("npmLock").packages[""].version,
  };
}

function setVersion(version) {
  if (!SEMVER.test(version)) fail(`"${version}" is not a version like 0.5.2.`);

  const editJson = (file, edit) => {
    const data = JSON.parse(readFileSync(files[file], "utf8"));
    edit(data);
    writeFileSync(files[file], `${JSON.stringify(data, null, 2)}\n`);
  };
  // tauri.conf.json is edited as text to keep its hand formatting.
  const tauri = readFileSync(files.tauri, "utf8");
  writeFileSync(files.tauri, tauri.replace(/("version": ")[^"]+(")/, `$1${version}$2`));
  for (const file of ["cargo", "cargoLock"]) {
    const text = readFileSync(files[file], "utf8");
    writeFileSync(files[file], text.replace(PATTERNS[file], `$1${version}$3`));
  }
  editJson("npm", (data) => (data.version = version));
  editJson("npmLock", (data) => {
    data.version = version;
    data.packages[""].version = version;
  });
}

function check(tag) {
  const versions = readVersions();
  const wrong = Object.entries(versions).filter(([, v]) => `v${v}` !== tag);
  if (wrong.length > 0) {
    fail(
      `The tag ${tag} doesn't match the version in:\n` +
        wrong.map(([file, v]) => `  ${file}: ${v ?? "not found"}`).join("\n") +
        `\nRun "npm run version:set -- ${tag.replace(/^v/, "")}", commit, and tag that commit.`,
    );
  }
  const updater = JSON.parse(readFileSync(files.tauri, "utf8")).plugins?.updater;
  if (!updater?.pubkey) fail("plugins.updater.pubkey in src-tauri/tauri.conf.json is empty. See docs/releasing.md.");
  console.log(`${tag} matches every version file.`);
}

const [command, value] = process.argv.slice(2);
if (command === "set" && value) {
  setVersion(value.replace(/^v/, ""));
  const versions = new Set(Object.values(readVersions()));
  if (versions.size !== 1) fail(`Some files weren't updated: ${JSON.stringify(readVersions(), null, 2)}`);
  console.log(`Version set to ${value.replace(/^v/, "")}.`);
} else if (command === "check" && value) {
  check(value);
} else {
  fail("Usage: node scripts/version.mjs set <version> | check <tag>");
}
