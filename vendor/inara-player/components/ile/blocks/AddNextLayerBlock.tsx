"use client";

// Copied from inara-next components/ile/blocks/AddNextLayerBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { EXPLORE_POINTS } from "@/vendor/inara-player/lib/ile/scoring";
import { COLOR_CLASSES } from "@/vendor/inara-player/lib/ile/palette";

/** One shade per level, foundation lightest, so the stack reads as built upward. */
const LEVEL_STYLES = [
  "bg-indigo-100 text-indigo-950",
  "bg-indigo-200 text-indigo-950",
  "bg-indigo-300 text-indigo-950",
  "bg-indigo-500 text-white",
  "bg-indigo-600 text-white",
  "bg-indigo-700 text-white",
] as const;

export function levelStyle(index: number): string {
  return LEVEL_STYLES[Math.min(Math.max(index, 0), LEVEL_STYLES.length - 1)];
}

export default function AddNextLayerBlock({
  block,
}: {
  block: Extract<LessonBlock, { type: "add_next_layer" }>;
}) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const layers = block.data.layers;
  const complete = isBlockComplete(block.id);
  // The foundation is on screen from the start; each press adds the next layer on top.
  const [added, setAdded] = useState(1);
  const shown = complete ? layers.length : added;
  // Tapping a layer in the stack re-reads it; adding a layer jumps to the new one.
  const [selected, setSelected] = useState<number | null>(null);
  // The layer that was just added animates in. Kept apart from `complete` so the final
  // layer still animates when adding it finishes the block.
  const [justAdded, setJustAdded] = useState<number | null>(null);
  const layerButtons = useRef<Array<HTMLButtonElement | null>>([]);
  // Adding the final layer removes the Add button, so focus moves to the new layer
  // instead of dropping to the page.
  const focusAfterAdd = useRef<number | null>(null);
  const current = Math.min(selected ?? shown - 1, shown - 1);
  const layer = layers[current];
  // Printed: the whole stack, then every layer's detail from the foundation up, each as it reads
  // once that layer is selected. Nothing is selected, so no layer is ringed.
  const details = printMode ? layers.map((l, i) => [l, i] as const) : layer ? [[layer, current] as const] : [];

  useEffect(() => {
    if (added >= layers.length && !complete) markBlockComplete(block.id);
  }, [added, layers.length, block.id, complete, markBlockComplete]);

  useEffect(() => {
    if (focusAfterAdd.current === null) return;
    layerButtons.current[focusAfterAdd.current]?.focus();
    focusAfterAdd.current = null;
  }, [added]);

  const addNext = () => {
    const next = Math.min(added + 1, layers.length);
    if (next === added) return;
    setAdded(next);
    setJustAdded(next - 1);
    setSelected(null);
    if (next === layers.length) focusAfterAdd.current = next - 1;
  };

  return (
    <BlockCard kind="add_next_layer" points={t("ptsTotal", { points: EXPLORE_POINTS })} hint={t("addLayerHint")} complete={complete}>
      <div className={printMode ? "flex flex-col gap-5" : "grid gap-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-start"}>
        {/* The stack, foundation at the bottom. Empty dashed slots show how many layers are still to come. */}
        <ol className={`!my-0 flex list-none flex-col-reverse gap-1.5 !p-0 ${printMode ? "!mx-auto w-full max-w-sm" : "!mx-0"}`} aria-label={t("blockBuildUp")}>
          {layers.map((l, i) => {
            if (i >= shown) {
              return (
                <li key={l.id} aria-hidden className="h-11 rounded-lg border-2 border-dashed border-slate-200" />
              );
            }
            const isCurrent = !printMode && i === current;
            return (
              <li key={l.id} className={i === justAdded ? "ile-layer-in" : undefined}>
                <button
                  ref={(el) => {
                    layerButtons.current[i] = el;
                  }}
                  type="button"
                  onClick={() => setSelected(i)}
                  aria-pressed={isCurrent}
                  aria-label={`${t("layerOf", { n: i + 1, total: layers.length })}: ${l.label}`}
                  className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-ile-small font-semibold transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
                    // An author's colour per layer, else shades of indigo, darker as the stack grows.
                    l.color ? `border ${COLOR_CLASSES[l.color].tint}` : levelStyle(i)
                  } ${
                    isCurrent ? "shadow-md ring-2 ring-indigo-600 ring-offset-2" : "hover:shadow-sm"
                  }`}
                >
                  <span className="text-ile-small font-bold opacity-70">{i + 1}</span>
                  <span className="min-w-0 flex-1">{l.label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {details.map(([layer, index]) => (
          // On screen the one panel stays mounted, so its live region reads out each layer added.
          <div key={printMode ? layer.id : "current"} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-5" aria-live={printMode ? undefined : "polite"}>
            <div className="text-ile-small font-bold uppercase tracking-[0.1em] text-indigo-600 rtl:tracking-normal">
              {t("layerOf", { n: index + 1, total: layers.length })}
            </div>
            <div className="font-heading text-ile-text font-bold text-slate-900">{layer.label}</div>
            <div className="[&_.break-words>*:first-child]:!mt-0 [&_.break-words>*:last-child]:!mb-0 [&_.break-words>.md-paragraph:last-child]:!mb-0 [&_.break-words>.md-paragraph]:!mb-4">
              <Markdown content={layer.body} variant="lesson" />
            </div>
            {shown < layers.length && !printMode ? (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={addNext}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                >
                  <Plus className="h-4 w-4" aria-hidden /> {block.data.button_label?.trim() || t("addNextLayer")}
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </BlockCard>
  );
}
