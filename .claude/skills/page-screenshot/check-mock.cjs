#!/usr/bin/env node
/**
 * Type-checks mock-backend.js against the app's types in src/types, so the
 * mock data can't drift from the real models unnoticed. Run from anywhere:
 *
 *   node .claude/skills/page-screenshot/check-mock.cjs
 */
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
const args = [
  tsc,
  "--noEmit",
  "--ignoreConfig",
  "--allowJs",
  "--checkJs",
  "--strict",
  "--skipLibCheck",
  "--target", "es2022",
  "--lib", "es2022,dom",
  "--module", "esnext",
  "--moduleResolution", "bundler",
  path.join(__dirname, "mock-backend.js"),
];
try {
  execFileSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  console.log("mock-backend.js matches src/types.");
} catch {
  console.error("mock-backend.js does not match src/types; fix the data above.");
  process.exit(1);
}
