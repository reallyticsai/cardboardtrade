/* Opens every console menu page as each role and size, and reports errors, sideways overflow and broken links.
 * Read only: it signs in and opens pages. Use a disposable database: BASE_URL, TRADE_DATA_DIR and SHOTS_DIR. */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SECTIONS } from "../lib/trade/navigation.ts";
const base = process.env.BASE_URL, shots = process.env.SHOTS_DIR;
if (!base || !["127.0.0.1", "localhost"].includes(new URL(base).hostname)) throw new Error("Set BASE_URL to a local QA server.");
if (shots) fs.mkdirSync(shots, { recursive: true });
const pages = SECTIONS.flatMap((s) => s.tabs.map((t) => ({ ...t, section: s.id })));
const extra = ["supplier-discovery", "supplier-qualification", "buyer-discovery", "ops-pricing", "ops-compliance"].map((x) => `/console/admin/agents/${x}`);
const sizes = { desktop: [1440, 900], tablet: [820, 1100], mobile: [390, 844] };
const browser = await chromium.launch();
const problems = [], links = new Set();
let opened = 0;
async function walk(role, size) {
  const ctx = await browser.newContext({ viewport: { width: sizes[size][0], height: sizes[size][1] } });
  const page = await ctx.newPage(); let where = "login";
  const add = (x) => problems.push(`${role}/${size} ${where}: ${x}`);
  page.on("pageerror", (e) => add(`page error ${e.message.slice(0, 160)}`));
  page.on("console", (m) => { if (m.type() === "error") add(`console ${m.text().slice(0, 160)} ${m.location().url?.slice(-70) ?? ""}`); });
  page.on("response", (r) => { if (r.status() >= 500) add(`${r.status()} ${r.url().slice(base.length)}`); });
  await page.goto(`${base}/console/login`);
  await page.getByLabel("Email").fill(`${role}@qa.invalid`); await page.getByLabel("Password").fill(`qa-${role}-pass`);
  await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL(/\/console(?!\/login)/);
  const urls = [...pages.filter((t) => t.roles.includes(role)).map((t) => t.href), ...(role === "admin" ? extra : [])];
  for (const url of urls) {
    where = url; opened++;
    const r = await page.goto(base + url, { waitUntil: "load" }); await page.waitForTimeout(500);
    if (r.status() !== 200) add(`status ${r.status()}`);
    if (/denied=1|login/.test(page.url())) add(`sent to ${page.url()}`);
    if (await page.locator("main h1").count() !== 1) add(`${await page.locator("main h1").count()} main headings`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) add(`page is ${wide}px too wide`);
    if (size === "desktop") for (const h of await page.locator('a[href^="/console"]').evaluateAll((a) => a.map((x) => x.getAttribute("href")))) links.add(`${role} ${h}`);
    if (shots) await page.screenshot({ path: path.join(shots, `${role}-${size}-${url.replace(/[^a-z-]+/gi, "_")}.png`), fullPage: size !== "desktop" });
  }
  // Every console link this role saw must open for this role.
  if (size === "desktop") for (const link of [...links].filter((x) => x.startsWith(`${role} `))) {
    where = link.slice(role.length + 1); const r = await ctx.request.get(base + where);
    if (r.status() !== 200) add(`link gives ${r.status()}`); if (/denied=1/.test(r.url())) add("link shown but refused for this role");
  }
  // Pages this role must not open.
  if (size === "desktop") for (const t of pages.filter((t) => !t.roles.includes(role) && t.roles.length === 1 && !t.href.includes("?"))) {
    where = t.href; await page.goto(base + t.href); if (!/denied=1/.test(page.url())) add(`opened a page outside the role: ${page.url()}`);
  }
  await ctx.close();
}
await Promise.all([walk("admin", "desktop"), walk("admin", "tablet"), walk("admin", "mobile"),
  (async () => { for (const r of ["sales", "supplier_manager", "finance"]) await walk(r, "desktop"); })(),
  (async () => { for (const r of ["sales", "supplier_manager", "finance"]) await walk(r, "mobile"); })()]);
await browser.close();
console.log(problems.join("\n")); console.log(`${opened} page views, ${links.size} links seen, ${problems.length} problems`);
if (problems.length) process.exitCode = 1;
