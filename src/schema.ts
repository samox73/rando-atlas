import { z } from "zod";
import type { Dataset } from "./model";
const str = z.string();
const strings = z.array(str);
const num = z.number().int().nonnegative();
const replacement = z.object({ original: str, replacement: str });
export const datasetSchema: z.ZodType<Dataset> = z.object({
  schema_version: z.literal(1),
  version: str,
  seed: str,
  settings: str,
  game: str,
  pokemon: z.array(
    z.object({
      id: num,
      name: str,
      types: strings,
      stats: z.array(num).length(6),
      abilities: strings,
      held_items: z.array(z.object({ name: str, frequency: str })),
      moves: z.array(
        z.object({ name: str, level: num.nullable(), method: str }),
      ),
      machines: strings,
      evolves_to: strings,
    }),
  ),
  encounters: z.array(
    z.object({
      id: num,
      location: str,
      method: str,
      rate: num,
      slots: z.array(z.object({ pokemon: str, min: num, max: num })),
    }),
  ),
  trainers: z.array(
    z.object({
      id: num,
      name: str,
      team: z.array(
        z.object({
          pokemon: str,
          level: num,
          ability: str,
          item: str.nullable(),
          moves: strings,
        }),
      ),
    }),
  ),
  shops: z.array(z.object({ name: str, location: str, items: strings })),
  items: z.array(
    z.object({
      name: str,
      category: str,
      move_name: str.nullable(),
      sources: z.array(
        z.object({
          kind: z.enum(["pokemon", "trainer", "shop", "pickup"]),
          target: str,
          detail: str,
        }),
      ),
    }),
  ),
  evolutions: strings,
  starters: strings,
  statics: z.array(replacement),
  trades: strings,
  tutors: z.array(replacement),
  notes: strings,
  warnings: z.array(z.object({ line: num, section: str, message: str })),
  unparsed: z.array(z.object({ name: str, lines: strings })),
});
