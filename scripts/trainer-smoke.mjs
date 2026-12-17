import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const native = process.argv.includes("--native");
const datasetPath = process.env.RANDO_TRAINER_JSON ?? ".preview/sam.json";
const data = JSON.parse(await fs.readFile(datasetPath, "utf8"));
const browser = native
  ? await chromium.connectOverCDP("http://127.0.0.1:9223")
  : await chromium.launch({ headless: true });
const page = native
  ? browser.contexts()[0].pages()[0]
  : await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const heading = (name) =>
  page.locator(".drawer").getByRole("heading", { name, exact: true }).waitFor();
const close = () =>
  page.getByRole("button", { name: "Close details", exact: true }).click();
const back = () =>
  page.getByRole("button", { name: "Back", exact: true }).click();
async function openTrainer(trainer) {
  await page
    .getByLabel("Search everything")
    .fill(`${trainer.name} #${trainer.id}`);
  await page
    .locator(".search-results")
    .getByRole("option", {
      name: `${trainer.name} #${trainer.id}`,
      exact: true,
    })
    .click();
  await heading(trainer.name);
}
try {
  if (!native) await page.goto("http://127.0.0.1:1420");
  await page
    .locator("input[type=file]")
    .setInputFiles(native ? process.env.RANDO_TEST_LOG : datasetPath);
  await page.waitForSelector("tbody tr");
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Trainers/ })
    .click();
  assert.equal(
    await page.locator(".entity-card").count(),
    data.trainers.length,
  );
  assert.doesNotMatch(
    await page.locator(".main-shell").innerText(),
    /Infinity|Lv NaN/,
  );
  const joey = data.trainers.find((t) => t.id === 8);
  const card = page
    .locator(".entity-card")
    .filter({
      has: page.getByRole("heading", { name: "Youngster Joey", exact: true }),
    })
    .first();
  assert.match(await card.innerText(), /1 Pokémon · Lv 4/);
  await card.click();
  await heading("Youngster Joey");
  assert.equal(await page.locator(".team-card").count(), 1);
  assert.equal(await page.locator(".team-card .level").innerText(), "Lv 4");
  assert.match(
    await page.locator(".team-card").innerText(),
    /Ability not recorded/,
  );
  assert.match(
    await page.locator(".team-card").innerText(),
    /Moves not recorded/,
  );
  const pokemonLink = page.locator(".team-card .line button");
  assert.equal(
    (await pokemonLink.innerText()).toUpperCase(),
    joey.team[0].pokemon,
  );
  await page.screenshot({
    path: native
      ? ".preview/trainer-fixed-native.png"
      : ".preview/trainer-fixed.png",
  });
  const name = await pokemonLink.innerText();
  await pokemonLink.click();
  await heading(name);
  await back();
  await heading("Youngster Joey");
  await close();
  await openTrainer(data.trainers.find((t) => t.id === 1));
  assert.equal(await page.locator(".team-card").count(), 3);
  assert.deepEqual(await page.locator(".team-card .level").allTextContents(), [
    "Lv 14",
    "Lv 16",
    "Lv 18",
  ]);
  await close();
  const heldTrainer = data.trainers.find((t) => t.team.some((p) => p.item));
  const heldItem = heldTrainer.team.find((p) => p.item).item;
  await openTrainer(heldTrainer);
  await page
    .locator(".held")
    .getByRole("button", { name: heldItem, exact: true })
    .first()
    .click();
  await heading(heldItem);
  assert(
    (await page
      .getByRole("button", {
        name: `${heldTrainer.name} #${heldTrainer.id}`,
        exact: true,
      })
      .count()) > 0,
  );
  await back();
  await heading(heldTrainer.name);
  await close();
  await page.reload();
  await page.waitForSelector("tbody tr");
  await openTrainer(joey);
  assert.equal(await page.locator(".team-card").count(), 1);
  assert.equal(
    (await page.locator(".team-card .line button").innerText()).toUpperCase(),
    joey.team[0].pokemon,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: compact trainer cards, Joey team/level, Pokémon links, rival multi-member team, held-item links, remembered import; no browser errors.",
  );
} finally {
  await browser.close();
}
