"use client";

// Copied from inara-next components/ile/blocks/SliderSetBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useId, useState, type CSSProperties } from "react";
import { Check, Lock, RotateCcw } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { EXPLORE_POINTS } from "@/vendor/inara-player/lib/ile/scoring";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";

type SliderSet = Extract<LessonBlock, { type: "slider_set" }>;

/**
 * One slider per item over named levels. "judge": set each level, lock it in, see whether it
 * fits and why. "rate": a self-rating; once every slider has moved, a summary names the
 * strongest item and the one to grow.
 */
export default function SliderSetBlock({ block }: { block: SliderSet }) {
  const t = useLessonText();
  const baseId = useId();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const complete = isBlockComplete(block.id);
  // Printed, a judge slider is shown locked at the recommended level with its "why"; a self-rating
  // is left blank to fill in, with no "move every slider" prompt.
  const printMode = useLessonPrintMode();
  const { prompt, mode, levels, start, left_label: leftLabel, right_label: rightLabel, items, summary_note: note, bands } = block.data;
  const judge = mode === "judge";
  /** Rate mode with score ranges: each level is worth its position and the total is shown. */
  const scored = !judge && !!bands?.length;
  const pointsLabel = (n: number) => (n === 1 ? t("sliderPoint") : t("sliderPoints", { n }));
  const printAnswer = printMode && judge;
  const max = levels.length;
  const phoneCols = phoneColumns(levels);

  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, start])));
  const [moved, setMoved] = useState<Set<string>>(() => new Set());
  const [locked, setLocked] = useState<Set<string>>(() => new Set());
  useActivityAnswer(block.id, { values, moved: [...moved], locked: [...locked] }, (saved) => {
    const raw = saved.values && typeof saved.values === "object" ? (saved.values as Record<string, unknown>) : {};
    const inRange = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < max;
    const ids = (list: unknown) => (Array.isArray(list) ? list.filter((id): id is string => items.some((i) => i.id === id)) : []);
    setValues(Object.fromEntries(items.map((i) => [i.id, inRange(raw[i.id]) ? raw[i.id] : start])) as Record<string, number>);
    setMoved(new Set(ids(saved.moved)));
    setLocked(new Set(ids(saved.locked)));
  });

  const allDone = judge ? items.every((i) => locked.has(i.id)) : items.every((i) => moved.has(i.id));
  useEffect(() => {
    if (allDone && !complete) markBlockComplete(block.id);
  }, [allDone, complete, block.id, markBlockComplete]);

  const set = (id: string, v: number) => {
    if (locked.has(id)) return;
    setValues((prev) => ({ ...prev, [id]: v }));
    setMoved((prev) => new Set(prev).add(id));
  };
  const fits = (id: string) => items.find((i) => i.id === id)?.accept?.includes(values[id]) ?? false;
  const matched = items.filter((i) => locked.has(i.id) && fits(i.id)).length;

  // Rate summary: the total and its range when the block is scored, else highest and lowest
  // (first in list order on ties).
  let summary: string | null = null;
  if (scored && allDone) {
    const total = items.reduce((sum, i) => sum + values[i.id], 0);
    const band = scoreBand(total, bands!);
    summary = `${t("sliderScore", { n: total, max: (max - 1) * items.length })}${band ? ` ${band.text}` : ""}`;
  } else if (!judge && allDone) {
    const scores = items.map((i) => ({ item: i, n: values[i.id] + 1 }));
    const high = scores.reduce((a, b) => (b.n > a.n ? b : a));
    const low = scores.reduce((a, b) => (b.n < a.n ? b : a));
    summary =
      high.n === low.n
        ? t("sliderEven", { total: items.length, n: high.n, max })
        : t("sliderSummary", { high: high.item.text, hn: high.n, low: low.item.text, ln: low.n, max });
  }

  return (
    <BlockCard
      kind={judge ? "slider_judge" : "slider_rate"}
      points={t("ptsTotal", { points: EXPLORE_POINTS })}
      hint={judge ? t("sliderHintJudge") : t("sliderHintRate")}
      complete={complete}
    >
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}
      <ul className="!m-0 flex list-none flex-col gap-2.5 !p-0">
        {items.map((item) => {
          const id = `${baseId}-${item.id}`;
          const v = printAnswer ? (item.accept?.[0] ?? values[item.id]) : values[item.id];
          const isLocked = printAnswer || locked.has(item.id);
          const ok = printAnswer || (isLocked && fits(item.id));
          return (
            <li key={item.id} className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-ile-text font-semibold text-slate-800">
                  <span id={id}>{item.text}</span>
                  {item.hint ? <span className="mt-0.5 block text-ile-text font-normal text-slate-500">{item.hint}</span> : null}
                </div>
                <span className="text-ile-small font-bold text-indigo-700" aria-live="polite">
                  {printAnswer && item.accept
                    ? item.accept.map((l) => levels[l]).join(t("sliderOr"))
                    : judge
                      ? levels[v]
                      : moved.has(item.id)
                        ? scored
                          ? pointsLabel(v)
                          : `${v + 1}/${max}`
                        : "–"}
                </span>
              </div>
              {/* One button per level rather than a range input: with two to six stops a drag
                  could only jump between them, and a slider resting on the middle level gave no
                  way to pick that level. */}
              <div
                role="radiogroup"
                aria-labelledby={id}
                className="grid grid-cols-[repeat(var(--phone-cols),minmax(0,1fr))] gap-1.5 sm:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
                style={{ "--cols": max, "--phone-cols": phoneCols } as CSSProperties}
              >
                {levels.map((name, l) => {
                  const on = (judge || moved.has(item.id) || printAnswer) && v === l;
                  return (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={isLocked}
                      onClick={() => set(item.id, l)}
                      className={`rounded-lg border px-2 py-2 text-center text-ile-small font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-default ${
                        on
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 disabled:hover:border-slate-200 disabled:hover:bg-white"
                      } ${isLocked && !on ? "opacity-60" : ""}`}
                    >
                      {judge ? (
                        name
                      ) : scored ? (
                        <><span className="block text-ile-small">{name}</span><span className="block font-normal opacity-80">{pointsLabel(l)}</span></>
                      ) : (
                        <><span className="block text-ile-small">{l + 1}</span><span className="block font-normal opacity-80">{name}</span></>
                      )}
                    </button>
                  );
                })}
              </div>
              {leftLabel || rightLabel ? (
                <div className="flex justify-between text-ile-small font-semibold text-slate-500">
                  <span>{leftLabel}</span>
                  <span>{rightLabel}</span>
                </div>
              ) : null}
              {judge && !isLocked ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setLocked((prev) => new Set(prev).add(item.id))}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden /> {t("sliderLock")}
                  </button>
                </div>
              ) : null}
              {judge && isLocked ? (
                <p className={`ile-fade-in !m-0 flex items-start gap-1.5 text-ile-text ${ok ? "text-emerald-800" : "text-amber-800"}`}>
                  {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : null}
                  <span>
                    <span className="font-semibold">
                      {printAnswer ? null : ok ? t("sliderGood") : t("sliderBest", { levels: (item.accept ?? []).map((l) => levels[l]).join(t("sliderOr")) })}
                    </span>
                    {item.why ? (printAnswer ? item.why : ` ${item.why}`) : ""}
                  </span>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {judge && allDone ? (
        <div className="flex flex-wrap items-center justify-between gap-3" aria-live="polite">
          <span className="text-ile-text font-semibold text-slate-700">{t("sliderJudgeScore", { n: matched, total: items.length })}</span>
          {matched < items.length ? (
            <button
              type="button"
              onClick={() => setLocked(new Set())}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-ile-small font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> {t("sliderTryAgain")}
            </button>
          ) : null}
        </div>
      ) : null}
      {!judge && (!printMode || note) ? (
        <p className="!m-0 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-ile-text text-indigo-900" aria-live="polite">
          {printMode ? note : summary ? `${summary}${note ? ` ${note}` : ""}` : t(scored ? "sliderScoreAll" : "sliderMoveAll")}
        </p>
      ) : null}
    </BlockCard>
  );
}

/** Room for the level buttons inside a card on a 360px phone, and the px one letter takes. */
const PHONE_ROW_PX = 232;
const LETTER_PX = 8.5;
const BUTTON_PADDING_PX = 18;

/**
 * How many level buttons fit side by side on a phone without breaking a word in half: all of
 * them when the longest word allows it, else two when that leaves no gap, else one per row.
 */
export function phoneColumns(levels: readonly string[]): number {
  const longest = Math.max(...levels.flatMap((level) => level.split(/\s+/)).map((word) => word.length));
  const fits = (cols: number) => longest * LETTER_PX + BUTTON_PADDING_PX <= PHONE_ROW_PX / cols;
  if (fits(levels.length)) return levels.length;
  return levels.length % 2 === 0 && fits(2) ? 2 : 1;
}

/** The range a total falls in: the one with the highest start at or below it. */
export function scoreBand<T extends { min: number }>(total: number, bands: readonly T[]): T | null {
  return [...bands].sort((a, b) => b.min - a.min).find((b) => total >= b.min) ?? null;
}
