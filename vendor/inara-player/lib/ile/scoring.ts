// Copied from inara-next lib/ile/scoring.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Interactive Lesson points — scoring rules.
 *
 * Point VALUES come from the canonical lesson content the server re-reads, and
 * CORRECTNESS is recomputed server-side from the learner's submitted answer
 * against the canonical answer key (`sectionEarnedPoints` ignores any client
 * `correct` flag). Only `attempts` (the first-try multiplier) is client-asserted,
 * so a learner who answered correctly could at most claim full instead of the
 * retry-reduced amount — they cannot earn points without submitting the right
 * answer. `hintsUsed` is client-asserted the same way, with the same bound: claiming fewer
 * hints can at most restore the full amount. See the "Interactive lesson points (ILE)" section of
 * `docs/lesson-ui-data-contract.md`.
 */

import { isMultiSelectMcq, mcqCorrectIndices, type LessonBlock, type LessonSection } from "@/vendor/inara-player/lib/lesson-content/schema";
import { hintCount, hintedPoints } from "@/vendor/inara-player/lib/ile/hints";
import { exercisePassed, exercisePoints, isPythonExercise } from "@/vendor/inara-player/lib/ile/python-exercise";

/** Policy knobs. Change here only. */
export const LESSON_OPEN_BONUS = 5; // once per lesson, on first open
export const RETRY_FACTOR = 0.5; // graded block, correct on the second attempt; later attempts earn 0
export const EXPLORE_POINTS = 5; // completing an explore / no-right-answer block

/** Graded blocks have a right answer and earn a first-try bonus. */
const GRADED_TYPES = new Set<LessonBlock["type"]>([
  "mcq",
  "categorization",
  "sequencing",
  "fill_blank",
  "color_sort",
]);

/** Explore blocks are completion-only — flat points, no first-try concept. */
const EXPLORE_TYPES = new Set<LessonBlock["type"]>([
  "image_hotspot",
  "flip_cards",
  "accordion_tabs",
  "stepped_timeline",
  "wheel_diagram",
  "nested_layers",
  "format_switcher",
  "image_switcher",
  "vertical_roadmap",
  "add_next_layer",
  "context_window_slider",
  "cliche_highlighter",
  "tokenizer_playground",
  "be_the_model",
  "workflow_simulator",
  "agent_simulator",
  "dual_chatbot",
  "data_sandbox",
  "checklist",
  "free_response",
  "quick_question",
  "tile_reveal",
  "slider_set",
  "scenario_sort",
  "spot_the_errors",
  "decision_tree",
  "prompt_builder",
  "filter_compare",
  "train_model",
  "meaning_map",
]);

/**
 * Tabs are optional reading: they never gate a part, so they carry no points either.
 * A part is scored once, when its REQUIRED blocks are done, so points on an optional
 * block would depend on whether the learner happened to open it first.
 */
function isUnscoredTabs(block: LessonBlock): boolean {
  return block.type === "accordion_tabs" && block.data.display === "tabs";
}

/** What the client reports for a single completed block. */
export type BlockResult = {
  blockId: string;
  /** Graded blocks only, client-asserted; IGNORED for scoring (server recomputes from `answer`). */
  correct?: boolean;
  /** Attempts taken; 1 = first try. Client-asserted (first-try multiplier only). */
  attempts?: number;
  /** Hints used (lib/ile/hints.ts). Client-asserted like `attempts`, capped at the block's hint count. */
  hintsUsed?: number;
  /** The learner's submitted answer, validated server-side. Shape per block type:
   *  mcq {selectedIndex}, sequencing {order}, categorization {placements}, fill_blank {selections},
   *  color_sort {picks}. */
  answer?: unknown;
};

/** Max points a block can yield (its full, first-try value). */
export function blockMaxPoints(block: LessonBlock): number {
  switch (block.type) {
    case "mcq":
      return block.data.points;
    case "sequencing":
      return block.data.points;
    case "categorization":
      return block.data.points_per_match * block.data.items.length;
    case "fill_blank":
      return block.data.points_per_blank * block.data.blanks.length;
    case "color_sort":
      return block.data.points_per_item * block.data.items.length;
    case "accordion_tabs":
      return isUnscoredTabs(block) ? 0 : EXPLORE_POINTS;
    case "image_hotspot":
      // No hotspots: just an image, nothing to complete.
      return block.data.hotspots.length === 0 ? 0 : EXPLORE_POINTS;
    case "flip_cards":
    case "stepped_timeline":
    case "wheel_diagram":
    case "nested_layers":
    case "format_switcher":
    case "image_switcher":
    case "add_next_layer":
    case "context_window_slider":
    case "cliche_highlighter":
    case "tokenizer_playground":
    case "be_the_model":
    case "workflow_simulator":
    case "agent_simulator":
    case "dual_chatbot":
    case "data_sandbox":
    case "checklist":
    case "free_response":
    case "train_model":
    case "quick_question":
    case "slider_set":
    case "scenario_sort":
    case "spot_the_errors":
    case "decision_tree":
    case "prompt_builder":
      return EXPLORE_POINTS;
    case "vertical_roadmap":
    case "filter_compare":
    case "meaning_map":
    case "tile_reveal":
      return 0; // optional, like tabs: never gates, so never scores
    case "python_repl":
      // An exercise (one with tests) gates and scores; plain practice is optional like tabs.
      return isPythonExercise(block) ? block.data.points : 0;
    case "rich_text":
    case "image":
    case "workplace_scenario":
    case "card_grid":
    case "compare_columns":
    case "project_export":
      return 0;
  }
}

/**
 * What a graded block is worth before it is answered, after the hints used so far. Shown on the
 * block's points badge, and the base the retry rule then applies to.
 */
export function blockHintedMaxPoints(block: LessonBlock, hintsUsed: number | undefined): number {
  return hintedPoints(blockMaxPoints(block), hintsUsed, hintCount(block));
}

/**
 * Points for a graded block answered correctly on attempt `attempts`: full on the first try,
 * `RETRY_FACTOR` of it on the second, nothing after that. Only one retry is credited because
 * a learner who clicks through every wrong option of a 4-option MCQ would otherwise be
 * guaranteed half marks by elimination. Hints come off first: one hint of two on a 10-point
 * question leaves 5, and a right answer on the second try then earns 2.
 */
function gradedPoints(block: LessonBlock, attempts: number | undefined, hintsUsed: number | undefined): number {
  const max = blockHintedMaxPoints(block, hintsUsed);
  const n = attempts ?? 1;
  if (n <= 1) return max;
  if (n === 2) return Math.floor(max * RETRY_FACTOR);
  return 0;
}

/**
 * CLIENT-DISPLAY ONLY: points to show in-block, trusting the caller's `correct`.
 * The server does NOT use this for crediting (see `sectionEarnedPoints`).
 */
export function blockEarnedPoints(block: LessonBlock, result: BlockResult): number {
  if (EXPLORE_TYPES.has(block.type)) {
    return blockMaxPoints(block); // completion is the only requirement
  }
  if (block.type === "color_sort") return colorSortPoints(block, result.answer);
  if (isPythonExercise(block)) return exercisePassed(result.answer) ? exercisePoints(block.data.points, result.attempts) : 0;
  if (GRADED_TYPES.has(block.type)) {
    if (!result.correct) return 0;
    return gradedPoints(block, result.attempts, result.hintsUsed);
  }
  return 0; // content blocks
}

/**
 * A colour sort is answered once and credited per item: `points_per_item` for each item put in
 * its right category. It used to be all-or-nothing, with "Try again" on the wrong ones until
 * everything was right, which made learners re-enter answers just to be allowed on.
 */
export function colorSortPoints(block: Extract<LessonBlock, { type: "color_sort" }>, answer: unknown): number {
  const picks = (answer as { picks?: Record<string, unknown> })?.picks;
  if (!picks || typeof picks !== "object") return 0;
  return block.data.items.filter((item) => picks[item.id] === item.category_id).length * block.data.points_per_item;
}

/** Did the learner's submitted answer match the block's canonical answer key? */
export function isBlockAnswerCorrect(block: LessonBlock, answer: unknown): boolean {
  switch (block.type) {
    case "mcq": {
      const correct = mcqCorrectIndices(block.data);
      if (isMultiSelectMcq(block.data)) {
        const picked = (answer as { selectedIndices?: unknown })?.selectedIndices;
        return (
          Array.isArray(picked) &&
          picked.length === correct.length &&
          new Set(picked).size === picked.length &&
          picked.every((i) => correct.includes(i as number))
        );
      }
      const a = answer as { selectedIndex?: number } | undefined;
      return a?.selectedIndex === correct[0];
    }
    case "sequencing": {
      const order = (answer as { order?: unknown })?.order;
      return (
        Array.isArray(order) &&
        order.length === block.data.correct_order.length &&
        order.every((id, i) => id === block.data.correct_order[i])
      );
    }
    case "categorization": {
      const placements = (answer as { placements?: Record<string, unknown> })?.placements;
      if (!placements || typeof placements !== "object") return false;
      return block.data.items.every((item) => placements[item.id] === item.correct_bucket_id);
    }
    case "fill_blank": {
      const selections = (answer as { selections?: Record<string, unknown> })?.selections;
      if (!selections || typeof selections !== "object") return false;
      return block.data.blanks.every((b) => selections[b.id] === b.correct_index);
    }
    case "color_sort": {
      const picks = (answer as { picks?: Record<string, unknown> })?.picks;
      if (!picks || typeof picks !== "object") return false;
      return block.data.items.every((item) => picks[item.id] === item.category_id);
    }
    case "python_repl":
      // The tests ran in the learner's browser, so the pass is client-asserted.
      return isPythonExercise(block) && exercisePassed(answer);
    default:
      return false; // non-graded blocks have no answer key
  }
}

/** Has a right answer (and a first-try bonus): the activities a "first try correct" figure is about. */
export function isGradedBlockType(type: string): boolean {
  return GRADED_TYPES.has(type as LessonBlock["type"]);
}

/** How a learner did on one graded activity, as kept in user_lesson_points.block_results. */
export type StoredBlockResult = { correct: boolean; attempts: number | null; hintsUsed: number };

/**
 * How the learner did on each graded activity of a completed section, keyed by block id, for
 * user_lesson_points.block_results. `correct` is recomputed from the answer like the points
 * are; attempts and hints are client-asserted, as for points. Activities with no right answer
 * are left out: there is nothing to have got right.
 */
export function sectionBlockResults(section: LessonSection, results: BlockResult[]): Record<string, StoredBlockResult> {
  const byId = new Map(results.map((r) => [r.blockId, r]));
  const stored: Record<string, StoredBlockResult> = {};
  for (const block of section.blocks) {
    const result = byId.get(block.id);
    if (!result || !(GRADED_TYPES.has(block.type) || isPythonExercise(block))) continue;
    stored[block.id] = {
      correct: isBlockAnswerCorrect(block, result.answer),
      attempts: result.attempts ?? null,
      hintsUsed: Math.min(result.hintsUsed ?? 0, hintCount(block)),
    };
  }
  return stored;
}

/**
 * SERVER-AUTHORITATIVE points for a completed section. Correctness is recomputed
 * from each block's submitted `answer` against the canonical content (the client
 * `correct` flag is ignored). Only blocks belonging to the section are credited;
 * a graded block with a wrong/missing answer earns 0.
 */
export function sectionEarnedPoints(
  section: LessonSection,
  results: BlockResult[],
): number {
  const byId = new Map(results.map((r) => [r.blockId, r]));
  let total = 0;
  for (const block of section.blocks) {
    const result = byId.get(block.id);
    if (!result) continue;
    if (EXPLORE_TYPES.has(block.type)) {
      total += blockMaxPoints(block);
      continue;
    }
    if (block.type === "color_sort") {
      total += colorSortPoints(block, result.answer);
      continue;
    }
    if (isPythonExercise(block)) {
      // A pass is client-asserted (the tests ran in the learner's browser), like `attempts`.
      if (exercisePassed(result.answer)) total += exercisePoints(block.data.points, result.attempts);
      continue;
    }
    if (GRADED_TYPES.has(block.type)) {
      if (!isBlockAnswerCorrect(block, result.answer)) continue;
      total += gradedPoints(block, result.attempts, result.hintsUsed);
    }
  }
  return total;
}
