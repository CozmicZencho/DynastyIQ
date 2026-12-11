#!/usr/bin/env node
// Writes latest.json, the file the app's updater reads from the newest GitHub release.
//
//   node scripts/updater-manifest.mjs --version 0.5.2 --url <installer download URL> \
//     --signature <installer .sig file> [--notes <release notes file>] --out latest.json

import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    version: { type: "string" },
    url: { type: "string" },
    signature: { type: "string" },
    notes: { type: "string" },
    out: { type: "string" },
  },
});

for (const name of ["version", "url", "signature", "out"]) {
  if (!values[name]) {
    console.error(`Missing --${name}.`);
    process.exit(1);
  }
}
if (!values.url.startsWith("https://")) {
  console.error("The installer URL must use https.");
  process.exit(1);
}

const platform = { signature: readFileSync(values.signature, "utf8").trim(), url: values.url };
const manifest = {
  version: values.version,
  notes: values.notes ? readFileSync(values.notes, "utf8").trim() : "",
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  // The app looks for its installer type first, then the plain platform.
  platforms: { "windows-x86_64-nsis": platform, "windows-x86_64": platform },
};

writeFileSync(values.out, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${values.out} for ${values.version}.`);
