// Navigation history, scroll/focus restoration and keyboard layering.
// Needs `npm run dev` and .preview/run.json (see reference-smoke.mjs).
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const h2 = () => page.locator(".drawer-content h2").first();
const title = async () => (await h2().innerText()).trim();
const until = async (fn, what) => {
  for (let i = 0; i < 50; i++) {
    if (await fn()) return;
    await page.waitForTimeout(50);
  }
  assert.fail("Timed out waiting for " + what);
};
const atTitle = (t) =>
  until(async () => (await h2().count()) && (await title()) === t, t);
const atCatalog = () =>
  until(
    async () => (await page.locator(".detail-page").count()) === 0,
    "catalog",
  );
const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
const tableTop = () =>
  page.evaluate(() =>
    Math.round(
      document.querySelector("[data-scroll-key=pokemon-table]").scrollTop,
    ),
  );
const focused = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el ? (el.dataset.pokemon ?? el.textContent.trim()) : "";
  });
const toolbar = (name) =>
  page.locator(".drawer-toolbar").getByRole("button", { name, exact: true });
const sideButton = (button) =>
  page.evaluate((button) => {
    for (const type of ["mousedown", "mouseup", "auxclick"])
      window.dispatchEvent(new MouseEvent(type, { button, cancelable: true }));
  }, button);
const near = (a, b, what) =>
  assert(Math.abs(a - b) <= 2, `${what}: expected ${b}, got ${a}`);

try {
  await page.goto("http://127.0.0.1:1420");
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  await page.waitForSelector("tbody tr");
  const startUrl = page.url();

  // First entry: Back never leaves the app.
  await page.keyboard.press("Alt+ArrowLeft");
  await sideButton(3);
  await page.waitForTimeout(200);
  assert.equal(page.url(), startUrl);
  assert.equal(await page.locator("tbody tr").count(), 505);

  // Scroll to row 161 and open it.
  const row = page.locator("tbody tr").nth(160).locator("button.pokemon-name");
  const rowName = await row.getAttribute("data-pokemon");
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120));
  const listY = await scrollY();
  const listTop = await tableTop();
  assert(listTop > 1000, "table scrolled to row 161");
  await row.click();
  const pokemonTitle = await (async () => {
    await page.waitForSelector(".drawer-content h2");
    return title();
  })();
  assert.equal(pokemonTitle.toUpperCase(), rowName.toUpperCase());
  assert.equal(await scrollY(), 0, "new detail starts at the top");

  // Follow a late TM move name.
  const tmSection = page.locator("section", {
    hasText: "TM / HM compatibility",
  });
  const moveLink = tmSection.locator(".move span button.text-link").last();
  const moveName = (await moveLink.innerText()).trim();
  await moveLink.scrollIntoViewIfNeeded();
  const detailY = await scrollY();
  assert(detailY > 300, "scrolled down the Pokémon page");
  // The toolbar stays reachable on long pages.
  assert((await toolbar("Back").boundingBox()).y >= -1);
  await moveLink.click();
  await atTitle(moveName);
  assert.equal(await scrollY(), 0, "new move starts at the top");

  // Back twice: exact positions and focus.
  await toolbar("Back").click();
  await atTitle(pokemonTitle);
  near(await scrollY(), detailY, "Pokémon page scroll");
  assert.equal(await focused(), moveName, "focus back on the move link");
  await page.keyboard.press("Alt+ArrowLeft");
  await atCatalog();
  near(await tableTop(), listTop, "table scroll");
  near(await scrollY(), listY, "list scroll");
  assert.equal(await focused(), rowName, "focus back on row 161");

  // Forward twice: mouse side button, then Alt+Right.
  await sideButton(4);
  await atTitle(pokemonTitle);
  near(await scrollY(), detailY, "Pokémon page scroll after Forward");
  await page.keyboard.press("Alt+ArrowRight");
  await atTitle(moveName);
  assert.equal(await scrollY(), 0);
  assert(await toolbar("Forward").isDisabled());

  // A side button press takes one step, not two.
  await sideButton(3);
  await atTitle(pokemonTitle);
  await page.waitForTimeout(300);
  assert.equal(await title(), pokemonTitle);

  // Choosing another link after Back clears Forward.
  assert(await toolbar("Forward").isEnabled());
  await page
    .locator(".drawer-content section", { hasText: "Abilities" })
    .locator("button.text-link")
    .first()
    .click();
  await page.waitForTimeout(100);
  assert(await toolbar("Forward").isDisabled(), "Forward cleared");

  // Close returns directly to the originating catalog, at its position.
  await toolbar("Close details").click();
  await atCatalog();
  near(await tableTop(), listTop, "table scroll after Close");

  // Comparison → ability → Back keeps the same members and order.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => {
    document.querySelector("[data-scroll-key=pokemon-table]").scrollTop = 0;
  });
  const picks = [4, 1, 7];
  const names = [];
  for (const i of picks) {
    const r = page.locator("tbody tr").nth(i);
    names.push(
      await r.locator("button.pokemon-name").getAttribute("data-pokemon"),
    );
    await r.locator("input[type=checkbox]").check();
  }
  await page.getByRole("button", { name: /Compare Pokémon/ }).click();
  await atTitle("Build your shortlist.");
  const members = () =>
    page
      .locator(".comparison h3 button")
      .evaluateAll((b) => b.map((x) => x.dataset.pokemon));
  assert.deepEqual(await members(), names, "selection order");
  await page.locator(".comparison .chips button").first().click();
  await until(
    async () => (await title()) !== "Build your shortlist.",
    "ability",
  );
  await toolbar("Back").click();
  await atTitle("Build your shortlist.");
  assert.deepEqual(await members(), names, "same members after Back");
  await toolbar("Close details").click();
  await atCatalog();

  // Escape closes only the context menu, then the detail.
  await page.locator("tbody tr").first().locator("button.pokemon-name").click();
  await page.waitForSelector(".drawer-content h2");
  const detailTitle = await title();
  await page.locator(".detail-hero").click({ button: "right" });
  await page.waitForSelector(".pokemon-context-menu");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".pokemon-context-menu").count(), 0);
  assert.equal(await title(), detailTitle, "details remain");

  // Ctrl+K opens search over details; Escape restores focus; a result can be
  // followed and Back returns to the same Pokémon.
  const save = page.locator(".save-actions button").first();
  await save.focus();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search everything");
  await until(
    () => input.evaluate((el) => el === document.activeElement),
    "search focus",
  );
  await page.keyboard.press("Escape");
  assert.equal(await input.count(), 0, "search panel closed");
  assert.equal(
    await title(),
    detailTitle,
    "details remain after closing search",
  );
  assert(
    await save.evaluate((el) => el === document.activeElement),
    "focus restored",
  );
  await page.keyboard.press("Control+k");
  await input.fill("Tackle");
  await page.screenshot({ path: ".preview/search-over-details.png" });
  await page
    .locator(".search-results")
    .getByRole("option", { name: "Tackle", exact: true })
    .click();
  await atTitle("Tackle");
  await toolbar("Back").click();
  await atTitle(detailTitle);
  await page.keyboard.press("Escape");
  await atCatalog();

  assert.equal(
    await input.inputValue(),
    "",
    "detail lookup must not filter catalog",
  );
  assert.equal(await page.locator("tbody tr").count(), 505);
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /Trainers/ })
    .click();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const beforeLookup = await scrollY();
  await page.keyboard.press("Control+k");
  await input.fill("Bulbasaur");
  const box = await input.boundingBox();
  assert(
    box && box.y > 0 && box.y < 940,
    "shortcut is visible even on a long page",
  );
  await page.keyboard.press("Escape");
  assert.equal(await scrollY(), beforeLookup);
  assert.equal(await input.inputValue(), "");
  await page.keyboard.press("Alt+ArrowLeft");
  await page.waitForSelector("tbody tr button.pokemon-name");

  // Sidebar visits are history entries too.
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Moves/ })
    .click();
  await page.waitForSelector(".reference-table");
  await page.keyboard.press("Alt+ArrowLeft");
  await page.waitForSelector("tbody tr button.pokemon-name");
  assert.equal(await page.locator(".reference-table").count(), 0);

  assert.deepEqual(errors, []);
  console.log(
    "PASS: row 161 → Pokémon → late TM move, Back ×2 / Forward ×2 with exact scroll and focus, side buttons, Forward cleared, Close to origin, comparison order, Escape layering, Ctrl+K over details, sidebar history; no browser errors.",
  );
} finally {
  await browser.close();
}
