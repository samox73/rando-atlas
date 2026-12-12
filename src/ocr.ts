export const ocrName = (s: string) =>
  s
    .toUpperCase()
    .replace(/♀/g, "FEMALE")
    .replace(/♂/g, "MALE")
    .replace(/(?:LV\.?|L[.:])\s*\d+.*/, "")
    .replace(/[^A-Z0-9]/g, "");
export function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        next[j - 1] + 1,
        row[j] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length];
}
export function rankName(text: string, names: string[]) {
  const input = ocrName(text);
  if (input.length < 3 || input.length > 20) return null;
  const ranked = names
    .map((name) => ({
      name,
      error:
        distance(input, ocrName(name)) /
        Math.max(input.length, ocrName(name).length),
      edits: distance(input, ocrName(name)),
    }))
    .sort((a, b) => a.error - b.error);
  const first = ranked[0];
  if (!first) return null;
  const margin = (ranked[1]?.error ?? 1) - first.error;
  return {
    ...first,
    accepted:
      first.error === 0
        ? margin > 0
        : first.edits <= 2 && first.error <= 0.22 && margin >= 0.12,
  };
}
export function agreeOnName(
  readings: { text: string; confidence: number }[],
  names: string[],
) {
  const votes = new Map<string, number>();
  for (const r of readings) {
    const candidate = rankName(r.text, names);
    if (candidate?.accepted && r.confidence >= 35)
      votes.set(candidate.name, (votes.get(candidate.name) ?? 0) + 1);
  }
  const winners = [...votes].filter(([, n]) => n >= 2);
  return winners.length === 1 ? winners[0][0] : null;
}
export function inferName(
  readings: { text: string; confidence: number }[],
  names: string[],
) {
  const agreed = agreeOnName(readings, names);
  if (agreed) return agreed;
  const best = readings
    .map((reading) => rankName(reading.text, names))
    .filter((candidate) => candidate !== null)
    .sort((a, b) => a.error - b.error)[0];
  return best && best.error <= 0.5 ? best.name : null;
}

// Separate grayscale and threshold views reduce dependence on one OCR reading.
export function prepareNameImages(
  image: HTMLImageElement,
): HTMLCanvasElement[] {
  const base = document.createElement("canvas");
  base.width = image.width;
  base.height = image.height;
  const ctx = base.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, base.width, base.height);
  const gray = new Uint8Array(base.width * base.height);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4;
    gray[i] = Math.round(
      pixels.data[j] * 0.299 +
        pixels.data[j + 1] * 0.587 +
        pixels.data[j + 2] * 0.114,
    );
    hist[gray[i]]++;
  }
  let total = 0;
  hist.forEach((v, i) => (total += v * i));
  let weight = 0,
    sum = 0,
    best = 0,
    threshold = 128;
  for (let i = 0; i < 256; i++) {
    weight += hist[i];
    if (!weight) continue;
    const other = gray.length - weight;
    if (!other) break;
    sum += i * hist[i];
    const variance =
      weight * other * (sum / weight - (total - sum) / other) ** 2;
    if (variance > best) {
      best = variance;
      threshold = i;
    }
  }
  const light = gray.reduce((n, v) => n + (v > threshold ? 1 : 0), 0);
  const invert = light < gray.length / 2;
  return [null, threshold, Math.min(245, threshold + 30)].map((cut) => {
    for (let i = 0; i < gray.length; i++) {
      let value = cut === null ? gray[i] : gray[i] <= cut ? 0 : 255;
      if (invert) value = 255 - value;
      pixels.data[i * 4] =
        pixels.data[i * 4 + 1] =
        pixels.data[i * 4 + 2] =
          value;
      pixels.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const out = document.createElement("canvas");
    const scale = Math.min(5, Math.max(2, Math.round(100 / image.height)));
    out.width = image.width * scale + 40;
    out.height = image.height * scale + 40;
    const c = out.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, out.width, out.height);
    c.imageSmoothingEnabled = false;
    c.drawImage(base, 20, 20, image.width * scale, image.height * scale);
    return out;
  });
}
