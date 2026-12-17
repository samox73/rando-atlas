import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const native = process.argv.includes("--native");
const browser = native
  ? await chromium.connectOverCDP("http://127.0.0.1:9223")
  : await chromium.launch({ headless: true });
const page = native
  ? browser.contexts()[0].pages()[0]
  : await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const reference = JSON.parse(
  await fs.readFile("src/data/gen4-reference.json", "utf8"),
);
const data = JSON.parse(await fs.readFile(".preview/run.json", "utf8"));
const close = () =>
  page.getByRole("button", { name: "Close details", exact: true }).click();
const back = () =>
  page.getByRole("button", { name: "Back", exact: true }).click();
const heading = (name) =>
  page.getByRole("heading", { name, exact: true }).waitFor();
async function search(name, result = name) {
  await page.getByLabel("Search everything").fill(name);
  await page
    .locator(".search-results")
    .getByRole("option", { name: result, exact: true })
    .click();
  await heading(result);
}
try {
  if (!native) await page.goto("http://127.0.0.1:1420");
  await page
    .locator("input[type=file]")
    .setInputFiles(native ? process.env.RANDO_TEST_LOG : ".preview/run.json");
  await page.waitForSelector("tbody tr");
  await search("Bulbasaur");
  // Each attacking type is listed once, in the group for its multiplier. The
  // neutral group is a disclosure; expand it to count all 17.
  const effect = page.locator(".type-effectiveness");
  const neutral = effect.locator("details.effect-group");
  await neutral.locator("summary").click();
  assert.equal(await effect.locator("[data-attack-type]").count(), 17);
  assert.equal(
    new Set(
      await effect
        .locator("[data-attack-type]")
        .evaluateAll((els) => els.map((e) => e.dataset.attackType)),
    ).size,
    17,
  );
  /** The group a type is listed under: its multiplier as shown and heading. */
  const matchup = async (type) => {
    const group = effect.locator(".effect-group", {
      has: page.locator(`[data-attack-type="${type}"]`),
    });
    return [
      await group.locator(".mult").innerText(),
      await group.locator("strong").first().innerText(),
    ].join(" ");
  };
  assert.equal(await matchup("FIRE"), "2× Weakness");
  assert.equal(await matchup("GRASS"), "¼× Double resistance");
  assert.equal(await matchup("WATER"), "½× Resistance");
  assert.equal(await matchup("GROUND"), "1× Neutral");
  await page.getByRole("button", { name: "Heatproof", exact: true }).click();
  await heading("Heatproof");
  assert.match(
    await page.locator(".reference-effect").first().innerText(),
    /halved|0\.5|1\/2/,
  );
  assert((await page.locator(".reference-pokemon").count()) > 0);
  await back();
  await heading("Bulbasaur");
  await page.getByRole("button", { name: "Ice Punch", exact: true }).click();
  await heading("Ice Punch");
  assert.equal(
    await page.locator(".reference-stats dd").first().innerText(),
    "75",
  );
  assert.match(
    await page.locator(".reference-effect").innerText(),
    /10%.*freeze/,
  );
  const learner = page.locator(".reference-pokemon-name button").first();
  const learnerName = await learner.innerText();
  await learner.click();
  await heading(learnerName);
  await back();
  await heading("Ice Punch");
  await back();
  await heading("Bulbasaur");
  await page.getByRole("button", { name: "TM20", exact: true }).click();
  await heading("TM20");
  await page.getByRole("button", { name: "Fire Blast", exact: true }).click();
  await heading("Fire Blast");
  assert.equal(
    await page.locator(".reference-stats dd").first().innerText(),
    "120",
  );
  await page.screenshot({
    path: native
      ? ".preview/reference-native.png"
      : ".preview/reference-move.png",
  });
  await close();
  await search("Charizard");
  assert.equal(await matchup("ROCK"), "4× Double weakness");
  assert.equal(await matchup("GROUND"), "0× Immunity");
  assert.equal(
    await effect.locator(".effect-group").first().getAttribute("data-multiplier"),
    "4",
  );
  await page.screenshot({
    path: native
      ? ".preview/type-effectiveness-native.png"
      : ".preview/type-effectiveness.png",
  });
  await close();
  await search("Metagross");
  assert.equal(await matchup("GHOST"), "2× Weakness");
  assert.equal(await matchup("DARK"), "2× Weakness");
  await page.locator(".type-chart-notes summary").click();
  assert.match(
    await page.locator(".type-chart-notes").innerText(),
    /Ghost neutral vs Steel/,
  );
  await close();
  await search("Sturdy");
  assert.match(
    await page.locator(".reference-effect").first().innerText(),
    /OHKO/,
  );
  assert.doesNotMatch(
    await page.locator(".reference-effect").first().innerText(),
    /1 HP/,
  );
  await close();
  await search("Curse");
  await page
    .locator(".reference-effect")
    .getByRole("button", { name: "Baton Pass", exact: true })
    .click();
  await heading("Baton Pass");
  await back();
  await heading("Curse");
  await close();
  await search("faint attack", "Feint Attack");
  await close();
  assert.equal(await page.getByLabel("Search everything").inputValue(), "");
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Moves/ })
    .click();
  assert.equal(await page.locator(".reference-table tbody tr").count(), 467);
  await page.getByLabel("Move type", { exact: true }).selectOption("Ice");
  await page
    .getByLabel("Move category", { exact: true })
    .selectOption("Physical");
  assert.equal(
    await page.locator(".reference-table tbody tr").count(),
    reference.moves.filter((m) => m.type === "Ice" && m.category === "Physical")
      .length,
  );
  await page.getByRole("button", { name: "Ice Punch", exact: true }).click();
  await heading("Ice Punch");
  await close();
  await page.getByLabel("Move type", { exact: true }).selectOption("");
  await page.getByLabel("Move category", { exact: true }).selectOption("");
  await page.screenshot({ path: ".preview/reference-catalog.png" });
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Abilities/ })
    .click();
  assert.equal(await page.locator(".reference-ability-card").count(), 123);
  await page.getByRole("checkbox", { name: "Recorded in this run" }).check();
  assert.equal(await page.locator(".reference-ability-card").count(), 111);
  const trainer = data.trainers.find((t) =>
    t.team.some((p) => p.ability && p.moves.length),
  );
  await page
    .getByLabel("Search everything")
    .fill(trainer.name + " #" + trainer.id);
  await page
    .locator(".search-results")
    .getByRole("option", {
      name: trainer.name + " #" + trainer.id,
      exact: true,
    })
    .click();
  const member = trainer.team.find((p) => p.ability && p.moves.length);
  await page
    .locator(".team-card")
    .getByRole("button", { name: member.ability, exact: true })
    .first()
    .click();
  await heading(member.ability);
  await back();
  await page
    .locator(".team-card")
    .getByRole("button", { name: member.moves[0], exact: true })
    .first()
    .click();
  assert.equal(await page.locator(".reference-stats").count(), 1);
  await close();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: Pokémon → ability/move → learner, machine → move, effect cross-links, historical mechanics, Back, aliases, catalogs, filters, trainer links; no browser errors.",
  );
} finally {
  await browser.close();
}
