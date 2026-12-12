// Rebuild the checked-in, offline Gen IV reference. No simulator runs in the app.
import fs from "node:fs/promises";
import ts from "typescript";
import assert from "node:assert/strict";

const revision = "c554f804259b7fd460bc9f67e12f9a111b33f393";
const source = `https://raw.githubusercontent.com/smogon/pokemon-showdown/${revision}/`;
async function download(path) {
  const response = await fetch(source + path, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error(`${response.status}: ${path}`);
  return response.text();
}
async function table(path, name) {
  // Upstream tables are TypeScript object literals with battle callbacks. Only
  // their plain reference fields are exported; callbacks are never invoked.
  const text = await download(path);
  const { outputText } = ts.transpileModule(text, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  return (
    await import(
      `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
    )
  )[name];
}
const [
  baseMoves,
  abilities,
  moveText,
  abilityText,
  baseTypes,
  oldTypes,
  ...mods
] = await Promise.all([
  table("data/moves.ts", "Moves"),
  table("data/abilities.ts", "Abilities"),
  table("data/text/moves.ts", "MovesText"),
  table("data/text/abilities.ts", "AbilitiesText"),
  table("data/typechart.ts", "TypeChart"),
  table("data/mods/gen5/typechart.ts", "TypeChart"),
  ...[8, 7, 6, 5, 4].map((gen) =>
    table(`data/mods/gen${gen}/moves.ts`, "Moves"),
  ),
]);
const moves = { ...baseMoves };
for (const mod of mods) {
  for (const [id, value] of Object.entries(mod)) {
    if (value === null) delete moves[id];
    else moves[id] = value.inherit ? { ...moves[id], ...value } : value;
  }
}
function description(entry, field) {
  // Matches Showdown's generation text resolution: use the nearest override
  // at or after Gen IV, falling back to the current text for unchanged effects.
  for (let gen = 4; gen <= 8; gen++)
    if (entry?.[`gen${gen}`]?.[field]) return entry[`gen${gen}`][field];
  return entry?.[field] || "";
}
const moveRows = [];
const seen = new Set();
for (const [id, move] of Object.entries(moves)) {
  if (!(move.num >= 1 && move.num <= 467) || seen.has(move.num)) continue;
  seen.add(move.num);
  const text = moveText[id];
  const effect = description(text, "desc") || description(text, "shortDesc");
  assert(effect, `Missing move description: ${id}`);
  moveRows.push({
    id,
    number: move.num,
    name: move.name,
    type: move.type,
    category: move.category,
    power: move.basePower,
    accuracy: move.accuracy,
    pp: move.pp,
    priority: move.priority,
    target: move.target,
    contact: Boolean(move.flags?.contact),
    effect,
    summary: description(text, "shortDesc") || effect,
  });
}
const abilityRows = Object.entries(abilities)
  .filter(([, a]) => a.num >= 1 && a.num <= 123)
  .map(([id, a]) => {
    const text = abilityText[id];
    const effect = description(text, "desc") || description(text, "shortDesc");
    assert(effect, `Missing ability description: ${id}`);
    return {
      id,
      number: a.num,
      name: a.name,
      effect,
      summary: description(text, "shortDesc") || effect,
    };
  });
// HGSS's own ability text also describes field effects omitted by a battle simulator.
const pokeapiRevision = "5787c890a4d0650e4c624bf1d17e5e7286b4500c";
const flavorResponse = await fetch(
  `https://raw.githubusercontent.com/PokeAPI/pokeapi/${pokeapiRevision}/data/v2/csv/ability_flavor_text.csv`,
  { signal: AbortSignal.timeout(30000) },
);
if (!flavorResponse.ok)
  throw Error(`Ability flavor text: ${flavorResponse.status}`);
function parseCsv(text) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(field);
      field = "";
    } else if (c === "\n" && !quoted) {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}
const gameText = new Map(
  parseCsv(await flavorResponse.text())
    .filter((row) => row[1] === "10" && row[2] === "9")
    .map((row) => [Number(row[0]), row[3].replace(/\s+/g, " ").trim()]),
);
for (const ability of abilityRows) {
  ability.gameDescription = gameText.get(ability.number);
  assert(ability.gameDescription, `Missing HGSS text for ${ability.name}`);
  if (ability.effect === "No competitive use.") {
    ability.effect =
      "No effect in trainer battles. See the in-game description for its field or wild-battle use.";
    ability.summary = ability.gameDescription;
  }
}
assert.equal(moveRows.length, 467);
assert.equal(abilityRows.length, 123);
moveRows.sort((a, b) => a.name.localeCompare(b.name));
abilityRows.sort((a, b) => a.name.localeCompare(b.name));
const out = new URL("../src/data/", import.meta.url);
await fs.mkdir(out, { recursive: true });
const dex = await table("data/pokedex.ts", "Pokedex");
for (const gen of [8, 7, 6, 5, 4]) {
  const mod = await table(`data/mods/gen${gen}/pokedex.ts`, "Pokedex");
  for (const [id, value] of Object.entries(mod))
    dex[id] = { ...dex[id], ...value };
}
const evolutionRows = Object.values(dex)
  .filter((p) => p.num > 0 && p.num <= 493 && !p.forme && p.prevo)
  .map((p) => ({
    from: p.prevo,
    to: p.name,
    condition: p.evoLevel
      ? `Level ${p.evoLevel}`
      : p.evoType === "useItem"
        ? `Use ${p.evoItem}`
        : p.evoType === "trade"
          ? `Trade${p.evoItem ? ` holding ${p.evoItem}` : ""}`
          : p.evoType === "levelFriendship"
            ? `High friendship${p.evoCondition ? `; ${p.evoCondition}` : ""}`
            : p.evoType === "levelHold"
              ? `Level up holding ${p.evoItem}${p.evoCondition ? `; ${p.evoCondition}` : ""}`
              : p.evoType === "levelMove"
                ? `Level up knowing ${p.evoMove}`
                : p.evoCondition
                  ? `Level up ${p.evoCondition}`
                  : "Condition unavailable",
  }));
for (const row of evolutionRows) {
  const p = Object.values(dex).find((p) => p.name === row.to);
  if (p.evoCondition && !row.condition.includes(p.evoCondition))
    row.condition += "; " + p.evoCondition;
  if (p.gender === "M") row.condition += "; male";
  if (p.gender === "F") row.condition += "; female";
}
await fs.writeFile(
  new URL("gen4-evolutions.json", out),
  JSON.stringify(evolutionRows, null, 2) + "\n",
);
// Gen IV and V have the same attack-type chart. Exclude newer types and
// non-damage entries (weather/status immunities) from the upstream tables.
const typeNames = [
  "Normal",
  "Fire",
  "Water",
  "Electric",
  "Grass",
  "Ice",
  "Fighting",
  "Poison",
  "Ground",
  "Flying",
  "Psychic",
  "Bug",
  "Rock",
  "Ghost",
  "Dragon",
  "Dark",
  "Steel",
];
const typeChart = Object.fromEntries(
  typeNames.map((attack) => [
    attack.toUpperCase(),
    Object.fromEntries(
      typeNames.map((defend) => {
        const id = defend.toLowerCase();
        const code = (oldTypes[id]?.damageTaken ?? baseTypes[id].damageTaken)[
          attack
        ];
        assert(
          [0, 1, 2, 3].includes(code),
          `Missing type matchup: ${attack} vs ${defend}`,
        );
        return [defend.toUpperCase(), [1, 2, 0.5, 0][code]];
      }),
    ),
  ]),
);
await fs.writeFile(
  new URL("gen4-typechart.json", out),
  JSON.stringify(typeChart, null, 2) + "\n",
);
await fs.writeFile(
  new URL("gen4-reference.json", out),
  JSON.stringify(
    {
      generation: 4,
      source: "Pokémon Showdown",
      revision,
      sourceUrl: `https://github.com/smogon/pokemon-showdown/tree/${revision}`,
      gameTextSourceUrl: `https://github.com/PokeAPI/pokeapi/tree/${pokeapiRevision}/data/v2/csv`,
      moves: moveRows,
      abilities: abilityRows,
    },
    null,
    2,
  ) + "\n",
);
const licenseDir = new URL("../public/reference/", import.meta.url);
await fs.mkdir(licenseDir, { recursive: true });
await fs.writeFile(
  new URL("SHOWDOWN-LICENSE.txt", licenseDir),
  await download("LICENSE"),
);
console.log(
  `Built ${moveRows.length} moves and ${abilityRows.length} abilities with Gen IV stats and effects.`,
);
