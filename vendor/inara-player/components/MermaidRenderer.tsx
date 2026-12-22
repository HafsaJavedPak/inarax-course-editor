"use client";

// Copied from inara-next components/MermaidRenderer.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useId, useRef, useSyncExternalStore, type CSSProperties } from "react";

let mermaidLoader: Promise<any> | null = null;
let mermaidInitialized = false;

async function loadMermaidRuntime() {
  if (!mermaidLoader) {
    mermaidLoader = import("mermaid").then((m) => (m as any).default ?? m);
  }
  const mermaidApi = await mermaidLoader;
  if (!mermaidInitialized) {
    mermaidApi.initialize({
      startOnLoad: false,
      securityLevel: "loose",
      theme: "base",
      flowchart: {
        htmlLabels: true,
        curve: "basis",
      },
      themeVariables: {
        primaryColor: "#e0e7ff",
        primaryBorderColor: "#4f46e5",
        lineColor: "#4f46e5",
        fontSize: "14px",
      },
    });
    mermaidInitialized = true;
  }
  return mermaidApi;
}

/**
 * Rendered diagrams, by chart text, shared by every MermaidRenderer on the page.
 *
 * The result used to live in component state, set from the render's promise. A diagram is
 * remounted whenever the markdown around it re-renders, and after a remount that update could
 * land on a component that was no longer the mounted one: the diagram stayed on "Rendering
 * diagram..." for good, and the lesson PDF printed the placeholder. Keeping results in a store
 * means whichever copy is mounted (on screen, or the PDF's) reads the finished diagram, and a
 * remount shows it at once instead of rendering again.
 */
type Rendered =
  | { status: "done"; svg: string; bindFunctions?: (element: Element) => void }
  | { status: "error" };

const rendered = new Map<string, Rendered>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
/** Mermaid needs a unique element id per render; reusing one let concurrent renders collide. */
let renderSeq = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(chart: string, result: Rendered) {
  rendered.set(chart, result);
  pending.delete(chart);
  listeners.forEach((listener) => listener());
}

async function renderChart(chart: string, idPrefix: string, retry = false): Promise<void> {
  try {
    const mermaidApi = await loadMermaidRuntime();
    const { svg, bindFunctions } = await mermaidApi.render(`${idPrefix}-${++renderSeq}`, chart);
    publish(chart, { status: "done", svg, bindFunctions });
  } catch {
    if (!retry && chart.toLowerCase().startsWith("mindmap")) {
      await new Promise((r) => setTimeout(r, 100));
      return renderChart(chart, idPrefix, true);
    }
    publish(chart, { status: "error" });
  }
}

function ensureRendered(chart: string, idPrefix: string) {
  if (!chart || rendered.has(chart) || pending.has(chart)) return;
  pending.add(chart);
  void renderChart(chart, idPrefix);
}

/** The width Mermaid drew the diagram at, which it writes on the SVG as an inline max-width. */
export function naturalWidth(svg: string): number | null {
  const match = /max-width:\s*([\d.]+)px/.exec(svg);
  return match ? Number(match[1]) : null;
}

export function MermaidRenderer({ chart }: { chart: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const reactId = useId();
  const safeId = `mermaid-${reactId.replace(/[^a-zA-Z0-9-]/g, "-")}`;
  const chartStr = (typeof chart === "string" ? chart : String(chart)).trim();

  const result = useSyncExternalStore(
    subscribe,
    () => rendered.get(chartStr),
    () => undefined,
  );
  const isLoading = Boolean(chartStr) && !result;
  const hasError = result?.status === "error";

  useEffect(() => {
    ensureRendered(chartStr, safeId);
  }, [chartStr, safeId]);

  // Mermaid's click handlers attach to the inserted SVG, so they bind after it is in the DOM.
  useEffect(() => {
    if (result?.status === "done" && ref.current) result.bindFunctions?.(ref.current);
  }, [result]);

  return (
    <div className="my-8">
      {/* aria-busy also tells the lesson PDF download to wait for the diagram (lib/lesson-pdf/capture.ts). */}
      {isLoading && (
        <div aria-busy="true" className="mb-3 rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
              <span className="text-sm font-medium text-slate-700">Rendering diagram...</span>
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Mermaid</span>
          </div>
          <div className="mt-3 grid gap-2">
            <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200/80" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-slate-200/70" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200/60" />
          </div>
        </div>
      )}

      {result?.status === "done" ? (
        <div
          // On a phone a wide diagram keeps a readable size and scrolls sideways (globals.css).
          className="mermaid mermaid-diagram flex overflow-x-auto rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-sm opacity-100 sm:p-6"
          style={{ "--mermaid-width": `${naturalWidth(result.svg) ?? 0}px` } as CSSProperties}
          ref={ref}
          dangerouslySetInnerHTML={{ __html: result.svg }}
        />
      ) : (
        <div
          className={`mermaid flex justify-center rounded-xl border border-[#e5e7eb] bg-white p-6 shadow-sm ${isLoading ? "h-0 overflow-hidden border-0 p-0 opacity-0" : "opacity-100"}`}
          ref={ref}
        >
          {hasError ? chartStr : null}
        </div>
      )}

      {hasError && (
        <p className="mt-2 text-xs text-amber-700">
          Diagram rendered as plain text due to Mermaid parsing error.
        </p>
      )}
    </div>
  );
}
