#!/usr/bin/env node
// Publishes a release in one command: sets the version, commits it on main,
// tags the commit, and pushes both. Pushing the tag starts the Release workflow.
//
//   npm run release -- 0.5.5        (a version)
//   npm run release -- patch        (or minor, major: bumps the current version)
//   npm run release -- patch --dry-run   (shows what it would do, changes nothing)
//   npm run release -- patch --yes       (doesn't ask before pushing)
//
// If main already holds the version (a version PR was merged), it only tags and
// pushes the tag. See docs/releasing.md.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;
const VERSION_FILES = [
  "src-tauri/tauri.conf.json",
  "src-tauri/Cargo.toml",
  "src-tauri/Cargo.lock",
  "package.json",
  "package-lock.json",
];

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

function run(command, args, { quiet = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.error) fail(`Couldn't run ${command}: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`"${command} ${args.join(" ")}" failed:\n${(result.stderr || result.stdout).trim()}`);
  }
  if (!quiet && result.stdout.trim()) console.log(result.stdout.trim());
  return result.stdout.trim();
}

const git = (...args) => run("git", args, { quiet: true });
const versionScript = (...args) => run(process.execPath, [join(root, "scripts", "version.mjs"), ...args]);

/** The version to release, from "0.5.5", "v0.5.5", "patch", "minor" or "major". */
function nextVersion(current, wanted) {
  if (["patch", "minor", "major"].includes(wanted)) {
    const parts = current.match(SEMVER);
    if (!parts) fail(`The current version "${current}" isn't a version like 0.5.2.`);
    let [major, minor, patch] = parts.slice(1, 4).map(Number);
    // A pre-release (0.6.0-beta.1) bumps to its own release (0.6.0) on patch.
    if (wanted === "major") [major, minor, patch] = [major + 1, 0, 0];
    else if (wanted === "minor") [minor, patch] = [minor + 1, 0];
    else if (!parts[4]) patch += 1;
    return `${major}.${minor}.${patch}`;
  }
  const version = wanted.replace(/^v/, "");
  if (!SEMVER.test(version)) fail(`"${wanted}" is not a version like 0.5.2, or patch, minor or major.`);
  return version;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const yes = args.includes("--yes") || args.includes("-y");
  const wanted = args.find((arg) => !arg.startsWith("-"));
  if (!wanted) fail("Usage: npm run release -- <version | patch | minor | major> [--dry-run] [--yes]");

  // Start from an up-to-date, clean main, so the tag is on what everyone sees.
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") fail(`Switch to main first (you're on ${branch}): git checkout main`);
  if (git("status", "--porcelain")) fail("You have uncommitted changes. Commit or stash them first.");
  console.log("Fetching origin...");
  git("fetch", "origin", "main", "--tags");
  const behind = git("rev-list", "--count", "HEAD..origin/main");
  if (behind !== "0") fail(`main is ${behind} commit(s) behind origin. Run "git pull" first.`);

  const current = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  const version = nextVersion(current, wanted);
  const tag = `v${version}`;
  if (git("tag", "--list", tag)) fail(`The tag ${tag} already exists. Pick a newer version.`);
  if (git("ls-remote", "--tags", "origin", `refs/tags/${tag}`)) {
    fail(`The tag ${tag} already exists on GitHub. Pick a newer version.`);
  }

  const needsCommit = current !== version;
  const ahead = git("rev-list", "--count", "origin/main..HEAD");
  console.log(`\nRelease ${tag} (current version ${current}):`);
  if (needsCommit) console.log(`  - set the version to ${version} and commit "Release ${version}" on main`);
  console.log(`  - tag the commit ${tag}`);
  if (needsCommit || ahead !== "0") console.log(`  - push main${ahead !== "0" ? ` (with ${ahead} unpushed commit(s))` : ""}`);
  console.log(`  - push ${tag}, which starts the Release workflow (about 15 minutes)`);

  if (dryRun) {
    console.log("\nDry run: nothing was changed.");
    return;
  }
  if (!yes) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question("\nGo ahead? (y/N) ");
    prompt.close();
    if (!/^y(es)?$/i.test(answer.trim())) fail("Stopped. Nothing was changed.");
  }

  if (needsCommit) {
    versionScript("set", version);
    git("add", "--", ...VERSION_FILES);
    git("commit", "-m", `Release ${version}`);
  }
  versionScript("check", tag);
  git("tag", "-a", tag, "-m", `DynastyIQ ${version}`);

  // --atomic pushes main and the tag together, or neither.
  console.log("Pushing...");
  const result = spawnSync("git", ["push", "--atomic", "origin", "main", tag], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    fail(
      `The push failed, so nothing was published:\n${(result.stderr || "").trim()}\n\n` +
        `The commit and tag are still on your computer. Fix the problem and run:\n` +
        `  git push --atomic origin main ${tag}\n` +
        `or undo them with:\n  git tag -d ${tag}${needsCommit ? " && git reset --hard HEAD~1" : ""}`,
    );
  }

  const remote = git("remote", "get-url", "origin").replace(/\.git$/, "").replace(/^git@github\.com:/, "https://github.com/");
  console.log(`\nPushed ${tag}. Follow the build at ${remote}/actions`);
  console.log(`The release appears at ${remote}/releases/tag/${tag} when it's done.`);
}

await main();
