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
await page.getByLabel("Sp. Atk minimum", { exact: true }).fill("100");
await page.getByLabel("Speed minimum", { exact: true }).fill("90");
assert.equal(
  await page.locator("tbody tr").count(),
  data.pokemon.filter((p) => p.stats[3] >= 100 && p.stats[5] >= 90).length,
);
await page.getByRole("button", { name: /^Clear all filters/ }).click();
assert.equal(await page.locator("tbody tr").count(), 505);
await page.getByLabel("Filter Pokémon", { exact: true }).fill("Bulbasaur");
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
  .getByRole("option", { name: "Route 29", exact: true })
  .click();
await page.getByRole("heading", { name: "Route 29", exact: true }).waitFor();
assert((await page.locator(".encounter").count()) > 0);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByLabel("Search everything").fill("Silver");
await page
  .locator(".search-results")
  .getByRole("option", { name: "Rival Silver #1", exact: true })
  .click();
await page
  .getByRole("heading", { name: "Rival Silver", exact: true })
  .waitFor();
assert.equal(await page.locator(".team-card").count(), 3);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByLabel("Clear filter pokémon text").click();
await page.locator("tbody input[type=checkbox]").nth(0).check();
await page.locator("tbody input[type=checkbox]").nth(1).check();
await page
  .getByRole("button", { name: "Compare Pokémon", exact: true })
  .click();
assert.equal(await page.locator(".comparison>div").count(), 2);
await page.getByRole("button", { name: "Close details", exact: true }).click();
await page.getByRole("button", { name: "Clear all", exact: true }).click();
await page.screenshot({
  path: native ? ".preview/windows-desktop.png" : ".preview/pokemon-table.png",
  fullPage: true,
});
await page.reload();
await page.waitForSelector("tbody tr");
assert.equal(await page.locator("tbody tr").count(), 505);
if (!native) {
  await interactions({ width: 1440, height: 940 });
  await interactions({ width: 960, height: 640 });
}
assert.deepEqual(errors, []);
console.log(
  "PASS: import, 505 rows, ordered sorting, combined stat filters, Pokémon/machine/location/trainer links, back navigation, comparison, remembered import" +
    (native
      ? ""
      : "; at 1440×940 and 960×640: row-space clicks, quick favorite/party by mouse and keyboard, full-party recovery, named comparison chips across filters, empty states with reset, expanded sections kept on Back, Speed sorting") +
    "; no browser errors.",
);
await browser.close();

/** Row actions, comparison, empty states and labels on a fresh page. */
async function interactions(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => errors.push(e.message));
  const size = `${viewport.width}×${viewport.height}`;
  await page.goto("http://127.0.0.1:1420");
  await page.evaluate(() => localStorage.clear());
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  await page.waitForSelector("tbody tr");
  const row = (i) => page.locator("tbody tr").nth(i);
  const nameOf = async (i) =>
    (await row(i).getAttribute("data-pokemon")).toUpperCase();
  const pretty = (n) =>
    n.toLowerCase().replace(/(^|[ /-])\S/g, (c) => c.toUpperCase());
  const inDetail = async () => (await page.locator(".detail-page").count()) > 0;
  const close = () =>
    page.getByRole("button", { name: "Close details", exact: true }).click();
  const tab = (name) =>
    page
      .locator(".sidebar nav button")
      .filter({ hasText: new RegExp("^" + name) })
      .click();

  // Labels: HP, Attack, Defense, Sp. Atk, Sp. Def, Speed.
  const headers = await page.locator("thead th").allInnerTexts();
  for (const label of [
    "HP",
    "Attack",
    "Defense",
    "Sp. Atk",
    "Sp. Def",
    "Speed",
  ])
    assert(
      headers.some((h) => h.startsWith(label)),
      `${size}: header ${label}`,
    );
  assert(!headers.some((h) => /INI|SpAtt|SpDef/.test(h)));

  // A click on a stat opens details.
  const first = await nameOf(0);
  await row(0).locator("td").nth(6).click();
  await page.locator(".drawer-content h2").waitFor();
  assert.equal(
    (await page.locator(".drawer-content h2").innerText()).toUpperCase(),
    first,
  );
  await close();
  await page.waitForSelector("tbody tr");

  // Controls in a row keep their own meaning.
  assert(
    await row(0)
      .locator(".pokemon-name")
      .evaluate((el) => el === document.activeElement),
    "returning from a row-space click restores focus to that Pokémon",
  );
  await row(0).locator("input[type=checkbox]").click();
  assert(await row(0).locator("input[type=checkbox]").isChecked());
  const favorite = (i) => row(i).locator(".quick-actions button").nth(0);
  const party = (i) => row(i).locator(".quick-actions button").nth(1);
  await row(0).hover();
  await favorite(0).click();
  await party(0).click();
  assert.equal(await favorite(0).getAttribute("aria-pressed"), "true");
  assert.equal(await party(0).getAttribute("aria-pressed"), "true");
  assert.equal(
    await favorite(0).getAttribute("aria-label"),
    `Favorite ${pretty(first)}`,
  );
  assert.equal(
    await party(0).getAttribute("aria-label"),
    `${pretty(first)} in party`,
  );
  assert(!(await inDetail()), "toggles do not open details");
  await page.locator(".compare-chips button").first().click();

  // Selecting text in a row and right-clicking it do not open details.
  const stats = await row(1).locator("td").nth(5).boundingBox();
  const end = await row(1).locator("td").nth(8).boundingBox();
  await page.mouse.move(stats.x + 2, stats.y + stats.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width - 2, end.y + end.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  assert(!(await inDetail()), "a text selection does not open details");
  await page.evaluate(() => getSelection().removeAllRanges());
  await row(1).locator("td").nth(7).click({ button: "right" });
  await page.waitForSelector(".pokemon-context-menu");
  assert(!(await inDetail()), "right-click shows the menu only");
  await page.keyboard.press("Escape");

  // The same with the keyboard.
  const second = await nameOf(1);
  await row(1).locator("button.pokemon-name").focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() =>
      document.activeElement.getAttribute("aria-label"),
    ),
    `Favorite ${pretty(second)}`,
  );
  assert.equal(
    await favorite(1).evaluate((b) => getComputedStyle(b).opacity),
    "1",
    "a focused quick action is visible",
  );
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  assert.equal(await favorite(1).getAttribute("aria-pressed"), "true");
  assert.equal(await party(1).getAttribute("aria-pressed"), "true");
  await row(1).locator("input[type=checkbox]").focus();
  await page.keyboard.press("Space");
  assert(await row(1).locator("input[type=checkbox]").isChecked());
  assert(!(await inDetail()));
  await page.keyboard.press("Space");
  await page.locator("button.pokemon-name").first().focus();
  await page.keyboard.press("Enter");
  await page.locator(".drawer-content h2").waitFor();
  await close();
  await page.waitForSelector("tbody tr");

  // A full party never silently drops a member.
  for (let i = 2; i < 6; i++) {
    await row(i).hover();
    await party(i).click();
  }
  const members = [];
  for (let i = 0; i < 6; i++) members.push(await nameOf(i));
  await row(6).hover();
  await party(6).click();
  const alert = page.locator(".party-full");
  await alert.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await alert.count(), 0);
  assert(await party(6).evaluate((el) => el === document.activeElement));
  await row(6).locator(".pokemon-name").click();
  const fullButton = page.locator(".save-actions button").last();
  await fullButton.click();
  await alert.waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await alert.count(), 0);
  assert(
    await fullButton.evaluate((el) => el === document.activeElement),
    "Escape dismisses the full-party warning without closing details",
  );
  await close();
  await party(6).click();
  await alert.waitFor();
  assert.match(await alert.innerText(), /party is full \(6 of 6\)/);
  assert.equal(await party(6).getAttribute("aria-pressed"), "false");
  await alert.getByRole("button", { name: "Open Party" }).click();
  await page.waitForSelector(".party-member");
  assert.deepEqual(
    (
      await page
        .locator(".party-member [data-pokemon]")
        .evaluateAll((b) => [...new Set(b.map((x) => x.dataset.pokemon))])
    ).map((n) => n.toUpperCase()),
    members,
    "all six members kept, in order",
  );
  await tab("Pokémon");
  await page.waitForSelector("tbody tr");

  // Comparison: four picks across two type filters, then remove one hidden
  // by the current filter and add a replacement.
  const typeFilter = page.getByLabel("Type filter", { exact: true });
  const picked = [];
  for (const [type, rows] of [
    ["FIRE", [0, 1]],
    ["WATER", [0, 1]],
  ]) {
    await typeFilter.selectOption(type);
    for (const i of rows) {
      await row(i).locator("input[type=checkbox]").check();
      picked.push(pretty(await nameOf(i)));
    }
  }
  const chips = () => page.locator(".compare-chips li span").allInnerTexts();
  assert.deepEqual(await chips(), picked, "chips in selection order");
  const extra = row(2).locator("input[type=checkbox]");
  assert(await extra.isEnabled(), "unselected boxes stay enabled at four");
  assert.equal(await extra.getAttribute("aria-describedby"), "compare-limit");
  await extra.focus();
  await page.keyboard.press("Space");
  assert(!(await extra.isChecked()));
  assert.match(
    await page.locator("#compare-limit").innerText(),
    /was not added\. Remove one to add another/,
  );
  assert.equal(
    await page.locator("#compare-limit").getAttribute("role"),
    "status",
  );
  await page
    .getByRole("button", { name: `Remove ${picked[0]} from comparison` })
    .click();
  await extra.check();
  const expected = [...picked.slice(1), pretty(await nameOf(2))];
  assert.deepEqual(await chips(), expected);
  const bar = await page.locator(".compare-bar").boundingBox();
  assert(
    bar.y >= 0 && bar.y + bar.height <= viewport.height,
    `${size}: comparison bar on screen`,
  );
  await page.getByRole("button", { name: /Compare Pokémon/ }).click();
  await page.waitForSelector(".comparison");
  assert.deepEqual(
    await page.locator(".comparison h3 button").allInnerTexts(),
    expected,
    `${size}: comparison order`,
  );
  await page.screenshot({ path: `.preview/comparison-${viewport.width}.png` });
  await close();
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  assert.equal(await page.locator(".compare-bar").count(), 0);
  await page
    .getByRole("button", { name: /^Clear all filters/ })
    .first()
    .click();

  // Speed sorting reorders rows; the stat itself is unchanged.
  await page.getByLabel("Remove sort 2", { exact: true }).click();
  await page
    .getByLabel("Sort priority 1", { exact: true })
    .selectOption({ label: "Speed" });
  assert.equal(
    await page.getByLabel("Sort priority 1", { exact: true }).inputValue(),
    "speed",
    "sort ID unchanged",
  );
  const fastest = Math.max(...data.pokemon.map((p) => p.stats[5]));
  const topName = await nameOf(0);
  const topMon = data.pokemon.find((p) => p.name.toUpperCase() === topName);
  assert.equal(topMon.stats[5], fastest);
  assert.equal(Number(await row(0).locator("td").nth(9).innerText()), fastest);

  // Expanded sections survive a link and Back.
  await row(0).locator("button.pokemon-name").click();
  await page.locator(".type-chart-notes summary").click();
  await page.locator("details.effect-group summary").click();
  await page.locator(".type-chart-notes").scrollIntoViewIfNeeded();
  await page
    .locator(".drawer-content section", { hasText: "Abilities" })
    .locator("button.text-link")
    .first()
    .click();
  await page.waitForFunction(
    () => !document.querySelector(".type-chart-notes"),
  );
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.locator(".type-chart-notes").waitFor();
  await page.waitForTimeout(100);
  assert(
    await page.locator(".type-chart-notes").evaluate((d) => d.open),
    "notes still open",
  );
  assert(
    await page.locator("details.effect-group").evaluate((d) => d.open),
    "neutral still open",
  );
  assert(await page.locator(".type-chart-notes summary").isVisible());
  const notes = await page.locator(".type-chart-notes").boundingBox();
  assert(
    notes.y < viewport.height && notes.y + notes.height > 0,
    "same section in view",
  );
  await close();
  await page.waitForSelector("tbody tr");

  // Zero matches in each catalog: a summary and a reset that works.
  for (const [name, label, item] of [
    ["Pokémon", "Filter Pokémon", "tbody tr"],
    ["Locations", "Filter locations", ".card-grid .entity-card"],
    ["Items", "Filter items", ".card-grid .entity-card"],
    ["Trainers", "Filter trainers", ".card-grid .entity-card"],
    ["Moves", "Filter moves", ".reference-table tbody tr"],
    ["Abilities", "Filter abilities", ".reference-ability-card"],
  ]) {
    await tab(name);
    await page.locator(item).first().waitFor();
    const all = await page.locator(item).count();
    await page.getByLabel(label, { exact: true }).fill("zzzq");
    const empty = page.locator(".no-matches");
    await empty.waitFor();
    assert.match(await empty.innerText(), /match this filter/);
    assert.equal(
      await empty.locator(".filter-summary li").innerText(),
      "Text “zzzq”",
    );
    await empty.getByRole("button", { name: "Clear all filters" }).click();
    assert.equal(await page.locator(item).count(), all, name + " reset");
    assert.equal(await page.locator(".no-matches").count(), 0);
  }

  // Missing run data reads differently and offers no reset.
  const sparse = { ...data, trainers: [] };
  await page.locator("input[type=file]").setInputFiles({
    name: "sparse.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(sparse)),
  });
  await page.waitForSelector("tbody tr");
  await tab("Trainers");
  const none = page.locator(".no-data");
  await none.waitFor();
  assert.match(
    await none.innerText(),
    /No trainer battles are recorded in this run's log/,
  );
  assert.equal(await none.getByRole("button").count(), 0);
  await page.close();
}
