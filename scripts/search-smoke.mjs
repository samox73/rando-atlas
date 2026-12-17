// Global lookup vs catalog filters, keyboard search, and catalog layout.
// Needs `npm run dev` and .preview/run.json (see reference-smoke.mjs).
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const data = JSON.parse(await fs.readFile(".preview/run.json", "utf8"));
const browser = await chromium.launch({ headless: true });
const errors = [];

async function load(viewport, deviceScaleFactor = 1) {
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:1420");
  await page.evaluate(() => localStorage.removeItem("atlas-density"));
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  await page.waitForSelector("tbody tr");
  return page;
}
const tab = (page, name) =>
  page
    .locator(".sidebar nav button")
    .filter({ hasText: new RegExp("^" + name) })
    .click();
/** Rows wholly visible below the sticky header, inside the window. */
const completeRows = (page) =>
  page.evaluate(() => {
    const scroll = document
      .querySelector("[data-scroll-key=pokemon-table]")
      .getBoundingClientRect();
    const head = document.querySelector("thead").getBoundingClientRect();
    const bottom = Math.min(scroll.bottom, innerHeight);
    return [...document.querySelectorAll("tbody tr")].filter((r) => {
      const b = r.getBoundingClientRect();
      return b.top >= head.bottom - 1 && b.bottom <= bottom + 1;
    }).length;
  });
const overlaps = (a, b) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

try {
  // 960 × 640: compact header, collapsed stat filters, four complete rows,
  // one vertical scroll area.
  let page = await load({ width: 960, height: 640 });
  assert(await page.getByRole("button", { name: /Stat filters/ }).isVisible());
  assert.equal(
    await page
      .getByRole("button", { name: /Stat filters/ })
      .getAttribute("aria-expanded"),
    "false",
    "stat filters start collapsed on a short window",
  );
  const rows960 = await completeRows(page);
  assert(rows960 >= 4, `960×640: ${rows960} complete rows`);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollHeight - innerHeight,
    ),
    0,
    "the page itself does not scroll; the table does",
  );
  // Labels stay readable: type labels 11–12px, headers about 12px.
  const sizes = await page.evaluate(() => ({
    type: parseFloat(
      getComputedStyle(document.querySelector("tbody .type")).fontSize,
    ),
    th: parseFloat(getComputedStyle(document.querySelector("th")).fontSize),
  }));
  assert(sizes.type >= 11 && sizes.type <= 12, "type label " + sizes.type);
  assert(sizes.th >= 12, "table header " + sizes.th);
  // Sticky header after scrolling the table.
  await page.evaluate(() => {
    document.querySelector("[data-scroll-key=pokemon-table]").scrollTop = 2000;
  });
  const headTop = await page
    .locator("thead")
    .evaluate((h) => h.getBoundingClientRect().top);
  const scrollTop = await page
    .locator("[data-scroll-key=pokemon-table]")
    .evaluate((s) => s.getBoundingClientRect().top);
  assert(Math.abs(headTop - scrollTop) <= 1, "column headings stay visible");
  // Compact density shows more rows and is remembered.
  await page.getByRole("button", { name: "Compact rows" }).click();
  await page.evaluate(() => {
    document.querySelector("[data-scroll-key=pokemon-table]").scrollTop = 0;
  });
  const compactRows = await completeRows(page);
  assert(compactRows > rows960, `compact ${compactRows} > ${rows960}`);
  await page.screenshot({ path: ".preview/catalog-960.png" });
  const scroll = (selector) =>
    page.locator(selector).evaluate((el) => [el.scrollLeft, el.scrollTop]);
  const pokeFilter = page.locator(".filter-text input");
  await pokeFilter.fill("fire");
  assert.deepEqual(
    await scroll(".table-scroll"),
    [0, 0],
    "filters start at the first result",
  );
  await pokeFilter.fill("");
  await page.locator(".table-scroll").evaluate((el) => (el.scrollTop = 3200));
  await page.locator("thead button").last().click();
  assert.equal(
    (await scroll(".table-scroll"))[1],
    0,
    "sorting reveals the highest ranked row",
  );
  await tab(page, "Moves");
  const ref = ".reference-table-wrap";
  await page.locator(ref).evaluate((el) => el.scrollTo(100, 3000));
  const offsets = await scroll(ref);
  assert(offsets[0] > 0 && offsets[1] > 0);
  await tab(page, "Party");
  await page.keyboard.press("Alt+ArrowLeft");
  await page.locator(ref).waitFor();
  assert.deepEqual(
    await scroll(ref),
    offsets,
    "restore both axes on a narrow screen",
  );
  await page.getByLabel("Filter moves").fill("a");
  assert.deepEqual(await scroll(ref), [0, 0]);
  await page.close();

  // 1440 × 940 at 125% zoom (a 1152 × 752 CSS viewport): dual types, long
  // names, sorting controls and the comparison bar do not overlap.
  page = await load({ width: 1152, height: 752 }, 1.25);
  for (const i of [0, 1, 2])
    await page.locator("tbody input[type=checkbox]").nth(i).check();
  const bar = await page.locator(".compare-bar").boundingBox();
  assert(bar && bar.y + bar.height <= 752, "comparison bar is on screen");
  const table = await page.locator(".table-scroll").boundingBox();
  assert(!overlaps(bar, table), "comparison bar does not cover rows");
  const sort = await page.locator(".sort-bar").boundingBox();
  assert(!overlaps(sort, table) && sort.y >= 0, "sorting controls reachable");
  const longest = [...data.pokemon].sort(
    (a, b) => b.name.length - a.name.length,
  )[0];
  await page.getByLabel("Filter Pokémon", { exact: true }).fill(longest.name);
  const row = page.locator("tbody tr").first();
  const name = await row.locator(".pokemon-name").boundingBox();
  const types = await row.locator(".badges").boundingBox();
  assert(!overlaps(name, types), "long name and types do not overlap");
  await page.getByLabel("Filter Pokémon", { exact: true }).fill("");
  const dual = page
    .locator("tbody tr", { has: page.locator(".badges .type:nth-child(2)") })
    .first();
  const [t1, t2] = await Promise.all([
    dual.locator(".type").nth(0).boundingBox(),
    dual.locator(".type").nth(1).boundingBox(),
  ]);
  assert(!overlaps(t1, t2), "dual types sit side by side");
  await page.screenshot({ path: ".preview/catalog-1440-zoom125.png" });
  await page.close();

  page = await load({ width: 1440, height: 940 });
  const lookup = page.getByLabel("Search everything");
  await lookup.fill("Surf");
  await page.keyboard.press("Enter");
  await page.locator(".drawer-content h2").waitFor();
  assert.equal(
    await page.locator(".drawer-content h2").first().innerText(),
    "Surf",
    "an exact move name outranks a machine that teaches it",
  );
  await page.keyboard.press("Escape");
  await lookup.waitFor();
  await lookup.fill("route");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  assert.equal(
    await page.locator(".search-results").count(),
    0,
    "Tab out dismisses the list",
  );
  assert(
    await page
      .locator(".filter-text input")
      .evaluate((el) => el === document.activeElement),
  );
  await lookup.fill("route");
  await page.locator(".search-more").first().click();
  await page.locator(".search-results").evaluate((el) => (el.scrollTop = 800));
  await lookup.fill("a");
  assert.equal(
    (await scroll(".search-results"))[1],
    0,
    "new lookup starts at first group",
  );
  await page.keyboard.press("Escape");

  // "route": reach all 48 locations by keyboard.
  const routes = data.encounters
    .map((e) => e.location)
    .concat(data.shops.map((s) => s.location))
    .filter((l, i, all) => all.indexOf(l) === i && /route/i.test(l));
  assert.equal(routes.length, 48);
  await lookup.fill("route");
  const active = () =>
    page.evaluate(() => {
      const id = document
        .querySelector("[aria-label='Search everything']")
        .getAttribute("aria-activedescendant");
      const el = id && document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const box = document
        .querySelector(".search-results")
        .getBoundingClientRect();
      return {
        text: el.textContent.trim(),
        selected: el.getAttribute("aria-selected"),
        visible: r.top >= box.top - 1 && r.bottom <= box.bottom + 1,
      };
    });
  assert.equal(
    await page
      .locator(".search-results [role=option]")
      .filter({ hasText: /^Route/ })
      .count(),
    5,
    "first five per group",
  );
  const seen = new Set();
  for (let i = 0; i < 200 && seen.size < 48; i++) {
    await page.keyboard.press("ArrowDown");
    const a = await active();
    assert(
      a && a.selected === "true" && a.visible,
      "active option is announced and visible",
    );
    if (a.text === "View all 48 Locations") await page.keyboard.press("Enter");
    else if (/^Route/.test(a.text)) seen.add(a.text);
  }
  assert.deepEqual([...seen].sort(), [...routes].sort(), "all 48 by keyboard");
  await page.keyboard.press("Enter");
  await page.locator(".drawer-content h2").waitFor();
  assert(routes.includes(await page.locator(".drawer-content h2").innerText()));
  await page.keyboard.press("Escape");
  await page.waitForSelector("tbody tr");
  // Escape closes the panel; an outside click dismisses it too.
  await lookup.fill("rattata");
  await page.waitForSelector(".search-results");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".search-results").count(), 0);
  await lookup.fill("rattata");
  await page.locator(".table-heading").click();
  assert.equal(
    await page.locator(".search-results").count(),
    0,
    "outside click",
  );
  assert.equal(
    await page.locator("tbody tr").count(),
    505,
    "lookup never filters",
  );
  await lookup.fill("");

  // No query leakage between Moves, Pokémon and Party; each keeps its own.
  await tab(page, "Moves");
  await page.getByLabel("Filter moves", { exact: true }).fill("fire");
  await page.getByLabel("Move type", { exact: true }).selectOption("Fire");
  const fireMoves = await page.locator(".reference-table tbody tr").count();
  assert(fireMoves > 0 && fireMoves < 30);
  await tab(page, "Pokémon");
  assert.equal(
    await page.getByLabel("Filter Pokémon", { exact: true }).inputValue(),
    "",
  );
  assert.equal(await page.locator("tbody tr").count(), 505);
  assert.equal(
    await page.getByRole("button", { name: /Clear all filters/ }).count(),
    0,
  );
  await tab(page, "Party");
  assert.equal(
    await page
      .getByRole("button", { name: /Show filtered|Clear all filters/ })
      .count(),
    0,
    "no filter actions on Party",
  );
  assert.equal(await page.locator(".filter-bar").count(), 0);
  await tab(page, "Run journal");
  assert.equal(
    await page.locator(".filter-bar").count(),
    0,
    "no filter actions on the journal",
  );
  await tab(page, "Moves");
  assert.equal(
    await page.getByLabel("Filter moves", { exact: true }).inputValue(),
    "fire",
  );
  assert.equal(
    await page.getByLabel("Move type", { exact: true }).inputValue(),
    "Fire",
  );
  assert.equal(
    await page.locator(".reference-table tbody tr").count(),
    fireMoves,
  );
  await page.getByRole("button", { name: /Clear all filters/ }).click();
  assert.equal(await page.locator(".reference-table tbody tr").count(), 467);

  // Find a Pokémon by a TM-only move, then clear and recover the full list.
  const machines = new Map(
    data.items.filter((i) => i.move_name).map((i) => [i.name, i.move_name]),
  );
  const levelEgg = new Set(
    data.pokemon.flatMap((p) => p.moves.map((m) => m.name.toLowerCase())),
  );
  const words = [
    ...new Set([
      ...levelEgg,
      ...[...machines.values()].map((m) => m.toLowerCase()),
      ...data.pokemon.flatMap((p) =>
        [p.name, ...p.abilities].map((s) => s.toLowerCase()),
      ),
    ]),
  ];
  const [machine, tmMove] = [...machines].find(
    ([name, move]) =>
      !levelEgg.has(move.toLowerCase()) &&
      data.pokemon.some((p) => p.machines.includes(name)) &&
      !words.some(
        (w) => w !== move.toLowerCase() && w.includes(move.toLowerCase()),
      ),
  );
  const learners = data.pokemon.filter((p) => p.machines.includes(machine));
  await tab(page, "Pokémon");
  await page.getByLabel("Filter Pokémon", { exact: true }).fill(tmMove);
  assert.equal(
    await page.locator("tbody tr").count(),
    learners.length,
    `${tmMove} (${machine}) learners`,
  );
  assert.match(
    await page.locator("tbody .match-hint").first().innerText(),
    new RegExp(machine),
  );
  await page.getByLabel("Move source", { exact: true }).selectOption("level");
  assert.equal(
    await page.locator("tbody tr").count(),
    0,
    "not a level-up move",
  );
  await page.getByLabel("Move source", { exact: true }).selectOption("machine");
  assert.equal(await page.locator("tbody tr").count(), learners.length);
  await page
    .getByLabel("Type filter", { exact: true })
    .selectOption(learners[0].types[0]);
  const statToggle = page.getByRole("button", { name: /Stat filters/ });
  if ((await statToggle.getAttribute("aria-expanded")) !== "true")
    await statToggle.click();
  await page.getByLabel("HP minimum", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Reset stat bounds" }).click();
  assert.equal(
    await page.getByLabel("HP minimum", { exact: true }).inputValue(),
    "",
    "reset is limited to stat bounds",
  );
  assert.equal(
    await page.getByLabel("Type filter", { exact: true }).inputValue(),
    learners[0].types[0],
  );
  await page.getByLabel("HP minimum", { exact: true }).fill("1");
  const sortBefore = await page
    .locator(".sort-chip select")
    .evaluateAll((s) => s.map((x) => x.value));
  await page.getByRole("button", { name: "Clear all filters 4" }).click();
  assert.equal(
    await page.locator("tbody tr").count(),
    505,
    "full list recovered",
  );
  assert.equal(
    await page.getByLabel("Move source", { exact: true }).inputValue(),
    "",
  );
  assert.deepEqual(
    await page
      .locator(".sort-chip select")
      .evaluateAll((s) => s.map((x) => x.value)),
    sortBefore,
    "sorting is kept",
  );

  // A new run resets every tab's filters.
  await tab(page, "Locations");
  await page.getByLabel("Filter locations", { exact: true }).fill("route");
  assert.equal(await page.locator(".card-grid .entity-card").count(), 48);
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  await tab(page, "Locations");
  assert.equal(
    await page.getByLabel("Filter locations", { exact: true }).inputValue(),
    "",
  );

  assert.deepEqual(errors, []);
  console.log(
    `PASS: 960×640 shows ${rows960} complete rows (${compactRows} compact) with one scroll area and sticky headings; 125% zoom keeps types, names, sorting and the comparison bar clear; "route" reaches all 48 locations by keyboard; no query leakage between Moves, Pokémon and Party; TM-only ${tmMove} found and cleared with sorting kept; no browser errors.`,
  );
} finally {
  await browser.close();
}
