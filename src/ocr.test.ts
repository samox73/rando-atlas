import { expect, it } from "vitest";
import { agreeOnName, inferName, rankName, ocrName } from "./ocr";
const names = [
  "TEDDIURSA",
  "URSARING",
  "TANGELA",
  "TOGEKISS",
  "PIDGEY",
  "PIDGEOT",
  "PIDGEOTTO",
  "NIDORAN♀",
  "NIDORAN♂",
];
it("automatically selects inferred matches even without confident agreement", () => {
  expect(inferName([{ text: "TEDDIUR5H", confidence: 12 }], names)).toBe(
    "TEDDIURSA",
  );
  expect(inferName([{ text: "TEDDIURSA", confidence: 0 }], names)).toBe(
    "TEDDIURSA",
  );
  expect(inferName([{ text: "HP", confidence: 90 }], names)).toBeNull();
  expect(inferName([{ text: "XXXXXXXX", confidence: 90 }], names)).toBeNull();
});
it("normalizes names and level suffixes without losing gender", () => {
  expect(ocrName("Teddiursa Lv. 17")).toBe("TEDDIURSA");
  expect(rankName("NIDORAN♀", names)?.name).toBe("NIDORAN♀");
  expect(rankName("NIDORAN", names)?.accepted).toBe(false);
});
it("accepts a clear small OCR error but never forces a distant reading", () => {
  expect(rankName("TEDDIUR5A", names)).toMatchObject({
    name: "TEDDIURSA",
    accepted: true,
  });
  expect(rankName("TELOOILRSH", names)?.accepted).toBe(false);
  expect(rankName("HP", names)).toBeNull();
  expect(rankName("XXXXXXXX", names)?.accepted).toBe(false);
});
it("requires independent image-treatment agreement and minimum confidence", () => {
  expect(
    agreeOnName(
      [
        { text: "TEDDIURSA", confidence: 80 },
        { text: "TEDDIUR5A", confidence: 55 },
        { text: "XYZ", confidence: 20 },
      ],
      names,
    ),
  ).toBe("TEDDIURSA");
  expect(
    agreeOnName(
      [
        { text: "TEDDIURSA", confidence: 80 },
        { text: "URSARING", confidence: 80 },
      ],
      names,
    ),
  ).toBeNull();
  expect(
    agreeOnName(
      [
        { text: "TEDDIURSA", confidence: 20 },
        { text: "TEDDIURSA", confidence: 20 },
      ],
      names,
    ),
  ).toBeNull();
});
