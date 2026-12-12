// Run only when restoring/updating the checked-in assets; no runtime network use.
import fs from "node:fs/promises";
const revision = "d7b009d97244ac1454f6ef44ed808ad5b9f8edab";
const root = new URL("../public/sprites/", import.meta.url);
const upstream = `https://raw.githubusercontent.com/PokeAPI/sprites/${revision}/`;
const forms = JSON.parse(
  await fs.readFile(
    new URL("../src/sprite-forms.json", import.meta.url),
    "utf8",
  ),
);
const ids = [
  ...Array.from({ length: 493 }, (_, i) => i + 1),
  ...Object.values(forms),
];
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jobs = [];
for (const [folder, source] of [
  ["icons", "icons"],
  ["hgss", "heartgold-soulsilver"],
]) {
  await fs.mkdir(new URL(`${folder}/`, root), { recursive: true });
  for (const id of ids)
    jobs.push({
      file: new URL(`${folder}/${id}.png`, root),
      url: `${upstream}sprites/pokemon/versions/generation-iv/${source}/${id}.png`,
    });
}
async function download(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${response.status}: ${url}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job; (job = jobs.pop());) {
      const existing = await fs.readFile(job.file).catch(() => null);
      if (existing?.subarray(0, 8).equals(signature)) continue;
      const bytes = await download(job.url);
      if (!bytes.subarray(0, 8).equals(signature))
        throw new Error(`Not a PNG: ${job.url}`);
      await fs.writeFile(job.file, bytes);
    }
  }),
);
await fs.writeFile(
  new URL("LICENCE.txt", root),
  await download(`${upstream}LICENCE.txt`),
);
console.log(
  `Bundled ${ids.length} icons and ${ids.length} HGSS sprites from ${revision}.`,
);
