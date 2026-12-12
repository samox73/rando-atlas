import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
const native = process.argv.includes("--native");
const browser = native
  ? await chromium.connectOverCDP("http://127.0.0.1:9223")
  : await chromium.launch({ headless: true });
const page = native
  ? browser.contexts()[0].pages()[0]
  : await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
if (!native) await page.goto("http://127.0.0.1:1420");
await page.waitForSelector("input[type=file]", { state: "attached" });
await page
  .locator("input[type=file]")
  .setInputFiles(
    path.resolve(
      native
        ? (process.env.RANDO_TEST_LOG ??
            "../Pokemon - HeartGold Version (USA) - full rando.nds.log")
        : ".preview/run.json",
    ),
  );
await page.waitForSelector("tbody tr");
assert.equal(await page.locator("tbody tr").count(), 505);
const data = JSON.parse(await fs.readFile(".preview/run.json", "utf8"));
const forms = JSON.parse(await fs.readFile("src/sprite-forms.json", "utf8"));
const spritePaths = data.pokemon.flatMap((p) => {
  const id = forms[p.name.toUpperCase()] ?? p.id;
  return [`/sprites/icons/${id}.png`, `/sprites/hgss/${id}.png`];
});
const brokenSprites = await page.evaluate(async (paths) => {
  const results = await Promise.all(
    paths.map(
      (src) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img.naturalWidth > 0 ? null : src);
          img.onerror = () => resolve(src);
          img.src = src;
        }),
    ),
  );
  return results.filter(Boolean);
}, spritePaths);
assert.deepEqual(
  brokenSprites,
  [],
  "Every species/form icon and portrait must load locally",
);
assert.equal(await page.locator("tbody .pokemon-name img").count(), 505);
const expected = [...data.pokemon].sort(
  (a, b) => b.stats[3] - a.stats[3] || b.stats[5] - a.stats[5],
);
const names = await page.locator("tbody tr .pokemon-name").allTextContents();
assert.deepEqual(
  names.map((s) => s.toUpperCase()),
  expected.map((p) => p.name.toUpperCase()),
);
await page.getByLabel("SpAtt minimum", { exact: true }).fill("100");
await page.getByLabel("INI minimum", { exact: true }).fill("90");
assert.equal(
  await page.locator("tbody tr").count(),
  data.pokemon.filter((p) => p.stats[3] >= 100 && p.stats[5] >= 90).length,
);
await page.getByRole("button", { name: "Reset filters", exact: true }).click();
await page.getByLabel("Search everything").fill("Bulbasaur");
await page
  .getByRole("button", { name: "Close search results", exact: true })
  .click();
await page.locator("tbody .pokemon-name").click();
await page.getByRole("heading", { name: "Bulbasaur", exact: true }).waitFor();
assert.equal(
  await page.locator(".hero-mark img").getAttribute("src"),
  "/sprites/hgss/1.png",
);
assert((await page.getByText("Heal Block", { exact: true }).count()) > 0);
assert((await page.getByText("Ice Punch", { exact: true }).count()) > 0);
await page.getByRole("button", { name: "TM20", exact: true }).click();
await page.getByRole("heading", { name: "TM20", exact: true }).waitFor();
assert((await page.getByText("Fire Blast", { exact: true }).count()) > 0);
await page.getByRole("button", { name: "Back", exact: true }).click();
await page.getByRole("heading", { name: "Bulbasaur", exact: true }).waitFor();
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByLabel("Search everything").fill("Route 29");
await page
  .locator(".search-results")
  .getByRole("button", { name: "Route 29", exact: true })
  .click();
await page.getByRole("heading", { name: "Route 29", exact: true }).waitFor();
assert((await page.locator(".encounter").count()) > 0);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByLabel("Search everything").fill("Silver");
await page
  .locator(".search-results")
  .getByRole("button", { name: "Rival Silver #1", exact: true })
  .click();
await page
  .getByRole("heading", { name: "Rival Silver", exact: true })
  .waitFor();
assert.equal(await page.locator(".team-card").count(), 3);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByLabel("Clear search").click();
await page.locator("tbody input[type=checkbox]").nth(0).check();
await page.locator("tbody input[type=checkbox]").nth(1).check();
await page
  .getByRole("button", { name: "Compare Pokémon", exact: true })
  .click();
assert.equal(await page.locator(".comparison>div").count(), 2);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByRole("button", { name: "Clear", exact: true }).click();
await page.screenshot({
  path: native ? ".preview/windows-desktop.png" : ".preview/pokemon-table.png",
  fullPage: true,
});
await page.reload();
await page.waitForSelector("tbody tr");
assert.equal(await page.locator("tbody tr").count(), 505);
assert.deepEqual(errors, []);
console.log(
  "PASS: import, 505 rows, ordered sorting, combined stat filters, Pokémon/machine/location/trainer links, back navigation, comparison, remembered import; no browser errors.",
);
await browser.close();
