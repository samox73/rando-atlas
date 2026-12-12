const width = 12;
const height = 16;
const maxSamples = 8;
const alphabet = /^[A-Z0-9♀♂.'-]$/u;
export const glyphStorageKey = "atlas-ocr-glyphs-v1";

type Samples = Record<string, string[]>;
const labelKey = (name: string) =>
  name.toUpperCase().replace(/\s/g, "").replace(/’/g, "'");

export function loadGlyphs(storage: Pick<Storage, "getItem">): Samples {
  try {
    const saved: unknown = JSON.parse(storage.getItem(glyphStorageKey) ?? "{}");
    if (!saved || typeof saved !== "object") return {};
    return Object.fromEntries(
      Object.entries(saved)
        .filter(
          ([letter, masks]) => alphabet.test(letter) && Array.isArray(masks),
        )
        .map(([letter, masks]) => [
          letter,
          masks
            .filter(
              (mask: unknown) =>
                typeof mask === "string" &&
                mask.length === width * height &&
                /^[01]+$/.test(mask),
            )
            .slice(-maxSamples),
        ]),
    );
  } catch {
    return {};
  }
}

// The thresholded crop has dark ink on a light background. Empty columns
// delimit glyphs, while each glyph's ink bounds remove padding and scale.
export function inspectNameCrop(image: ImageData, grayscale = image) {
  const { data, width: columns, height: rows } = image;
  const ink = (x: number, y: number) => data[(y * columns + x) * 4] < 128;
  const glyphs: string[] = [];
  const bounds: { left: number; right: number; top: number; bottom: number }[] =
    [];
  let dark = 0;
  let light = 0;
  let darkCount = 0;
  let lightCount = 0;
  let left = -1;
  let top = rows;
  let bottom = -1;
  for (let x = 0; x <= columns; x++) {
    let occupied = false;
    for (let y = 0; x < columns && y < rows; y++) {
      // Exclude the white border added during OCR preprocessing.
      if (x >= 20 && x < columns - 20 && y >= 20 && y < rows - 20) {
        const shade = grayscale.data[(y * columns + x) * 4];
        if (ink(x, y)) {
          dark += shade;
          darkCount++;
        } else {
          light += shade;
          lightCount++;
        }
      }
      if (!ink(x, y)) continue;
      occupied = true;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (occupied) {
      if (left < 0) left = x;
    } else if (left >= 0) {
      let mask = "";
      for (let row = 0; row < height; row++) {
        const y = top + Math.floor(((row + 0.5) * (bottom - top + 1)) / height);
        for (let col = 0; col < width; col++) {
          const sampleX = left + Math.floor(((col + 0.5) * (x - left)) / width);
          mask += ink(sampleX, y) ? "1" : "0";
        }
      }
      glyphs.push(mask);
      bounds.push({ left, right: x - 1, top, bottom });
      left = -1;
      top = rows;
      bottom = -1;
    }
  }
  const heights = bounds
    .map((box) => box.bottom - box.top + 1)
    .sort((a, b) => a - b);
  const typicalHeight = heights[Math.floor(heights.length / 2)] ?? 0;
  const lineHeight =
    Math.max(...bounds.map((box) => box.bottom)) -
    Math.min(...bounds.map((box) => box.top)) +
    1;
  const contrast = light / lightCount - dark / darkCount;
  const aligned = bounds.filter(
    (box) => box.bottom - box.top + 1 >= typicalHeight * 0.65,
  );
  const looksLikeName =
    bounds.length >= 3 &&
    bounds.length <= 16 &&
    typicalHeight >= 8 &&
    lineHeight <= typicalHeight * 1.4 &&
    contrast >= 35 &&
    darkCount < lightCount &&
    aligned.length >= Math.ceil(bounds.length * 0.7) &&
    bounds.every(
      (box, i) =>
        box.right - box.left + 1 <= typicalHeight * 1.8 &&
        (i === 0 || box.left - bounds[i - 1].right <= typicalHeight),
    );
  return { glyphs, looksLikeName };
}

export function learnGlyphs(samples: Samples, glyphs: string[], name: string) {
  const letters = [...labelKey(name)];
  if (
    letters.length !== glyphs.length ||
    !letters.every((letter) => alphabet.test(letter))
  ) {
    return null;
  }
  const learned = { ...samples };
  letters.forEach((letter, index) => {
    learned[letter] = [
      ...new Set([...(learned[letter] ?? []), glyphs[index]]),
    ].slice(-maxSamples);
  });
  return learned;
}

export function readPixelName(
  glyphs: string[],
  samples: Samples,
  names: string[],
) {
  if (!glyphs.length || !Object.keys(samples).length) return null;
  let label = "";
  for (const glyph of glyphs) {
    // Only use a unique pixel match. A missing or ambiguous glyph falls
    // through to the regular OCR path.
    const matches = Object.entries(samples).filter(([, masks]) =>
      masks.includes(glyph),
    );
    if (matches.length !== 1) return null;
    label += matches[0][0];
  }
  const namesMatching = names.filter((name) => labelKey(name) === label);
  return namesMatching.length === 1 ? namesMatching[0] : null;
}
