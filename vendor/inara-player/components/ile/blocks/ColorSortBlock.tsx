"use client";

// Copied from inara-next components/ile/blocks/ColorSortBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { blockMaxPoints } from "@/vendor/inara-player/lib/ile/scoring";
import { COLOR_CLASSES } from "@/vendor/inara-player/lib/ile/palette";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";

type ColorSort = Extract<LessonBlock, { type: "color_sort" }>;

/**
 * Each item gets a coloured category. The learner picks for every item (and can change a pick),
 * then checks once: each item shows right or wrong with its `why`, a category's card lights up
 * in its colour when all its items are right, and the block is done. Points are per correct
 * item (see colorSortPoints); there is no retrying until everything is right.
 */
export default function ColorSortBlock({ block }: { block: ColorSort }) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const complete = isBlockComplete(block.id);
  const { prompt, categories, items } = block.data;
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const [picks, setPicks] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  useActivityAnswer(block.id, { picks, checked }, (saved) => {
    const raw = saved.picks && typeof saved.picks === "object" ? (saved.picks as Record<string, unknown>) : {};
    const kept: Record<string, string> = {};
    for (const item of items) {
      const c = raw[item.id];
      if (typeof c === "string" && byId.has(c)) kept[item.id] = c;
    }
    setPicks(kept);
    if (saved.checked === true && items.every((i) => kept[i.id])) {
      setChecked(true);
      if (!complete) markBlockComplete(block.id, { correct: items.every((i) => kept[i.id] === i.category_id), attempts: 1, answer: { picks: kept } });
    }
  });

  // A completed block with no picks of its own (finished before picks were saved, or the
  // solved replay) shows every item sorted correctly.
  const answerKey = complete && !checked;
  const shown: Record<string, string> = answerKey ? Object.fromEntries(items.map((i) => [i.id, i.category_id])) : picks;
  const revealed = checked || answerKey;

  const answeredAll = items.every((i) => shown[i.id]);
  const correctCount = items.filter((i) => shown[i.id] === i.category_id).length;

  const pick = (itemId: string, categoryId: string) => {
    if (revealed) return;
    setPicks((prev) => ({ ...prev, [itemId]: categoryId }));
  };
  const check = () => {
    if (!answeredAll || revealed) return;
    setChecked(true);
    if (!complete) {
      markBlockComplete(block.id, { correct: correctCount === items.length, attempts: 1, answer: { picks } });
    }
  };

  return (
    <BlockCard kind="color_sort" points={t("ptsTotal", { points: blockMaxPoints(block) })} hint={t("sortHint")} complete={complete}>
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}

      {/* The category cards: each lights up in its colour once all its items are right. */}
      <div className={`grid gap-2.5 ${categories.length <= 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
        {categories.map((c) => {
          const total = items.filter((i) => i.category_id === c.id).length;
          const right = revealed ? items.filter((i) => i.category_id === c.id && shown[i.id] === c.id).length : 0;
          const lit = revealed && total > 0 && right === total;
          const tone = COLOR_CLASSES[c.color];
          return (
            <div
              key={c.id}
              className={`flex flex-col items-center gap-1 rounded-xl border-2 px-3 py-3 text-center transition-all duration-500 ${
                lit ? `${tone.solid} scale-[1.03] shadow-lg` : tone.soft
              }`}
            >
              {c.icon ? <span className="text-[18px] leading-none" aria-hidden>{c.icon}</span> : null}
              <span className="text-ile-text font-bold">{c.label}</span>
              <span className={`text-ile-small font-semibold ${lit ? "text-white/90" : "opacity-70"}`}>
                {revealed ? t("sortCount", { n: right, total }) : "\u00a0"}
              </span>
            </div>
          );
        })}
      </div>

      <ul className="!m-0 flex list-none flex-col gap-2 !p-0">
        {items.map((item) => {
          const chosen = shown[item.id];
          const right = chosen === item.category_id;
          const correct = byId.get(item.category_id);
          return (
            <li key={item.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <span className="text-ile-text text-slate-800">{item.text}</span>
              <span className="flex flex-wrap gap-1.5" role="group" aria-label={item.text}>
                {categories.map((c) => {
                  const isChosen = chosen === c.id;
                  const tone = COLOR_CLASSES[c.color];
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={revealed}
                      aria-pressed={isChosen}
                      onClick={() => pick(item.id, c.id)}
                      className={`rounded-full border px-3 py-1 text-ile-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        isChosen ? tone.solid : chosen ? "border-slate-200 bg-white text-slate-400 hover:brightness-95" : `${tone.soft} hover:brightness-95`
                      }`}
                    >
                      {c.icon ? `${c.icon} ` : ""}
                      {c.label}
                    </button>
                  );
                })}
              </span>
              {revealed && chosen ? (
                <span className={`ile-fade-in flex items-start gap-1.5 text-ile-text ${right ? "text-emerald-800" : "text-amber-800"}`}>
                  {right ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                  <span>
                    <span className="font-semibold">{right ? t("sortRight") : t("sortWrong", { label: correct?.label ?? "" })}</span>
                    {item.why ? ` ${item.why}` : ""}
                  </span>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>

      {checked ? (
        <span className="text-ile-small font-semibold text-slate-700" aria-live="polite">
          {t("sortScore", { n: correctCount, total: items.length })}
        </span>
      ) : !answerKey ? (
        <div>
          <button
            type="button"
            onClick={check}
            disabled={!answeredAll}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {t("sortCheck")}
          </button>
        </div>
      ) : null}
    </BlockCard>
  );
}
