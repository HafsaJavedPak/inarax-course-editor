"use client";

// Copied from inara-next components/ile/blocks/DecisionTreeBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { blockMaxPoints } from "@/vendor/inara-player/lib/ile/scoring";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";

type DecisionTree = Extract<LessonBlock, { type: "decision_tree" }>;
type Answer = "yes" | "no";

const TONE = {
  good: { icon: "✅", box: "border-emerald-300 bg-emerald-50 text-emerald-950" },
  caution: { icon: "🟠", box: "border-amber-300 bg-amber-50 text-amber-950" },
  stop: { icon: "⛔", box: "border-rose-300 bg-rose-50 text-rose-950" },
} as const;

/**
 * One yes/no question at a time. A question's exit answer ends the walk on its outcome;
 * passing every question lands on the final outcome. The answers so far stay visible as
 * chips. Completes on the first outcome reached; "Try another" starts over.
 */
export default function DecisionTreeBlock({ block }: { block: DecisionTree }) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const complete = isBlockComplete(block.id);
  const { prompt, questions, outcomes, final_outcome_id } = block.data;

  const [answers, setAnswers] = useState<Answer[]>([]);
  const [outcomeId, setOutcomeId] = useState<string | null>(null);
  // Saved as the answers alone; the walk is replayed against the tree as it is now, so an edited
  // tree never shows an outcome its questions no longer lead to.
  useActivityAnswer(block.id, { answers }, (saved) => {
    if (!Array.isArray(saved.answers)) return;
    const kept: Answer[] = [];
    let end: string | null = null;
    for (const a of saved.answers) {
      const q = questions[kept.length];
      if (!q || (a !== "yes" && a !== "no")) break;
      kept.push(a);
      const exit = q.exit;
      end = exit && exit.on === a ? exit.outcome_id : kept.length === questions.length ? final_outcome_id : null;
      if (end) break;
    }
    setAnswers(kept);
    setOutcomeId(end);
    if (end && !complete) markBlockComplete(block.id, { answer: { answers: kept, outcome: end } });
  });

  const current = outcomeId ? null : questions[answers.length];
  const outcome = outcomeId ? outcomes.find((o) => o.id === outcomeId) : null;

  const answer = (a: Answer) => {
    if (!current) return;
    const next = [...answers, a];
    setAnswers(next);
    const end = current.exit?.on === a ? current.exit.outcome_id : next.length === questions.length ? final_outcome_id : null;
    if (end) {
      setOutcomeId(end);
      if (!complete) markBlockComplete(block.id, { answer: { answers: next, outcome: end } });
    }
  };
  const restart = () => {
    setAnswers([]);
    setOutcomeId(null);
  };

  // Printed: the whole tree at once. Every question with where each answer leads (the next
  // question, or an outcome), then every outcome an answer can reach, in full.
  if (printMode) {
    const findOutcome = (id: string) => outcomes.find((o) => o.id === id);
    /** The index of the question an answer moves on to, or the outcome it ends on. */
    const leadsTo = (i: number, a: Answer) => {
      const q = questions[i];
      if (q.exit?.on === a) return findOutcome(q.exit.outcome_id);
      return i + 1 < questions.length ? i + 1 : findOutcome(final_outcome_id);
    };
    const reachable = outcomes.filter(
      (o) => o.id === final_outcome_id || questions.some((q) => q.exit?.outcome_id === o.id),
    );
    return (
      <BlockCard kind="decision_tree" points={t("ptsTotal", { points: blockMaxPoints(block) })} complete={complete}>
        {prompt ? (
          <div className={BLOCK_BODY_TEXT}>
            <Markdown content={prompt} variant="lesson" />
          </div>
        ) : null}
        <div className="flex flex-col gap-3">
          {questions.map((q, i) => (
            <div key={q.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-4">
              <span className="text-ile-small font-semibold uppercase tracking-wide text-indigo-600">
                {t("treeQuestion", { n: i + 1, total: questions.length })}
              </span>
              <p className="text-ile-text font-semibold leading-snug text-slate-900">{q.text}</p>
              {q.hint ? <p className="text-ile-text text-slate-500">{q.hint}</p> : null}
              <div className="flex flex-col gap-2">
                {(["yes", "no"] as const).map((a) => {
                  const next = leadsTo(i, a);
                  return (
                    <div key={a} className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-ile-small font-semibold ${
                          a === "yes" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {t(a === "yes" ? "treeYes" : "treeNo")}
                      </span>
                      <span className="inline-block text-slate-400 rtl:-scale-x-100" aria-hidden>
                        →
                      </span>
                      {typeof next === "number" ? (
                        <span className="text-ile-small font-semibold text-slate-700">
                          {t("treeQuestion", { n: next + 1, total: questions.length })}
                        </span>
                      ) : next ? (
                        <span className={`rounded-lg border px-2.5 py-0.5 text-ile-small font-semibold ${TONE[next.tone].box}`}>
                          <span aria-hidden>{TONE[next.tone].icon} </span>
                          {next.title}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {reachable.map((o) => (
            <div key={o.id} className={`flex flex-col gap-1.5 rounded-xl border-2 px-4 py-4 ${TONE[o.tone].box}`}>
              <p className="text-ile-text font-bold leading-snug">
                <span aria-hidden>{TONE[o.tone].icon} </span>
                {o.title}
              </p>
              <p className="text-ile-text">{o.body}</p>
            </div>
          ))}
        </div>
      </BlockCard>
    );
  }

  return (
    <BlockCard kind="decision_tree" points={t("ptsTotal", { points: blockMaxPoints(block) })} hint={t("treeHint")} complete={complete}>
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}

      {answers.length ? (
        <div className="flex flex-wrap gap-1.5">
          {answers.map((a, i) => (
            <span
              key={i}
              className={`rounded-full border px-2.5 py-0.5 text-ile-small font-semibold ${
                a === "yes" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              {t("treeStep", { n: i + 1, answer: t(a === "yes" ? "treeYes" : "treeNo") })}
            </span>
          ))}
        </div>
      ) : null}

      {current ? (
        <div key={current.id} className="ile-fade-in flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-4">
          <span className="text-ile-small font-semibold uppercase tracking-wide text-indigo-600">
            {t("treeQuestion", { n: answers.length + 1, total: questions.length })}
          </span>
          <p className="text-ile-text font-semibold leading-snug text-slate-900">{current.text}</p>
          {current.hint ? <p className="text-ile-text text-slate-500">{current.hint}</p> : null}
          <div className="flex gap-2">
            {(["yes", "no"] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => answer(a)}
                className="min-w-20 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-ile-small font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                {t(a === "yes" ? "treeYes" : "treeNo")}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {outcome ? (
        <div className={`ile-fade-in flex flex-col gap-1.5 rounded-xl border-2 px-4 py-4 ${TONE[outcome.tone].box}`} aria-live="polite">
          <p className="text-ile-text font-bold leading-snug">
            <span aria-hidden>{TONE[outcome.tone].icon} </span>
            {outcome.title}
          </p>
          <p className="text-ile-text">{outcome.body}</p>
        </div>
      ) : null}

      {answers.length ? (
        <div>
          <button
            type="button"
            onClick={restart}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-ile-small font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden /> {t("treeRestart")}
          </button>
        </div>
      ) : null}
    </BlockCard>
  );
}
