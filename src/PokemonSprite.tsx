import { useState } from "react";
import { ScanLine } from "lucide-react";
import type { Pokemon } from "./model";
import forms from "./sprite-forms.json";

export function PokemonSprite({
  pokemon,
  large = false,
}: {
  pokemon: Pick<Pokemon, "id" | "name">;
  large?: boolean;
}) {
  // ZX's form IDs (494–505) are not National Dex or PokéAPI IDs.
  const formId = (forms as Record<string, number>)[pokemon.name.toUpperCase()];
  const id =
    formId ?? (pokemon.id >= 1 && pokemon.id <= 493 ? pokemon.id : null);
  const src =
    id === null ? null : `/sprites/${large ? "hgss" : "icons"}/${id}.png`;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <span className={large ? "hero-mark" : "mon-mark"} aria-hidden="true">
      {src && failedSrc !== src ? (
        <img
          src={src}
          alt=""
          width={large ? 80 : 32}
          height={large ? 80 : 32}
          loading={large ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <ScanLine size={large ? 32 : 20} />
      )}
    </span>
  );
}
