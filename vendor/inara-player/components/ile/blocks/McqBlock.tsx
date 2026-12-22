"use client";

// Copied from inara-next components/ile/blocks/McqBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useState } from "react";
import { Check, X } from "lucide-react";
import { isMultiSelectMcq, mcqCorrectIndices, type LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { blockEarnedPoints, blockHintedMaxPoints } from "@/vendor/inara-player/lib/ile/scoring";
import { mcqHints } from "@/vendor/inara-player/lib/ile/hints";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BlockButton, BlockCard, BlockFeedback, HelpButton, HelpNotes } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { useBlockHints } from "@/vendor/inara-player/components/ile/useBlockHints";

const LETTERS = "ABCDEFGHIJ";

function sameSet(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

export default function McqBlock({ block }: { block: Extract<LessonBlock, { type: "mcq" }> }) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete, getBlockResult, answerKeyMode } =
    useLessonProgress();
  const multi = isMultiSelectMcq(block.data);
  const correct = mcqCorrectIndices(block.data);
  const [selected, setSelected] = useState<number[]>([]);
  /** The current selection has been submitted; changing it clears the marks. */
  const [checked, setChecked] = useState(false);
  const [wrongTries, setWrongTries] = useState(0);
  const complete = isBlockComplete(block.id);
  const storedResult = getBlockResult(block.id);

  const [hintsUsed, takeHint] = useBlockHints(block.id, mcqHints(block, 0).total);
  const hints = mcqHints(block, hintsUsed);
  /** The learner's picks with the hints applied: crossed-out options dropped, ticked ones added. */
  const picks = (raw: number[]) =>
    [...new Set([...raw.filter((i) => !hints.crossed.has(i)), ...hints.ticked])].sort((a, b) => a - b);
  const current = picks(selected);

  const wrongNow = checked && !complete && !sameSet(current, correct);
  // Select-all where every pick is right but some are missing: every pick shows a green tick, so
  // "some are wrong" would contradict the screen (a learner reported it as not accepting right answers).
  const wrongMessage = !multi
    ? "mcqWrong"
    : current.every((i) => correct.includes(i))
      ? "mcqMultiMissing"
      : "mcqMultiWrong";

  // What was actually earned (full on first try, reduced after a retry or a hint).
  const resolvedAttempts = storedResult?.attempts ?? (wrongTries + 1);
  const resolvedHints = storedResult?.hintsUsed ?? hintsUsed;
  // Replaying a solved lesson: the stored result is usually absent, so `attempts` would default
  // to 1 and claim full marks even where a retry had reduced them. Say "completed" instead.
  const pointsUnknown = answerKeyMode && storedResult == null;
  const earnedPoints = blockEarnedPoints(block, {
    blockId: block.id,
    correct: true,
    attempts: resolvedAttempts,
    hintsUsed: resolvedHints,
  });
  const doneLabel = pointsUnknown
    ? t("completed")
    : earnedPoints < block.data.points
      ? t("pointsOf", { earned: earnedPoints, max: block.data.points })
      : t("points", { earned: earnedPoints });
  const worth = blockHintedMaxPoints(block, hintsUsed);
  // A crossed-out or ticked option shows for itself; only the count needs saying.
  const hintNotes = hints.steps.flatMap((step) => (step.kind === "count" ? [t("hintRightCount", { n: hints.rightCount })] : []));

  const toggle = (index: number) => {
    if (complete || hints.crossed.has(index) || hints.ticked.has(index)) return;
    // With one right answer, tapping an option is the answer: no separate Submit to press.
    if (!multi) {
      setSelected([index]);
      submit([index]);
      return;
    }
    setChecked(false);
    setSelected((prev) =>
      multi
        ? prev.includes(index)
          ? prev.filter((i) => i !== index)
          : [...prev, index].sort((a, b) => a - b)
        : [index],
    );
  };

  const submit = (raw: number[] = selected) => {
    const picked = picks(raw);
    if (picked.length === 0) return;
    setChecked(true);
    if (!sameSet(picked, correct)) {
      setWrongTries((n) => n + 1);
      return;
    }
    markBlockComplete(block.id, {
      correct: true,
      attempts: wrongTries + 1,
      hintsUsed,
      answer: multi ? { selectedIndices: picked } : { selectedIndex: picked[0] },
    });
  };

  const hint = () => {
    takeHint();
    // The marks described the picks before the hint changed them.
    setChecked(false);
  };

  return (
    <BlockCard
      kind="mcq"
      hint={multi ? t("mcqHintMulti") : t("mcqHint")}
      help={
        <HelpButton
          used={hints.used}
          total={hints.total}
          cost={worth - blockHintedMaxPoints(block, hintsUsed + 1)}
          next={hints.next ? t(hints.next.kind === "cross" ? "hintNextCross" : hints.next.kind === "tick" ? "hintNextTick" : "hintNextCount") : ""}
          onHelp={hint}
        />
      }
      points={
        hintsUsed > 0
          ? t("ptsNowOf", { now: worth, max: block.data.points })
          : t("ptsTotal", { points: block.data.points })
      }
      complete={complete}
      doneLabel={doneLabel}
    >
      <div className="flex flex-col gap-1.5">
        <div className="font-heading text-ile-text font-bold text-slate-900">{block.data.question}</div>
      </div>
      <div role={multi ? "group" : "radiogroup"} className="flex flex-col gap-2.5">
        {block.data.options.map((option, index) => {
          const isPicked = current.includes(index);
          const isKey = correct.includes(index);
          const isCrossed = !complete && hints.crossed.has(index);
          // Once solved the key is shown. After a wrong check each pick is marked right or
          // wrong, but options the learner did not pick stay unmarked so a retry still means something.
          const state = complete
            ? isKey
              ? "right"
              : "idle"
            : isCrossed
              ? "crossed"
              : hints.ticked.has(index)
                ? "right"
                : checked && isPicked
                  ? isKey
                    ? "right"
                    : "wrong"
                  : isPicked
                    ? "picked"
                    : "idle";
          const row = {
            right: "border-emerald-500 bg-emerald-50 text-emerald-900",
            wrong: "border-amber-500 bg-amber-50 text-amber-900",
            picked: "border-indigo-500 bg-indigo-50 text-indigo-900",
            crossed: "border-slate-200 bg-slate-50 text-slate-400 line-through",
            idle: complete
              ? "border-slate-200 bg-white text-slate-500"
              : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40",
          }[state];
          const badge = {
            right: "bg-emerald-600 text-white",
            wrong: "bg-amber-500 text-white",
            picked: "bg-indigo-600 text-white",
            crossed: "bg-slate-100 text-slate-400",
            idle: "bg-slate-100 text-slate-600",
          }[state];
          const locked = complete || state === "crossed" || hints.ticked.has(index);
          return (
            <button
              key={index}
              type="button"
              role={multi ? "checkbox" : "radio"}
              aria-checked={isPicked}
              disabled={locked}
              onClick={() => toggle(index)}
              className={`flex w-full items-center gap-3.5 rounded-xl border-[1.5px] px-3.5 py-3 text-start text-ile-text transition-colors ${row} ${
                locked ? "cursor-default" : "cursor-pointer"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center text-ile-small font-bold ${badge} ${
                  multi ? "rounded-md" : "rounded-full"
                }`}
              >
                {LETTERS[index] ?? index + 1}
              </span>
              <span className="flex-1">{option}</span>
              {state === "right" ? (
                <Check className="h-[18px] w-[18px] shrink-0 text-emerald-600" strokeWidth={2.5} aria-hidden />
              ) : state === "wrong" ? (
                <X className="h-[18px] w-[18px] shrink-0 text-amber-600" strokeWidth={2.5} aria-hidden />
              ) : null}
            </button>
          );
        })}
      </div>
      {!complete ? <HelpNotes notes={hintNotes} /> : null}
      {multi && !complete && !checked ? (
        <BlockButton onClick={() => submit()} disabled={current.length === 0}>
          {t("submitAnswer")}
        </BlockButton>
      ) : null}
      {wrongNow ? <BlockFeedback tone="warn">{t(wrongMessage)}</BlockFeedback> : null}
      {complete && block.data.explanation ? (
        <BlockFeedback tone="good">{block.data.explanation}</BlockFeedback>
      ) : null}
    </BlockCard>
  );
}
