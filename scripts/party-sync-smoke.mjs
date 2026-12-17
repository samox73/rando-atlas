// Party sync against a mocked desktop bridge: delayed, repeated, incomplete
// and disconnected reads must never overwrite hand edits.
// Needs `npm run dev` and .preview/run.json. The real DeSmuME check is manual.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const data = JSON.parse(await fs.readFile(".preview/run.json", "utf8"));
const [a, b, c] = data.pokemon.filter(
  (p) => p.id <= 493 && !p.name.includes("-"),
);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.addInitScript(() => {
  window.isTauri = true;
  window.__mock = { reading: { state: "no-emulator" }, delay: 0, reads: 0 };
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd) => {
      if (cmd !== "read_party") return { state: "no-emulator" };
      window.__mock.reads++;
      const { reading, delay } = window.__mock;
      await new Promise((r) => setTimeout(r, delay));
      if (reading === "error") throw "access denied";
      return structuredClone(reading);
    },
  };
});
const mon = (p, moves) => ({
  species: p.id,
  form: 0,
  level: 9,
  moves,
  ivs: [0, 0, 0, 0, 0, 0],
});
const party = (...members) => ({
  state: "party",
  game: "HeartGold (US)",
  count: members.length,
  members,
});
const setMock = (patch) =>
  page.evaluate((patch) => Object.assign(window.__mock, patch), patch);
const members = () =>
  page
    .locator(".party-member .party-sprite")
    .evaluateAll((x) => x.map((e) => e.dataset.pokemon));
const firstMove = () =>
  page.locator(".party-member").first().locator(".move-slot input").first();
const state = () =>
  page.locator("[data-sync-state]").getAttribute("data-sync-state");
const status = () => page.locator(".party-sync [role=status]").innerText();
const until = async (fn, what, ms = 8000) => {
  for (let t = 0; t < ms; t += 100) {
    if (await fn()) return;
    await page.waitForTimeout(100);
  }
  assert.fail("Timed out waiting for " + what);
};
const openParty = () =>
  page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Party/ })
    .click();

try {
  await page.goto("http://127.0.0.1:1420");
  await page.locator("input[type=file]").setInputFiles(".preview/run.json");
  await page.waitForSelector("tbody tr");
  const live = party(mon(a, [33, 0, 0, 0]), mon(b, [52, 0, 0, 0]));
  await setMock({ reading: live });
  await openParty();
  await until(async () => (await members()).length === 2, "live party");
  assert.equal(await state(), "live");
  assert.match(await status(), /Last successful read \d/);

  // Repeated identical readings change nothing.
  await page.waitForTimeout(3300);
  assert.deepEqual(await members(), [a.name, b.name]);

  // Edit a move and remove a member while a delayed read is pending.
  await setMock({
    delay: 2500,
    reading: party(
      mon(a, [33, 0, 0, 0]),
      mon(b, [52, 0, 0, 0]),
      mon(c, [33, 0, 0, 0]),
    ),
  });
  const before = await page.evaluate(() => window.__mock.reads);
  await page.getByRole("button", { name: "Read from DeSmuME" }).click();
  await until(
    async () => (await page.evaluate(() => window.__mock.reads)) > before,
    "pending read",
  );
  await firstMove().fill("Swords Dance");
  await page
    .getByRole("button", { name: `Remove ${b.name} from party` })
    .click();
  assert.equal(await state(), "paused");
  await setMock({ delay: 0 });
  // Several polling intervals pass.
  await page.waitForTimeout(7500);
  assert.deepEqual(await members(), [a.name]);
  assert.equal(await firstMove().inputValue(), "Swords Dance");
  // Reopening Party keeps the edits and the pause.
  await page
    .locator(".sidebar nav button")
    .filter({ hasText: /^Pokémon/ })
    .click();
  await openParty();
  await page.waitForSelector("[data-sync-state]");
  assert.equal(await state(), "paused");
  assert.deepEqual(await members(), [a.name]);
  assert.equal(await firstMove().inputValue(), "Swords Dance");

  // Preview, resume and restore.
  await until(
    async () => (await page.locator(".party-diff li").count()) > 0,
    "preview",
  );
  const preview = await page.locator(".party-diff").innerText();
  assert.match(preview, new RegExp(`${b.name} joins`));
  assert.match(preview, new RegExp(`${c.name} joins`));
  assert.match(preview, /Swords Dance → Tackle/);
  await page.screenshot({ path: ".preview/party-sync-paused.png" });
  await page.getByRole("button", { name: /Resume sync/ }).click();
  assert.equal(await state(), "live");
  assert.deepEqual(await members(), [a.name, b.name, c.name]);
  await page.getByRole("button", { name: "Restore edited party" }).click();
  assert.equal(await state(), "paused");
  assert.deepEqual(await members(), [a.name]);
  assert.equal(await firstMove().inputValue(), "Swords Dance");

  // Moves saved for a benched member must survive a resume/restore too.
  await page
    .getByRole("button", { name: "Remove " + a.name + " from party" })
    .click();
  await page.getByRole("button", { name: /Resume sync/ }).click();
  await page.getByRole("button", { name: "Restore edited party" }).click();
  const stored = await page.evaluate(
    (n) =>
      JSON.parse(
        localStorage.getItem(
          Object.keys(localStorage).find((k) => k.startsWith("atlas-saved-v1")),
        ),
      ).moves[n],
    a.name,
  );
  assert.equal(stored[0], "Swords Dance");
  // Incomplete, failed and disconnected reads keep the live party.
  await page.getByRole("button", { name: /Resume sync/ }).click();
  for (const [reading, message] of [
    [{ ...party(mon(a, [33, 0, 0, 0])), count: 3 }, /only 1 of 3/],
    ["error", /Could not read DeSmuME/],
    [{ state: "no-emulator" }, /not running/],
  ]) {
    await setMock({ reading });
    await until(async () => message.test(await status()), String(message));
    assert.deepEqual(await members(), [a.name, b.name, c.name]);
    assert.equal(await state(), "disconnected");
  }

  await page.getByLabel("Keep in sync").uncheck();
  assert.equal(await state(), "manual");
  await firstMove().fill("Growl");
  await page.getByRole("button", { name: "Read from DeSmuME" }).click();
  assert(await page.getByRole("button", { name: /Apply once/ }).isDisabled());
  assert.equal(await firstMove().inputValue(), "Growl");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: live sync, repeated reads, edits during a delayed read survive polling and reopening, preview, resume, restore, incomplete/failed/disconnected reads keep the party; no browser errors.",
  );
} finally {
  await browser.close();
}
