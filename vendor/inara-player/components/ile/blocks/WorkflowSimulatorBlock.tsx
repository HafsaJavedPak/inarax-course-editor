"use client";

// Copied from inara-next components/ile/blocks/WorkflowSimulatorBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useState } from "react";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { EXPLORE_POINTS } from "@/vendor/inara-player/lib/ile/scoring";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";
import {
  allSlotsChosen,
  runWorkflow,
  type WorkflowRunResult,
} from "@/vendor/inara-player/lib/ile/simulators/workflow-sim";

type WorkflowBlock = Extract<LessonBlock, { type: "workflow_simulator" }>;

/** The best-scoring option at every step. */
function bestChoices(slots: WorkflowBlock["data"]["slots"]): Record<string, string> {
  return Object.fromEntries(
    slots.map((slot) => [slot.id, slot.options.reduce((best, o) => (o.score > best.score ? o : best)).id]),
  );
}

export default function WorkflowSimulatorBlock({ block }: { block: WorkflowBlock }) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  const complete = isBlockComplete(block.id);
  const { slots, tests } = block.data;
  const actionLabel = block.data.action_label ?? t("workflowAction");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [result, setResult] = useState<WorkflowRunResult | null>(null);
  // Saved as the picks and whether they were run; the run is repeated against the slots and
  // test data as they are now.
  useActivityAnswer(block.id, { choices, ran: result !== null }, (saved) => {
    const raw = saved.choices && typeof saved.choices === "object" ? (saved.choices as Record<string, unknown>) : {};
    const kept: Record<string, string> = {};
    for (const slot of slots) {
      const id = raw[slot.id];
      if (typeof id === "string" && slot.options.some((o) => o.id === id)) kept[slot.id] = id;
    }
    setChoices(kept);
    if (saved.ran === true && allSlotsChosen(slots, kept)) {
      setResult(runWorkflow(slots, kept, tests));
      if (!complete) markBlockComplete(block.id);
    }
  });
  // Printed, the best option is picked at every step and that workflow's run on the test data
  // is shown, with no Run button.
  const printMode = useLessonPrintMode();
  const picked = printMode ? bestChoices(slots) : choices;
  const shownResult = printMode ? runWorkflow(slots, picked, tests) : result;

  const ready = allSlotsChosen(slots, choices);

  const choose = (slotId: string, optionId: string) => {
    setChoices((prev) => ({ ...prev, [slotId]: optionId }));
    setResult(null);
  };

  const run = () => {
    if (!ready) return;
    const next = runWorkflow(slots, choices, tests);
    setResult(next);
    if (!complete) markBlockComplete(block.id);
  };

  return (
    <BlockCard
      kind="workflow_simulator"
      points={t("ptsTotal", { points: EXPLORE_POINTS })}
      hint={t("workflowHint")}
      complete={complete}
    >
      {block.data.title ? (
        <div className="font-heading text-ile-text font-bold leading-snug text-slate-900">
          {block.data.title}
        </div>
      ) : null}
      {block.data.subtitle ? (
        <p className="text-ile-text text-slate-600">{block.data.subtitle}</p>
      ) : null}

      {/* Mini flow diagram */}
      <ol className="flex flex-wrap items-center gap-2 text-ile-text" aria-label={t("workflowFlow")}>
        {slots.map((slot, i) => {
          const opt = slot.options.find((o) => o.id === picked[slot.id]);
          return (
            <li key={slot.id} className="flex items-center gap-2">
              {i > 0 ? <span className="inline-block text-slate-300 rtl:-scale-x-100">→</span> : null}
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700">
                {slot.emoji} {opt?.label ?? "…"}
              </span>
            </li>
          );
        })}
        <li className="flex items-center gap-2">
          <span className="inline-block text-slate-300 rtl:-scale-x-100">→</span>
          <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-medium text-indigo-800">
            {actionLabel}
          </span>
        </li>
      </ol>

      <div className="flex flex-col gap-4">
        {slots.map((slot) => (
          <fieldset key={slot.id} className="space-y-2">
            <legend className="text-ile-text font-semibold text-slate-800">
              {slot.emoji} {slot.label}
            </legend>
            <div className="flex flex-wrap gap-2">
              {slot.options.map((opt) => {
                const active = picked[slot.id] === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => choose(slot.id, opt.id)}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1.5 text-ile-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
                      active
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      {printMode ? null : (
        <button
          type="button"
          onClick={run}
          disabled={!ready}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          {t("workflowRun")}
        </button>
      )}

      {shownResult ? (
        <div className="flex flex-col gap-3" aria-live="polite">
          {shownResult.tests.map((tr) => {
            const test = tests.find((x) => x.id === tr.testId);
            return (
              <div
                key={tr.testId}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-3"
              >
                <div className="mb-2 text-ile-text font-semibold text-slate-800">
                  {test?.message}
                </div>
                <ul className="space-y-1 text-ile-text">
                  {tr.lines.map((line, i) => (
                    <li
                      key={i}
                      className={line.ok ? "text-emerald-700" : "text-rose-700"}
                    >
                      {line.text}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div
            className={`rounded-xl border px-4 py-3 text-ile-text ${
              shownResult.perfect
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : "border-amber-200 bg-amber-50 text-amber-950"
            }`}
          >
            {shownResult.perfect
              ? block.data.perfect_verdict || t("workflowPerfect")
              : (
                  <>
                    <p className="mb-2 font-semibold">
                      {block.data.imperfect_verdict || t("workflowImperfect")}
                    </p>
                    <ul className="list-disc space-y-1 ps-5">
                      {shownResult.issues.map((issue) => (
                        <li key={issue.slotId}>
                          {issue.emoji} {issue.label}: {issue.issue}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
          </div>
        </div>
      ) : null}
    </BlockCard>
  );
}
