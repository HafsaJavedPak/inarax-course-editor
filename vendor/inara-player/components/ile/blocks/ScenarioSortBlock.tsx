"use client";

// Copied from inara-next components/ile/blocks/ScenarioSortBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { Fragment, useMemo, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { blockMaxPoints } from "@/vendor/inara-player/lib/ile/scoring";
import { COLOR_CLASSES } from "@/vendor/inara-player/lib/ile/palette";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";

type ScenarioSort = Extract<LessonBlock, { type: "scenario_sort" }>;

/**
 * Pick a scenario, give each of its items a category, then compare with the expert view.
 * After comparing, the picks lock: the expert's category is filled in, a different pick is
 * outlined, and each item shows why. Picks are kept per scenario, so switching back and forth
 * doesn't lose work. Completes on the first comparison.
 */
export default function ScenarioSortBlock({ block }: { block: ScenarioSort }) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const complete = isBlockComplete(block.id);
  // Printed, every scenario is laid out in turn, compared, with the expert's pick on each item.
  const printMode = useLessonPrintMode();
  const { prompt, categories, scenarios, footnote } = block.data;
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [compared, setCompared] = useState<Set<string>>(new Set());
  useActivityAnswer(block.id, { scenario: scenarioId, picks, compared: [...compared] }, (saved) => {
    const itemIds = new Set(scenarios.flatMap((s) => s.items.map((i) => i.id)));
    const raw = saved.picks && typeof saved.picks === "object" ? (saved.picks as Record<string, unknown>) : {};
    const keptPicks = Object.fromEntries(
      Object.entries(raw).filter(([id, c]) => itemIds.has(id) && typeof c === "string" && byId.has(c)),
    ) as Record<string, string>;
    const keptCompared = Array.isArray(saved.compared)
      ? saved.compared.filter((id): id is string => scenarios.some((s) => s.id === id))
      : [];
    const current = scenarios.find((s) => s.id === saved.scenario) ?? scenarios[0];
    setScenarioId(current.id);
    setPicks(keptPicks);
    setCompared(new Set(keptCompared));
    if (keptCompared.length && !complete) markBlockComplete(block.id, { answer: { scenario: current.id, picks: keptPicks } });
  });

  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  const isCompared = compared.has(scenario.id);
  const allPicked = scenario.items.every((i) => picks[i.id]);

  const compare = () => {
    setCompared((prev) => new Set(prev).add(scenario.id));
    if (!complete) markBlockComplete(block.id, { answer: { scenario: scenario.id, picks } });
  };
  const reset = () => {
    setPicks((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !scenario.items.some((i) => i.id === id))));
    setCompared((prev) => {
      const next = new Set(prev);
      next.delete(scenario.id);
      return next;
    });
  };

  return (
    <BlockCard kind="scenario_sort" points={t("ptsTotal", { points: blockMaxPoints(block) })} hint={t("scenarioHint")} complete={complete}>
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}

      <div className={printMode ? "hidden" : "flex flex-wrap gap-2"} role="group" aria-label={t("scenarioChoose")}>
        {scenarios.map((s) => {
          const active = s.id === scenario.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={active}
              onClick={() => setScenarioId(s.id)}
              className={`rounded-full border px-3.5 py-1.5 text-ile-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
              }`}
            >
              {s.icon ? `${s.icon} ` : ""}
              {s.label}
              {compared.has(s.id) ? <Check className="ms-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden /> : null}
            </button>
          );
        })}
      </div>

      {(printMode ? scenarios : [scenario]).map((s) => {
        const sCompared = printMode || compared.has(s.id);
        return (
          <Fragment key={s.id}>
            {printMode ? (
              <span className="self-start rounded-full border border-indigo-600 bg-indigo-600 px-3.5 py-1.5 text-ile-small font-semibold text-white">
                {s.icon ? `${s.icon} ` : ""}
                {s.label}
              </span>
            ) : null}
            <ul className="!m-0 flex list-none flex-col gap-2 !p-0">
              {s.items.map((item) => {
                const chosen = printMode ? item.category_id : picks[item.id];
                const agrees = chosen === item.category_id;
                const expert = byId.get(item.category_id);
                return (
                  <li key={item.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                    <span className="text-ile-text text-slate-800">{item.text}</span>
                    <span className="flex flex-wrap gap-1.5" role="group" aria-label={item.text}>
                      {categories.map((c) => {
                        const tone = COLOR_CLASSES[c.color];
                        const isChosen = chosen === c.id;
                        const isExpert = sCompared && item.category_id === c.id;
                        const isOther = sCompared && isChosen && !isExpert;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={sCompared}
                            aria-pressed={isChosen}
                            onClick={() => setPicks((prev) => ({ ...prev, [item.id]: c.id }))}
                            className={`rounded-full border px-3 py-1 text-ile-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                              isExpert
                                ? tone.solid
                                : isOther
                                  ? "border-dashed border-slate-400 bg-white text-slate-500 line-through"
                                  : isChosen
                                    ? tone.solid
                                    : sCompared
                                      ? "border-slate-200 bg-white text-slate-400"
                                      : `${tone.soft} hover:brightness-95`
                            }`}
                          >
                            {c.icon ? `${c.icon} ` : ""}
                            {c.label}
                          </button>
                        );
                      })}
                    </span>
                    {sCompared ? (
                      <span className={`ile-fade-in flex items-start gap-1.5 text-ile-text ${agrees ? "text-emerald-800" : "text-slate-700"}`}>
                        {agrees ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : null}
                        <span>
                          {agrees ? null : <span className="font-semibold">{t("scenarioExpert", { label: expert?.label ?? "" })} </span>}
                          {item.why ?? ""}
                        </span>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {sCompared ? (
              <div className="ile-fade-in flex flex-col gap-3" aria-live="polite">
                <div className={`grid gap-2.5 ${categories.length === 2 ? "grid-cols-2" : categories.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
                  {categories.map((c) => (
                    <div key={c.id} className={`flex flex-col items-center gap-0.5 rounded-xl border-2 px-3 py-3 text-center ${COLOR_CLASSES[c.color].soft}`}>
                      <span className="text-[26px] font-extrabold leading-none">{s.items.filter((i) => i.category_id === c.id).length}</span>
                      <span className="text-ile-text font-semibold">{c.summary ?? c.label}</span>
                    </div>
                  ))}
                </div>
                {s.closing ? <p className="text-ile-text text-slate-600">{s.closing}</p> : null}
              </div>
            ) : null}
          </Fragment>
        );
      })}

      <div className={printMode ? "hidden" : "flex flex-wrap items-center gap-2"}>
        <button
          type="button"
          onClick={compare}
          disabled={!allPicked || isCompared}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {t("scenarioCompare")}
        </button>
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-ile-small font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          <RotateCcw className="h-4 w-4" aria-hidden /> {t("scenarioReset")}
        </button>
      </div>

      {footnote ? <p className="text-ile-small leading-relaxed text-slate-500">{footnote}</p> : null}
    </BlockCard>
  );
}
