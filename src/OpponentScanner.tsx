import { inferName, prepareNameImages } from "./ocr";
import {
  describeReading,
  foeName,
  idleTracker,
  trackFoe,
  stablePair,
  type Battle,
  type FoeReading,
} from "./foe";
import {
  glyphStorageKey,
  learnGlyphs,
  loadGlyphs,
  readPixelName,
  inspectNameCrop,
} from "./pixel-ocr";
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { createWorker, PSM, type Worker } from "tesseract.js";
import { OpponentDisplay, type Detection } from "./OpponentPanel";
import type { Entity, Pokemon } from "./model";
export function OpponentScanner({
  pokemon,
  notes,
  follow,
  open,
  ref,
}: {
  pokemon: Pokemon[];
  notes: string[];
  follow: (name: string) => void;
  open: (entity: Entity) => void;
  ref?: Ref<{ stop: () => void }>;
}) {
  const [monitors, setMonitors] = useState<[number, string][]>([]),
    [id, setId] = useState(0);
  const [preview, setPreview] = useState(""),
    [region, setRegion] = useState<[number, number, number, number] | null>(
      null,
    );
  const [status, setStatus] = useState("Stopped"),
    [running, setRunning] = useState(false),
    [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [processed, setProcessed] = useState("");
  const [glyphs, setGlyphs] = useState<string[]>([]);
  const [samples, setSamples] = useState(() => loadGlyphs(localStorage));
  const [label, setLabel] = useState("");
  const [trainingStatus, setTrainingStatus] = useState("");
  const [start, setStart] = useState<[number, number] | null>(null);
  const worker = useRef<Worker | null>(null),
    generation = useRef(0);
  const [foe, setFoe] = useState<Detection | null>(null);
  const [battle, setBattle] = useState<Battle>();
  useEffect(() => {
    if (!running) {
      setFoe(null);
      setBattle(undefined);
    }
  }, [running]);
  const stop = () => {
    generation.current++;
    setRunning(false);
    setStatus("Stopped");
  };
  useImperativeHandle(ref, () => ({ stop }));
  useEffect(
    () => () => {
      generation.current++;
      void worker.current?.terminate();
    },
    [],
  );
  function correctReading() {
    const name = pokemon.find(
      (p) => p.name.toUpperCase() === label.trim().toUpperCase(),
    );
    if (!name) {
      setTrainingStatus("Enter the full species name shown in the crop.");
      return;
    }
    const learned = learnGlyphs(samples, glyphs, name.name);
    if (!learned) {
      setTrainingStatus(
        "Could not separate the letters. Crop just the name, including every letter.",
      );
      return;
    }
    try {
      localStorage.setItem(glyphStorageKey, JSON.stringify(learned));
      setSamples(learned);
      setLabel("");
      setTrainingStatus(`Saved letter shapes from ${name.name}.`);
    } catch {
      setTrainingStatus("Could not save letter shapes.");
    }
  }
  async function setup() {
    stop();
    setProcessed("");
    setBusy(true);
    try {
      const list = await invoke<[number, string][]>("scan_monitors");
      setMonitors(list);
      if (!list.length) throw Error("No capturable monitors found");
      setId(list[0][0]);
      setPreview(
        await invoke("scan_capture", { id: list[0][0], region: null }),
      );
      setRegion(null);
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh(next = id) {
    stop();
    setProcessed("");
    setBusy(true);
    try {
      setPreview(await invoke("scan_capture", { id: next, region: null }));
      setRegion(null);
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  }
  // Primary detection: read the foe's species from DeSmuME's memory.
  async function watchEmulator() {
    const token = ++generation.current;
    setRunning(true);
    setStatus("Looking for DeSmuME…");
    setText("");
    setProcessed("");
    let tracker = idleTracker;
    let previous: Battle | undefined;
    let detected: string | null = null;
    try {
      while (generation.current === token) {
        const reading = await invoke<FoeReading>("read_foe");
        if (generation.current !== token) break;
        if (reading.state === "unsupported") {
          setStatus(describeReading(reading));
          setRunning(false);
          break;
        }
        const step = trackFoe(tracker, reading, Date.now());
        tracker = step.tracker;
        const pair = stablePair(previous, reading, tracker);
        previous = reading.state === "in-battle" ? reading.battle : undefined;
        setBattle((old) =>
          JSON.stringify(old) === JSON.stringify(pair) ? old : pair,
        );
        if (reading.state !== "in-battle") {
          detected = null;
          setFoe(null);
        }
        if (step.open) {
          const name = foeName(pokemon, step.open.species, step.open.form);
          detected =
            name ?? `species #${step.open.species}, which is not in this log`;
          setFoe(
            name && reading.state === "in-battle"
              ? { name, level: reading.level }
              : null,
          );
        }
        setStatus(
          detected && reading.state === "in-battle"
            ? `Detected ${detected} (Lv. ${reading.level})`
            : describeReading(reading),
        );
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    } catch (e) {
      if (generation.current === token) {
        setStatus(`Emulator error: ${String(e)}`);
        setRunning(false);
      }
    }
  }
  async function scan() {
    if (!region) return;
    const token = ++generation.current;
    const names = pokemon.map((p) => p.name);
    setRunning(true);
    setBusy(true);
    setStatus("Scanning…");
    setTrainingStatus("");
    let misses = 0;
    let candidate = "";
    const found = (name: string) => {
      misses = 0;
      if (candidate === name) {
        setFoe((old) => (old?.name === name ? old : { name }));
        setStatus("Detected " + name);
      } else {
        candidate = name;
        setStatus("Checking " + name + "…");
      }
    };
    const waitForName = () => {
      candidate = "";
      if (misses >= 1) setFoe(null);
      misses++;
      setStatus(misses >= 2 ? "Waiting for battle" : "Looking for opponent…");
    };
    try {
      while (generation.current === token) {
        const raw = await invoke<string>("scan_capture", { id, region });
        const image = new Image();
        image.src = raw;
        await image.decode();
        if (generation.current !== token) break;
        const variants = prepareNameImages(image);
        const binary = variants[1];
        const pixels = (canvas: HTMLCanvasElement) =>
          canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height);
        const { glyphs: masks, looksLikeName } = inspectNameCrop(
          pixels(binary),
          pixels(variants[0]),
        );
        setGlyphs(masks);
        setProcessed(binary.toDataURL());
        const pixelMatch = readPixelName(masks, samples, names);
        if (pixelMatch) {
          setText(`${pixelMatch} (pixel match)`);
          found(pixelMatch);
          await new Promise((resolve) => setTimeout(resolve, 700));
          continue;
        }
        if (!looksLikeName) {
          setText("");
          waitForName();
          await new Promise((resolve) => setTimeout(resolve, 700));
          continue;
        }
        if (!worker.current) {
          setStatus("Loading local OCR…");
          const created = await createWorker("eng", 1, {
            workerPath: "/ocr/worker.min.js",
            corePath: "/ocr",
            langPath: "/ocr",
            workerBlobURL: false,
          });
          if (generation.current !== token) {
            await created.terminate();
            break;
          }
          await created.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            tessedit_char_whitelist:
              "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .-♀♂'",
          });
          if (generation.current !== token) {
            await created.terminate();
            break;
          }
          worker.current = created;
        }
        const readings = [];
        for (const variant of variants) {
          if (generation.current !== token) break;
          const result = await worker.current.recognize(variant);
          readings.push({
            text: result.data.text.trim(),
            confidence: result.data.confidence,
          });
        }
        if (generation.current !== token) break;
        setText(readings.map((r) => r.text).join(" / "));
        const match = inferName(readings, names);
        if (match) {
          found(match);
        } else {
          waitForName();
        }
        await new Promise((r) => setTimeout(r, 700));
      }
    } catch (e) {
      if (generation.current === token) {
        setStatus(`Scanner error: ${String(e)}`);
        setRunning(false);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {isTauri() && (
        <OpponentDisplay
          {...{ pokemon, notes, foe, battle, status, running, open, follow }}
        />
      )}
      <details className="opponent-scanner">
        <summary>Opponent scanner {running ? "●" : ""}</summary>
        {!isTauri() ? (
          <p className="caption">Foe detection requires the desktop app.</p>
        ) : (
          <>
            <p className="caption">
              Reads the current foe from DeSmuME while you play HeartGold or
              SoulSilver (US). The game is only read, never changed.
            </p>
            <button disabled={busy || running} onClick={watchEmulator}>
              Start
            </button>
            <button disabled={!running} onClick={stop}>
              Stop
            </button>
          </>
        )}
        <p role="status" className="caption">
          {status}
        </p>
        {isTauri() && (
          <details className="ocr-fallback">
            <summary>Screen OCR (other emulators)</summary>
            <p className="caption">
              Local OCR of the opponent name. Keep the emulator visible in the
              selected screen region.
            </p>
            <button disabled={busy || running} onClick={setup}>
              Choose screen region
            </button>
            {preview && (
              <>
                <select
                  aria-label="Scanner monitor"
                  disabled={running || busy}
                  value={id}
                  onChange={(e) => {
                    setId(Number(e.target.value));
                    void refresh(Number(e.target.value));
                  }}
                >
                  {monitors.map(([n, name]) => (
                    <option key={n} value={n}>
                      {name}
                    </option>
                  ))}
                </select>
                <button disabled={running || busy} onClick={() => refresh()}>
                  Refresh screenshot
                </button>
                <p className="caption">
                  Drag a tight rectangle around the foe’s species name,
                  excluding level and HP.
                </p>
                {!region && (
                  <div className="scanner-preview">
                    <img
                      draggable={false}
                      src={preview}
                      alt="Screen preview: drag to select the opponent name"
                      onPointerDown={(e) => {
                        if (running) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const r = e.currentTarget.getBoundingClientRect();
                        setStart([
                          ((e.clientX - r.left) / r.width) *
                            e.currentTarget.naturalWidth,
                          ((e.clientY - r.top) / r.height) *
                            e.currentTarget.naturalHeight,
                        ]);
                      }}
                      onPointerUp={(e) => {
                        if (!start || running) return;
                        const r = e.currentTarget.getBoundingClientRect();
                        const x = Math.max(
                            0,
                            Math.min(
                              e.currentTarget.naturalWidth,
                              ((e.clientX - r.left) / r.width) *
                                e.currentTarget.naturalWidth,
                            ),
                          ),
                          y = Math.max(
                            0,
                            Math.min(
                              e.currentTarget.naturalHeight,
                              ((e.clientY - r.top) / r.height) *
                                e.currentTarget.naturalHeight,
                            ),
                          );
                        setRegion([
                          Math.floor(Math.min(start[0], x)),
                          Math.floor(Math.min(start[1], y)),
                          Math.floor(Math.abs(x - start[0])),
                          Math.floor(Math.abs(y - start[1])),
                        ]);
                        setStart(null);
                      }}
                    />
                  </div>
                )}
                {region && (
                  <p className="caption">
                    Region: {region.join(", ")} (x, y, width, height)
                  </p>
                )}
                <button
                  disabled={
                    busy || running || !region || !region[2] || !region[3]
                  }
                  onClick={scan}
                >
                  Start scanning
                </button>
              </>
            )}
            {processed && (
              <img
                className="ocr-crop"
                src={processed}
                alt="Processed opponent name region"
              />
            )}
            {text && <p className="caption">Readings: {text}</p>}
            {processed && !running && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  correctReading();
                }}
              >
                <label className="caption">
                  Correct species name
                  <input
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={!label.trim()}>
                  Correct reading
                </button>
                {Object.keys(samples).length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.removeItem(glyphStorageKey);
                        setSamples({});
                        setTrainingStatus("Cleared saved letter shapes.");
                      } catch {
                        setTrainingStatus(
                          "Could not clear saved letter shapes.",
                        );
                      }
                    }}
                  >
                    Clear learned letters
                  </button>
                )}
                {trainingStatus && (
                  <p className="caption" role="status">
                    {trainingStatus}
                  </p>
                )}
              </form>
            )}
          </details>
        )}
      </details>
    </>
  );
}
