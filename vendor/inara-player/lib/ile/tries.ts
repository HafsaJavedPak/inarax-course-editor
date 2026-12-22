// Copied from inara-next lib/ile/tries.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { isBlockAnswerCorrect } from "@/vendor/inara-player/lib/ile/scoring";

/**
 * Checks a learner gets on Put in Order and Sort into groups. Right on the first earns full
 * points, on the second half; a second wrong check shows the answer, for 0 points, and counts the
 * activity done so the learner can review it and move on instead of being stuck (QA, 2026-11-25).
 */
export const MAX_TRIES = 2;

/**
 * Whether a completed activity ended with the answer shown rather than solved. The stored
 * `correct` flag decides when present: re-checking a solved answer against a key the content team
 * has since corrected would wrongly show it as revealed. Only results without the flag (older
 * saves) fall back to checking the answer.
 */
export function wasAnswerRevealed(
  block: LessonBlock,
  result: { correct?: boolean; answer?: unknown } | null | undefined,
): boolean {
  if (!result) return false;
  if (typeof result.correct === "boolean") return !result.correct;
  return result.answer !== undefined && !isBlockAnswerCorrect(block, result.answer);
}
