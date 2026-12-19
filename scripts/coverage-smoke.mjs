import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const data = JSON.parse(await readFile(".preview/run.json", "utf8"));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1100, height: 900 },
  });
  page.setDefaultTimeout(5000);
  await page.goto("http://127.0.0.1:1420");
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  const rows = page.locator("tbody tr");
  const names = [];
  for (const i of [0, 1]) {
    names.push(await rows.nth(i).getAttribute("data-pokemon"));
    await rows.nth(i).locator(".quick-actions button").last().click();
  }
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Party/ })
    .click();
  const inputs = page.locator(".move-slot input");
  for (const [i, move] of [
    "Rock Slide",
    "Ice Beam",
    "Thunderbolt",
    "Swords Dance",
    "Hidden Power Ice",
    "Dragon Rage",
    "Ice Punch",
    "Thunder Wave",
  ].entries()) {
    await inputs.nth(i).fill(move);
  }
  const first = page.getByRole("combobox", { name: "First type" });
  const second = page.getByRole("combobox", { name: "Second type" });
  const panel = page.locator(".offensive-coverage");
  const mults = (el) => el.locator(".offense-mult").allInnerTexts();
  assert.ok(await second.isDisabled());
  await first.selectOption("DRAGON");
  assert.deepEqual(await mults(panel), ["2×", "2×", "2×"]);
  await second.selectOption("FLYING");
  assert.deepEqual(await mults(panel), ["4×", "4×", "4×", "2×"]);
  await panel.screenshot({ path: ".preview/party-offense.png" });
  await first.selectOption("FLYING");
  assert.equal(await second.inputValue(), "");
  await inputs.nth(3).fill("Shadow Ball");
  await first.selectOption("PSYCHIC");
  await second.selectOption("STEEL");
  assert.deepEqual(await mults(panel), ["2×"], "logged Ghost vs Steel change");
  await inputs.nth(3).fill("");
  assert.match(await panel.innerText(), /No recorded party moves/);
  await page.getByLabel("Search everything").fill("Altaria");
  await page.getByRole("option", { name: "Altaria", exact: true }).click();
  const detail = page.locator(".type-effectiveness .party-matchups");
  await detail.locator("summary").click();
  assert.deepEqual(await mults(detail), ["4×", "4×", "4×", "2×"]);
  const target = data.pokemon.find((p) => p.name === "ALTARIA");
  const attacker = data.pokemon.find((p) => p.name === names[0]);
  for (const [move, stat] of [
    ["Rock Slide", 1],
    ["Ice Beam", 3],
  ]) {
    const stats = detail
      .locator(".offense-hit")
      .filter({ hasText: move })
      .locator(".offense-stats b");
    assert.deepEqual(await stats.allInnerTexts(), [
      String(attacker.stats[stat]),
      String(target.stats[stat + 1]),
    ]);
  }
  await detail.screenshot({ path: ".preview/overview-offense.png" });
  await detail.getByText("Hidden Power", { exact: true }).click();
  await page
    .getByRole("heading", { name: "Hidden Power", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await detail.locator(".offense-hit").first().waitFor();
  console.log(
    "PASS: party type selection, dual effectiveness, physical and special stats, Hidden Power, move links and Back",
  );
} finally {
  await browser.close();
}
