import { expect, it } from "vitest";
import { inspectNameCrop, learnGlyphs, readPixelName } from "./pixel-ocr";

const splitGlyphs = (image: ImageData) => inspectNameCrop(image).glyphs;

const letters: Record<string, string[]> = {
  A: ["010", "101", "111", "101"],
  C: ["011", "100", "100", "011"],
  D: ["110", "101", "101", "110"],
  H: ["101", "111", "101", "101"],
  N: ["110", "101", "101", "101"],
  R: ["110", "101", "110", "101"],
  T: ["111", "010", "010", "010"],
  U: ["101", "101", "101", "111"],
  W: ["10001", "10101", "10101", "01010"],
};

function crop(label: string, scale: number) {
  const rows = letters.A.map((_, row) =>
    [...label].map((letter) => letters[letter][row]).join("0"),
  );
  const width = (rows[0].length + 4) * scale;
  const height = (rows.length + 4) * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (
        rows[Math.floor(y / scale) - 2]?.[Math.floor(x / scale) - 2] === "1"
      ) {
        data[(y * width + x) * 4] = 0;
      }
    }
  }
  return { data, width, height } as ImageData;
}

it("reads learned letters at a new integer scale and in new names", () => {
  const glyphs = splitGlyphs(crop("CRAWDAUNT", 2));
  const samples = learnGlyphs({}, glyphs, "Crawdaunt")!;
  const names = ["Crawdaunt", "A Durant", "Crawdhunt"];
  expect(readPixelName(splitGlyphs(crop("CRAWDAUNT", 3)), samples, names)).toBe(
    "Crawdaunt",
  );
  expect(readPixelName(splitGlyphs(crop("ADURANT", 3)), samples, names)).toBe(
    "A Durant",
  );
  expect(
    readPixelName(splitGlyphs(crop("CRAWDHUNT", 3)), samples, names),
  ).toBeNull();
  expect(learnGlyphs({}, glyphs, "Craw")).toBeNull();
  const ambiguous = learnGlyphs(samples, glyphs, "Crawdhunt")!;
  expect(readPixelName(glyphs, ambiguous, names)).toBeNull();
});

it("accepts a high contrast name line and rejects blank or solid shapes", () => {
  const { data, width, height } = crop("CRAWDAUNT", 12);
  expect(
    inspectNameCrop({ data, width, height } as ImageData).looksLikeName,
  ).toBe(true);
  expect(
    inspectNameCrop({ data: data.map(() => 255), width, height } as ImageData)
      .looksLikeName,
  ).toBe(false);
  const faded = data.map((value) => (value === 0 ? 240 : value));
  expect(
    inspectNameCrop(
      { data, width, height } as ImageData,
      { data: faded, width, height } as ImageData,
    ).looksLikeName,
  ).toBe(false);
  expect(
    inspectNameCrop({ data: data.map(() => 0), width, height } as ImageData)
      .looksLikeName,
  ).toBe(false);
});
