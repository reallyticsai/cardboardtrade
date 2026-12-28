/* Uploads the courier rates CSV, checks the table, runs an order check and saves screenshots.
 * Writes data: use a disposable database. Env: BASE_URL, RATES_CSV, SHOTS_DIR. */
import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright";
const { BASE_URL: base, RATES_CSV: csv, SHOTS_DIR: shots } = process.env;
assert.ok(base && new URL(base).port !== "3000", "Use a disposable QA server, not port 3000.");
const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(15000);
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: path.join(shots, `freight-${n}.png`), fullPage: true });
try {
  await page.goto(`${base}/console/login`); await page.getByLabel("Email").fill("admin@qa.invalid"); await page.getByLabel("Password").fill("qa-admin-pass");
  await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL(/\/console$/);
  await page.goto(`${base}/console/freight/rates`); await page.locator('input[type="file"]').setInputFiles(csv);
  await page.locator("table tbody tr").first().waitFor(); await shot("rates");
  console.log("rows shown", await page.locator("table tbody tr").count(), "|", (await page.locator("main").innerText()).slice(0, 900).replace(/\n+/g, " / "));
  await page.goto(`${base}/console/freight`); await shot("overview");
  await page.goto(`${base}/console/freight/order-check`); await page.getByTestId("oc-form").waitFor();
  const country = page.locator('select[name="country"]'); const uae = (await country.locator("option").allInnerTexts()).find((x) => /Emirates|UAE/.test(x));
  await country.selectOption({ label: uae });
  for (const [k, v] of Object.entries({ quantity: 100, unit_cost_pkr: 100, setup_pkr: 0, other_costs_pkr: 3000, margin: 25, parcels: 1, parcel_kg: 5, length_cm: 20, width_cm: 20, height_cm: 20, import_charges_pct: 5 })) await page.locator(`input[name="${k}"]`).fill(String(v));
  await page.getByRole("button", { name: "Check order" }).click(); await page.getByTestId("oc-results").waitFor(); await shot("check");
  console.log((await page.getByTestId("oc-results").innerText()).replace(/\n+/g, " / ").slice(0, 1200));
  assert.deepEqual(errors, []); console.log("PASS freight");
} catch (e) { console.error("FAIL", e); process.exitCode = 1; } finally { await browser.close(); }
