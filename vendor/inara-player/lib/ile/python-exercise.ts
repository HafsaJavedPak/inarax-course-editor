// Copied from inara-next lib/ile/python-exercise.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";

/**
 * Python exercises: a `python_repl` block with tests (see its schema). The learner must pass
 * every test, or skip after enough failed checks, before the part counts as done.
 */

type PythonRepl = Extract<LessonBlock, { type: "python_repl" }>;

export function isPythonExercise(block: LessonBlock): block is PythonRepl {
  return block.type === "python_repl" && (block.data.tests?.length ?? 0) > 0;
}

/** Each check after the first takes this share of the points off… */
export const EXERCISE_STEP = 0.25;
/** …down to this share, as long as the code passes in the end. */
export const EXERCISE_FLOOR = 0.25;

/**
 * Points for an exercise that passed on check number `checks`: full on the first, a quarter less
 * for each check after it, never below a quarter. A skipped exercise earns nothing. Coding takes
 * a few tries, so the graded blocks' rule (half on the second try, nothing after) would be harsh.
 */
export function exercisePoints(points: number, checks: number | undefined): number {
  const n = Math.max(1, checks ?? 1);
  return Math.floor(points * Math.max(EXERCISE_FLOOR, 1 - EXERCISE_STEP * (n - 1)));
}

/** What an exercise reports on completion, as `answer`. */
export type ExerciseAnswer = { passed: boolean; skipped?: boolean };

export function exercisePassed(answer: unknown): boolean {
  return (answer as Partial<ExerciseAnswer> | null | undefined)?.passed === true;
}
