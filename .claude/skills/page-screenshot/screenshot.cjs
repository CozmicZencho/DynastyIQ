#!/usr/bin/env node
/**
 * Screenshots DynastyIQ pages in a plain browser, with the backend faked by
 * mock-backend.js. Starts Vite if it isn't running, and stops it afterwards.
 *
 *   node .claude/skills/page-screenshot/screenshot.cjs ROUTE... --out DIR [options]
 *
 * Options:
 *   --out DIR          Where to save PNGs (required; must be outside the repository).
 *   --width N          Viewport width (default 1360).
 *   --height N         Viewport height (default 900).
 *   --full             Grow the viewport to fit the whole page. The app scrolls
 *                      inside <main>, so Playwright's own fullPage misses it.
 *   --scale N          Device scale factor: 1 to look yourself (default), 2 for the user.
 *   --empty            No dynasties yet (first-run screens).
 *   --pdf              Also print the page to <route>.pdf (US Letter) the way the
 *                      Print button would, with the print styles applied.
 *   --click TEXT       Click the first button or link whose accessible name
 *                      contains TEXT, or matches /regex/ (use /^2026/ to anchor).
 *                      Repeatable, done in order. On a miss, the page's buttons
 *                      and links are listed. Actions need a single route.
 *   --select LABEL=VALUE  Choose an option in the select with this label. Repeatable.
 *   --fill LABEL=TEXT  Replace the text in the field with this label. Repeatable.
 *   --upload LABEL     Give the file input with this label a tiny made-up PNG
 *                      (never a real screenshot). On a game page, "Screenshots"
 *                      shows the mock's sample read.
 *   --wait MS          Extra wait after loading and after each action (default 300).
 *   --port N           Vite port (default 5199).
 *
 * Prints one line per screenshot, then any console errors and any backend
 * command mock-backend.js had no answer for.
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../../..");

function parse(argv) {
  const o = { routes: [], width: 1360, height: 900, full: false, scale: 1, empty: false, pdf: false, actions: [], wait: 300, port: 5199, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value.`);
      return argv[++i];
    };
    if (a === "--out") o.out = path.resolve(next());
    else if (a === "--width") o.width = Number(next());
    else if (a === "--height") o.height = Number(next());
    else if (a === "--full") o.full = true;
    else if (a === "--scale") o.scale = Number(next());
    else if (a === "--empty") o.empty = true;
    else if (a === "--pdf") o.pdf = true;
    else if (a === "--click") o.actions.push({ click: next() });
    else if (a === "--select") o.actions.push({ select: next() });
    else if (a === "--fill") o.actions.push({ fill: next() });
    else if (a === "--upload") o.actions.push({ upload: next() });
    else if (a === "--wait") o.wait = Number(next());
    else if (a === "--port") o.port = Number(next());
    else if (a.startsWith("--")) throw new Error(`Unknown option ${a}.`);
    else o.routes.push(a.startsWith("/") ? a : `/${a}`);
  }
  if (!o.out) throw new Error("Give --out DIR, a folder outside the repository (for example the session scratchpad).");
  const relative = path.relative(root, o.out);
  if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
    throw new Error("--out is inside the repository, which is public. Save screenshots outside it.");
  }
  if (o.routes.length === 0) o.routes.push("/");
  if (o.actions.length > 0 && o.routes.length > 1) {
    throw new Error("--click, --select, --fill and --upload work on one route at a time; run the script once per route.");
  }
  return o;
}

async function reachable(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

async function startVite(port) {
  const url = `http://localhost:${port}/`;
  if (await reachable(url)) return { url, stop: () => {} };
  const vite = spawn("npx", ["vite", "--port", String(port), "--strictPort"], { cwd: root, detached: true, stdio: "ignore" });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await reachable(url)) {
      return { url, stop: () => { try { process.kill(-vite.pid); } catch {} } };
    }
  }
  try { process.kill(-vite.pid); } catch {}
  throw new Error(`Vite did not start on port ${port}. Is node_modules installed (npm ci)?`);
}

function nameMatcher(text) {
  const m = text.match(/^\/(.*)\/([a-z]*)$/);
  return m ? new RegExp(m[1], m[2]) : text;
}

async function act(page, action) {
  if (action.click) {
    const name = nameMatcher(action.click);
    const target = page.getByRole("button", { name }).or(page.getByRole("link", { name })).first();
    await target.click({ timeout: 5000 });
  } else if (action.upload) {
    // A 1x1 PNG: the mock backend doesn't look at the bytes.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    const files = ["box-score-1.png", "box-score-2.png", "passing.png", "team-menu.png"].map((name) => ({ name, mimeType: "image/png", buffer: png }));
    await page.getByLabel(action.upload, { exact: true }).first().setInputFiles(files, { timeout: 5000 });
  } else {
    const [flag, pair] = action.select ? ["--select", action.select] : ["--fill", action.fill];
    const at = pair.indexOf("=");
    if (at < 0) throw new Error(`${flag} needs LABEL=VALUE, got "${pair}".`);
    const field = page.getByLabel(pair.slice(0, at), { exact: true }).first();
    if (action.select) await field.selectOption(pair.slice(at + 1), { timeout: 5000 });
    else await field.fill(pair.slice(at + 1), { timeout: 5000 });
  }
}

/** The accessible names of the visible buttons and links, to pick a --click name from. */
async function clickable(page) {
  const names = await page.evaluate(() =>
    [...document.querySelectorAll("button, a[href]")]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim())
      .filter(Boolean),
  );
  return names.slice(0, 40).map((n) => `      ${n.slice(0, 80)}`).join("\n");
}

function fileName(route) {
  const slug = route.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-") || "dashboard";
  return `${slug}.png`;
}

(async () => {
  let options;
  try {
    options = parse(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  fs.mkdirSync(options.out, { recursive: true });
  const vite = await startVite(options.port);
  const browser = await chromium.launch();
  let failed = false;
  try {
    for (const route of options.routes) {
      const context = await browser.newContext({ viewport: { width: options.width, height: options.height }, deviceScaleFactor: options.scale });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
      page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
      if (options.empty) await page.addInitScript(() => { window.__MOCK_VARIANT = "empty"; });
      // Every page but the home page needs a sign-in; skip the home page by signing in locally.
      if (!route.startsWith("/welcome")) {
        await page.addInitScript(() => {
          sessionStorage.setItem("dynastyiq-session", JSON.stringify({ state: { mode: "local" }, version: 0 }));
        });
      }
      await page.addInitScript({ path: path.join(__dirname, "mock-backend.js") });

      await page.goto(new URL(route, vite.url).href, { waitUntil: "networkidle" });
      await page.waitForTimeout(options.wait);
      for (const action of options.actions) {
        try {
          await act(page, action);
        } catch (error) {
          errors.push(`action ${JSON.stringify(action)} failed: ${error.message.split("\n")[0]}`);
          if (action.click) errors.push(`  buttons and links on the page:\n${await clickable(page)}`);
          failed = true;
        }
        await page.waitForTimeout(options.wait);
      }
      if (options.full) {
        const height = await page.evaluate(() => {
          const main = document.querySelector("main");
          return Math.max(document.documentElement.scrollHeight, main ? main.scrollHeight : 0);
        });
        await page.setViewportSize({ width: options.width, height: Math.min(Math.max(height, options.height), 12000) });
        await page.waitForTimeout(150);
      }
      const file = path.join(options.out, fileName(route));
      await page.screenshot({ path: file });
      if (options.pdf) {
        await page.setViewportSize({ width: options.width, height: options.height });
        await page.pdf({ path: file.replace(/\.png$/, ".pdf"), format: "Letter", printBackground: true });
      }
      const mock = await page.evaluate(() => window.__MOCK);
      console.log(`${route} -> ${file}`);
      for (const e of errors) console.log(`  ${e}`);
      for (const line of mock?.logs ?? []) console.log(`  app log ${line}`);
      if (mock?.unanswered.length) {
        console.log(`  no mock answer for: ${mock.unanswered.join(", ")} (add them to mock-backend.js)`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    vite.stop();
  }
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
