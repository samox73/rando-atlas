// Ties the in-app history (navigation.ts) to the browser's, and captures and
// restores scroll and focus per visit.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  autoVisit,
  current,
  go,
  originIndex,
  originView,
  remember,
  startHistory,
  visit,
  type History,
  type Snapshot,
  type Tab,
  type View,
} from "./navigation";

const focusable = "button, a[href], input, select, textarea, [tabindex]";
const signature = (el: Element) =>
  [
    el.tagName,
    el.getAttribute("aria-label") ?? "",
    (el as HTMLElement).dataset?.pokemon ?? "",
    (el.textContent ?? "").trim().slice(0, 80),
  ].join("|");
const visible = (el: Element) => el.getClientRects().length > 0;

function focusTarget(el: Element | null): Snapshot["focus"] {
  if (!el || el === document.body || !el.matches(focusable)) return null;
  const sig = signature(el);
  const same = [...document.querySelectorAll(focusable)].filter(
    (e) => visible(e) && signature(e) === sig,
  );
  const n = same.indexOf(el);
  return n < 0 ? null : { sig, n };
}

/** Expandable sections in the page content (not the sidebar), with a key
 * that survives re-rendering: their data-section name and occurrence. */
function sections() {
  const seen = new Map<string, number>();
  return [...document.querySelectorAll<HTMLDetailsElement>("main details")]
    .filter(visible)
    .map((el) => {
      const name = el.dataset.section ?? "details";
      const n = seen.get(name) ?? 0;
      seen.set(name, n + 1);
      return { el, key: name + ":" + n };
    });
}

export function captureSnapshot(focus: Element | null): Snapshot {
  const inner: Record<string, number> = {};
  const left: Record<string, number> = {};
  for (const el of document.querySelectorAll<HTMLElement>(
    "[data-scroll-key]",
  )) {
    if (!visible(el)) continue;
    inner[el.dataset.scrollKey!] = el.scrollTop;
    left[el.dataset.scrollKey!] = el.scrollLeft;
  }
  return {
    y: window.scrollY,
    inner,
    left,
    focus: focusTarget(focus),
    sections: sections().map(({ el, key }) => ({ key, open: el.open })),
  };
}

/** Reopens (or closes) sections as they were, before scrolling, so the
 * saved offsets land on the same content. */
function applySections(s: Snapshot) {
  if (!s.sections) return;
  const saved = new Map(s.sections.map((x) => [x.key, x.open]));
  for (const { el, key } of sections()) {
    const open = saved.get(key);
    if (open !== undefined && el.open !== open) el.open = open;
  }
}

function applyScroll(s: Snapshot) {
  for (const [key, top] of Object.entries(s.inner)) {
    const el = document.querySelector<HTMLElement>(
      `[data-scroll-key="${CSS.escape(key)}"]`,
    );
    if (el) el.scrollTo(s.left?.[key] ?? 0, top);
  }
  window.scrollTo(0, s.y);
}

function restoreFocus(target: Snapshot["focus"]) {
  if (!target) return false;
  const el = [...document.querySelectorAll<HTMLElement>(focusable)].filter(
    (e) => visible(e) && signature(e) === target.sig,
  )[target.n];
  el?.focus({ preventScroll: true });
  return Boolean(el);
}

type Marker = { atlas: string; index: number; id: number };
const isMarker = (s: unknown): s is Marker =>
  typeof s === "object" &&
  s !== null &&
  typeof (s as Marker).atlas === "string" &&
  typeof (s as Marker).index === "number";

/**
 * @param focusOverride returns the control to remember instead of the focused
 * one, e.g. the control that opened the search panel while it has focus.
 */
export function useNavigation(
  focusOverride: () => Element | null,
  onTraverse: () => void,
) {
  const [history, setHistory] = useState(() => startHistory());
  const latest = useRef(history);
  const session = useRef(Math.random().toString(36).slice(2));
  const traversing = useRef(0);
  const restoring = useRef(false);
  const override = useRef(focusOverride);
  override.current = focusOverride;
  const traversed = useRef(onTraverse);
  traversed.current = onTraverse;

  const commit = (next: History, mode: "push" | "replace" | "none") => {
    const marker: Marker = {
      atlas: session.current,
      index: next.index,
      id: current(next).id,
    };
    if (mode === "push") window.history.pushState(marker, "");
    if (mode === "replace") window.history.replaceState(marker, "");
    latest.current = next;
    setHistory(next);
  };
  const snapshot = () =>
    remember(
      latest.current,
      captureSnapshot(override.current() ?? document.activeElement),
    );

  useEffect(() => {
    if ("scrollRestoration" in window.history)
      window.history.scrollRestoration = "manual";
    commit(latest.current, "replace");
    const onPop = (e: PopStateEvent) => {
      window.clearTimeout(traversing.current);
      traversing.current = 0;
      const h = latest.current;
      const s = e.state;
      if (
        !isMarker(s) ||
        s.atlas !== session.current ||
        s.index >= h.entries.length ||
        h.entries[s.index].id !== s.id
      ) {
        // An entry from an earlier run or page load: stay where we are.
        commit(h, "push");
        return;
      }
      if (s.index === h.index) return;
      traversed.current();
      restoring.current = true;
      commit({ ...snapshot(), index: s.index }, "none");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /** Steps through browser history; popstate applies the step. Ignores new
   * requests until the pending one lands, so a step is never taken twice. */
  const step = (delta: number) => {
    if (traversing.current || go(latest.current, delta) === latest.current)
      return;
    traversing.current = window.setTimeout(() => (traversing.current = 0), 600);
    window.history.go(delta);
  };

  // Alt+Left/Right and mouse side buttons take the same path as the toolbar.
  // Cancelling the default keeps the browser from also stepping (a double step)
  // or leaving the app from the first entry.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      if (!e.repeat) step(e.key === "ArrowLeft" ? -1 : 1);
    };
    const side = (e: MouseEvent) => e.button === 3 || e.button === 4;
    const cancel = (e: MouseEvent) => {
      if (side(e)) e.preventDefault();
    };
    const up = (e: MouseEvent) => {
      if (!side(e)) return;
      e.preventDefault();
      step(e.button === 3 ? -1 : 1);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", cancel, true);
    window.addEventListener("auxclick", cancel, true);
    window.addEventListener("mouseup", up, true);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", cancel, true);
      window.removeEventListener("auxclick", cancel, true);
      window.removeEventListener("mouseup", up, true);
    };
  }, []);

  const entry = current(history);
  // After rendering: restore the position of an entry returned to, or start a
  // new detail at its heading.
  useLayoutEffect(() => {
    const returning = restoring.current;
    restoring.current = false;
    const s = entry.snapshot;
    if (returning && s) {
      applySections(s);
      applyScroll(s);
      restoreFocus(s.focus);
      // Images and fonts can still shift layout during the first frame.
      const frame = requestAnimationFrame(() => applyScroll(s));
      return () => cancelAnimationFrame(frame);
    }
    window.scrollTo(0, 0);
    if (entry.view.kind === "catalog") return;
    const heading = document.querySelector<HTMLElement>(".drawer-content h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }, [entry.id]);

  return {
    history,
    entry,
    view: entry.view,
    canBack: history.index > 0,
    canForward: history.index < history.entries.length - 1,
    /** A deliberate visit, e.g. a link, search result or sidebar entry. */
    navigate(make: (here: View) => View) {
      const h = latest.current;
      const next = visit(h, make(current(h).view));
      if (next === h) return;
      commit(visit(snapshot(), make(current(h).view)), "push");
    },
    /** An automatic opponent update. */
    auto(make: (here: View) => View & { kind: "detail" }) {
      const h = latest.current;
      const next = autoVisit(h, make(current(h).view));
      if (next === h) return;
      if (next.entries.length === h.entries.length && next.index === h.index)
        commit(next, "replace");
      else commit(autoVisit(snapshot(), make(current(h).view)), "push");
    },
    back: () => step(-1),
    forward: () => step(1),
    /** Returns to the catalog the current view was opened from. */
    close() {
      const h = latest.current;
      const origin = originIndex(h);
      if (origin === h.index) return;
      if (origin >= 0) step(origin - h.index);
      else commit(visit(snapshot(), originView(h)), "push");
    },
    /** Starts over, e.g. after loading another run. */
    reset(tab: Tab = "pokemon") {
      commit(startHistory(tab, latest.current.nextId), "replace");
    },
  };
}
