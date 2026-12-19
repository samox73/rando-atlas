// Run against npm run dev. Two real browser pages share the report, with
// only the window management and emulator commands replaced by a fake bridge.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 940 },
});
const errors = [];
context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
const page = await context.newPage();
const url = "http://127.0.0.1:1420/";
await context.addInitScript(() => {
  window.isTauri = true;
  window.species = 1;
  window.player = 94;
  window.hp = 87;
  window.pp = 8;
  const battler = (species, own) => ({
    species,
    form: 0,
    level: own ? 34 : 30,
    hp: own ? window.hp : 110,
    stats: own ? [106, 52, 48, 112, 73, 98] : [128, 109, 82, 76, 85, 67],
    stages: own ? [0, 0, 0, 1, 0, 0] : [0, 0, 0, 0, 0, 0],
    types: own ? [7, 3] : species === 7 ? [11, 11] : [13, 13],
    moves: own ? [58, 247, 85, 95] : [84, 98, 86, 362],
    pp: [window.pp, 12, 10, 6],
    ivs: [31, 31, 31, 31, 31, 31],
    ability: own ? 26 : 9,
    item: own ? 216 : 0,
    status: 0,
  });
  window.reads = 0;
  window.__TAURI_INTERNALS__ = {
    transformCallback: () => 1,
    invoke: async (cmd, args) => {
      if (cmd === "read_foe") {
        window.reads++;
        return window.species
          ? {
              state: "in-battle",
              game: "HeartGold",
              species: window.species,
              form: 0,
              level: 30,
              battle: window.player
                ? {
                    player: battler(window.player, true),
                    opponent: battler(window.species, false),
                    ...(window.doubles && {
                      ally: {
                        ...battler(6, true),
                        hp: 83,
                        types: [10, 2],
                        moves: [89, 53, 0, 0],
                      },
                      opponent2: {
                        ...battler(window.second || 25, false),
                        ability: 37,
                        level: 29,
                        hp: window.secondHP ?? 45,
                        moves: [85, 57, 0, 0],
                      },
                    }),
                  }
                : undefined,
            }
          : { state: "not-in-battle", game: "HeartGold" };
      }
      if (cmd === "watcher_window") {
        window.action = args.action;
        window.instance = args.instance;
      }
      return 1;
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
});
const select = page.getByLabel("Opponent display");
const dock = page.locator(".foe-panel");
const switchTo = (species) =>
  page.evaluate((n) => (window.species = n), species);
const waitFoe = (p, name) =>
  p
    .locator(".foe-report h2")
    .filter({ hasText: name })
    .waitFor({ timeout: 6000 });
const detail = page.locator(".drawer-content h2");
try {
  page.setDefaultTimeout(6000);
  await page.goto(url);
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  const first = page.locator("tbody tr").first();
  const savedName = await first.getAttribute("data-pokemon");
  await first.locator(".quick-actions button").last().click();
  await page.locator(".opponent-scanner > summary").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await waitFoe(page, "Bulbasaur");
  await page.screenshot({ path: ".preview/watcher-dock.png" });
  await dock.getByText("Open in Atlas").click();
  await detail.waitFor();
  await page.locator(".drawer-toolbar").getByText("Back").click();
  await page.locator("nav button").filter({ hasText: "Moves" }).click();
  await switchTo(4);
  await waitFoe(page, "Charmander");
  await page.locator(".reference-table").waitFor();
  assert.equal(await detail.count(), 0);
  await page.getByLabel("Hide opponent panel").click();
  await dock.waitFor({ state: "detached" });
  await switchTo(7);
  await page.locator(".foe-name").filter({ hasText: "Squirtle" }).waitFor();
  await waitFoe(page, "Squirtle");
  await select.selectOption("sidebar");
  await dock.waitFor({ state: "detached" });
  await select.selectOption("panel");
  await page.getByLabel("Pop out opponent").click();
  await page.waitForFunction(() => window.action === "open");
  const companion = await context.newPage();
  await companion.setViewportSize({ width: 356, height: 720 });
  await companion.goto(
    url + "index.html#opponent-" + (await page.evaluate(() => window.instance)),
  );
  await waitFoe(companion, "Squirtle");
  await waitFoe(companion, "Gengar");
  const defenses = companion.locator(".battle-defense");
  assert.equal(await defenses.count(), 2);
  assert.match(await defenses.first().innerText(), /Psychic/);
  assert.match(await defenses.last().innerText(), /Electric/);
  assert.match(
    await companion.locator(".battle-health").first().innerText(),
    /87 \/ 106/,
  );
  assert.equal(
    await companion
      .locator(".battle-view")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await companion.setViewportSize({ width: 748, height: 840 });
  await companion
    .locator(".battle-id img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  await companion.screenshot({ path: ".preview/battle-assistant.png" });
  const rows = companion.locator(".versus-stat");
  const selected = companion.locator(".stat-highlight");
  assert.equal(await rows.nth(1).locator("strong").innerText(), "-57");
  assert.equal(await rows.nth(3).locator("strong").innerText(), "+92");
  assert.equal(await rows.nth(3).locator(".gain").count(), 1);
  await companion.getByText("Ice Beam", { exact: true }).hover();
  assert.equal(await selected.count(), 2);
  assert.equal(
    await rows.nth(3).locator("div:first-of-type.stat-highlight").count(),
    1,
  );
  assert.equal(
    await rows.nth(4).locator("div:last-of-type.stat-highlight").count(),
    1,
  );
  await companion.screenshot({ path: ".preview/battle-matchup.png" });
  await companion.getByText("Hypnosis", { exact: true }).hover();
  assert.equal(await selected.count(), 0);
  await companion.mouse.move(0, 0);
  await companion.getByLabel("Compare party member").selectOption(savedName);
  await companion.getByText("Randomized base stats", { exact: true }).waitFor();
  await companion.getByText("Return to active").click();
  assert.match(await defenses.first().innerText(), /Levitate/);
  await companion.getByLabel("Base stats", { exact: true }).check();
  await companion.getByText("Randomized base stats", { exact: true }).waitFor();
  await companion.getByLabel("Base stats", { exact: true }).uncheck();
  assert.equal(await companion.getByText("Foe moves · live").count(), 0);
  const reveal = companion.getByLabel("Reveal foe moves, item & ability");
  assert.equal(await reveal.isChecked(), false);
  await reveal.check();
  await companion.reload();
  await waitFoe(companion, "Gengar");
  assert.equal(await reveal.isChecked(), true);
  await reveal.uncheck();
  await companion.reload();
  await waitFoe(companion, "Gengar");
  assert.equal(await reveal.isChecked(), false);
  await reveal.check();
  await companion.getByText("Quick Attack", { exact: true }).focus();
  assert.equal(
    await rows.nth(1).locator("div:last-of-type.stat-highlight").count(),
    1,
  );
  assert.equal(
    await rows.nth(2).locator("div:first-of-type.stat-highlight").count(),
    1,
  );
  const estimates = companion.getByLabel("Estimate damage per hit");
  assert.equal(await estimates.isChecked(), false);
  await estimates.check();
  await companion.reload();
  await waitFoe(companion, "Gengar");
  assert.equal(await estimates.isChecked(), true);
  await companion.locator(".battle-roll").first().waitFor();
  const brine = companion.locator(".battle-move").filter({ hasText: "Brine" });
  assert.equal(await brine.locator(".battle-roll").count(), 1);
  assert.doesNotMatch(await brine.innerText(), /130 BP/);
  await page.evaluate(() => (window.hp = 22));
  await brine.getByText(/65 → 130 BP/).waitFor({ timeout: 5000 });
  await companion
    .locator('[data-ko="incoming-normal"]')
    .first()
    .waitFor({ timeout: 5000 });
  await companion.locator(".battle-view").evaluate((el) => (el.scrollTop = 0));
  await companion.screenshot({ path: ".preview/battle-ko.png" });
  for (const kind of [
    "incoming-normal",
    "incoming-critical",
    "outgoing-normal",
    "outgoing-critical",
  ]) {
    assert.ok(
      await companion.locator('[data-ko="' + kind + '"]').count(),
      kind,
    );
  }
  await page.evaluate(() => (window.doubles = true));
  const field = companion.locator(".battle-field");
  await field.getByText(/Charizard/).click();
  await field.getByText(/Pikachu/).click();
  await waitFoe(companion, "Charizard");
  await waitFoe(companion, "Pikachu");
  assert.equal(await field.locator("button").count(), 4);
  assert.match(
    await companion.locator(".battle-health").first().innerText(),
    /83 \/ 106/,
  );
  assert.match(
    await companion.locator(".battle-health").last().innerText(),
    /45 \/ 128/,
  );
  assert.match(
    await companion.locator(".battle-moves").first().innerText(),
    /Both foes · Ally 0×/,
  );
  await companion
    .locator(".battle-id img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  await companion.screenshot({ path: ".preview/battle-doubles.png" });
  await companion.setViewportSize({ width: 356, height: 720 });
  assert.equal(
    await companion
      .locator(".battle-view")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await companion.setViewportSize({ width: 748, height: 840 });
  await field.getByText(/Gengar/).click();
  await waitFoe(companion, "Gengar");
  await waitFoe(companion, "Pikachu");
  await field.getByText(/Charizard/).click();
  const foeAttack = rows.nth(1).locator("b").last();
  assert.equal(await foeAttack.innerText(), "218");
  await reveal.uncheck();
  assert.equal(await foeAttack.innerText(), "109");
  assert.equal(await companion.locator(".battle-roll").count(), 0);
  await reveal.check();
  assert.equal(await foeAttack.innerText(), "218");
  await page.evaluate(() => (window.secondHP = 0));
  await waitFoe(companion, "Squirtle");
  await waitFoe(companion, "Charizard");
  await page.evaluate(() => {
    window.second = 1;
    window.secondHP = 55;
  });
  await field.getByText(/Bulbasaur/).click();
  await waitFoe(companion, "Bulbasaur");
  await page.evaluate(() => (window.doubles = false));
  await field.waitFor({ state: "detached" });
  await waitFoe(companion, "Gengar");
  await waitFoe(companion, "Squirtle");
  await estimates.uncheck();
  assert.equal(await companion.locator("[data-ko]").count(), 0);
  await companion.reload();
  await waitFoe(companion, "Gengar");
  assert.equal(await estimates.isChecked(), false);
  await estimates.check();
  await page.evaluate(() => {
    window.hp = 0;
    window.pp = 7;
  });
  await companion.getByText("Fainted", { exact: true }).first().waitFor();
  await companion.locator(".battle-moves").first().getByText(/7 PP/).waitFor();
  await page.evaluate(() => {
    window.player = 6;
    window.hp = 101;
  });
  await waitFoe(companion, "Charizard");
  await page.evaluate(() => (window.player = 0));
  await companion.getByText(/Active Pokémon unavailable/).waitFor();
  assert.equal(await companion.locator(".battle-stats").count(), 0);
  await page.evaluate(() => (window.player = 94));
  await waitFoe(companion, "Gengar");
  await switchTo(25);
  await waitFoe(companion, "Pikachu");
  assert.equal(await companion.evaluate(() => window.reads), 0);
  await companion.getByLabel("Always on top").click();
  await companion.waitForFunction(() => window.action === "pin");
  await companion.getByRole("button", { name: "Compact", exact: true }).click();
  await companion.getByText("Open in Atlas").click();
  await detail.filter({ hasText: "Pikachu" }).waitFor();
  await companion.getByText("Dock").click();
  await page.waitForFunction(() => window.action === "close");
  await companion.close();
  await waitFoe(page, "Pikachu");
  await switchTo(0);
  await dock.waitFor({ state: "detached" });
  await select.selectOption("overview");
  await switchTo(1);
  await detail.filter({ hasText: "Bulbasaur" }).waitFor();
  await page.locator("nav button").filter({ hasText: "Party" }).click();
  await page.waitForTimeout(1200);
  assert.equal(
    await detail.count(),
    0,
    "repeated readings should not interrupt navigation",
  );
  await switchTo(4);
  await detail.filter({ hasText: "Charmander" }).waitFor();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await select.waitFor({ state: "detached" });
  const reads = await page.evaluate(() => window.reads);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.reads), reads);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: persistent detection, sidebar, dock, live comparison, weaknesses on both sides, party preview, HP and PP updates, switches, partial reads, compact view, battle end, overview and stop",
  );
} finally {
  await browser.close();
}
