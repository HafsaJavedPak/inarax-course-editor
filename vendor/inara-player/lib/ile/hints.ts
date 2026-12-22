// Copied from inara-next lib/ile/hints.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Hints for multiple choice, fill in the blanks, put in order and sort into groups.
 *
 * The colour sort has none: it is answered once, right or wrong, so a hint would only ever cost
 * points.
 *
 * Every hint gives away one piece of the answer, worked out from the answer key the block
 * already carries, so no lesson needs authoring for it and it reads the same in every language.
 * Each hint used halves the block's points (see `hintedPoints`). A hint is never offered when it
 * would leave nothing to decide: after the last one the learner still has to finish the activity
 * themselves.
 *
 * Which option is crossed out, or which step is locked, is picked from a hash of the block id
 * rather than at random, so a learner who reloads sees the same hints again.
 */

import { isMultiSelectMcq, mcqCorrectIndices, type LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";

export const MAX_HINTS = 3;

type Mcq = Extract<LessonBlock, { type: "mcq" }>;
type FillBlank = Extract<LessonBlock, { type: "fill_blank" }>;
type Sequencing = Extract<LessonBlock, { type: "sequencing" }>;
type Categorization = Extract<LessonBlock, { type: "categorization" }>;

/** FNV-1a: a stable number for a string, so the same block always orders its pieces the same way. */
function rank(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function stableOrder<T>(seed: string, values: readonly T[], key: (v: T) => string): T[] {
  return [...values].sort((a, b) => rank(`${seed}:${key(a)}`) - rank(`${seed}:${key(b)}`));
}

function clampUsed(used: number, total: number): number {
  return Math.max(0, Math.min(Math.floor(used) || 0, total));
}

// ---------------------------------------------------------------------------
// Multiple choice

export type McqHintStep = { kind: "cross"; index: number } | { kind: "tick"; index: number } | { kind: "count" };

/**
 * One right answer: cross out wrong options, keeping two in play (one more would leave only the
 * answer). Several right answers: say how many are right, then cross out wrong options and tick
 * right ones, keeping three undecided. The count is skipped when it would settle everything,
 * which is the case when every option is right.
 */
export function mcqHintSteps(block: Mcq): McqHintStep[] {
  const { options } = block.data;
  const right = mcqCorrectIndices(block.data);
  const wrong = stableOrder(block.id, options.map((_, i) => i).filter((i) => !right.includes(i)), String);

  if (!isMultiSelectMcq(block.data)) {
    return wrong.slice(0, Math.max(0, Math.min(MAX_HINTS, options.length - 2))).map((index) => ({ kind: "cross", index }));
  }

  const steps: McqHintStep[] = [];
  const countShown = wrong.length > 0 && right.length > 0;
  if (countShown) steps.push({ kind: "count" });
  const candidates: Array<{ kind: "cross" | "tick"; index: number }> = [
    ...wrong.map((index) => ({ kind: "cross" as const, index })),
    ...stableOrder(block.id, right, String).map((index) => ({ kind: "tick" as const, index })),
  ];
  const decided = new Set<number>();
  // With the count known, the rest is settled once what is left is all right or all wrong.
  const stillOpen = (settled: ReadonlySet<number>) => {
    const open = options.map((_, i) => i).filter((i) => !settled.has(i));
    if (open.length < 3) return false;
    if (!countShown) return true;
    const openRight = open.filter((i) => right.includes(i)).length;
    return openRight > 0 && openRight < open.length;
  };
  for (const step of candidates) {
    if (steps.length >= MAX_HINTS) break;
    const next = new Set(decided).add(step.index);
    if (!stillOpen(next)) continue;
    steps.push(step);
    decided.add(step.index);
  }
  return steps;
}

export function mcqHints(block: Mcq, used: number) {
  const steps = mcqHintSteps(block);
  const shown = steps.slice(0, clampUsed(used, steps.length));
  return {
    total: steps.length,
    used: shown.length,
    steps: shown,
    /** The hint the button would give next; undefined once they are all used. */
    next: steps[shown.length] as McqHintStep | undefined,
    crossed: new Set(shown.flatMap((s) => (s.kind === "cross" ? [s.index] : []))),
    ticked: new Set(shown.flatMap((s) => (s.kind === "tick" ? [s.index] : []))),
    rightCount: mcqCorrectIndices(block.data).length,
  };
}

// ---------------------------------------------------------------------------
// Fill in the blanks

export type FillBlankHintStep = { kind: "cross"; crossed: Record<string, number> } | { kind: "fill"; blankId: string };

/**
 * First cross out one wrong option in every blank that has at least three (with two, crossing
 * one out would leave the answer), then fill in blanks one at a time, always leaving one open.
 */
export function fillBlankHintSteps(block: FillBlank): FillBlankHintStep[] {
  const { blanks } = block.data;
  const steps: FillBlankHintStep[] = [];
  const crossed: Record<string, number> = {};
  for (const blank of blanks) {
    if (blank.options.length < 3) continue;
    const wrong = blank.options.map((_, i) => i).filter((i) => i !== blank.correct_index);
    crossed[blank.id] = stableOrder(`${block.id}:${blank.id}`, wrong, String)[0];
  }
  if (Object.keys(crossed).length > 0) steps.push({ kind: "cross", crossed });
  for (const blank of stableOrder(block.id, blanks, (b) => b.id).slice(0, blanks.length - 1)) {
    if (steps.length >= MAX_HINTS) break;
    steps.push({ kind: "fill", blankId: blank.id });
  }
  return steps;
}

export function fillBlankHints(block: FillBlank, used: number) {
  const steps = fillBlankHintSteps(block);
  const shown = steps.slice(0, clampUsed(used, steps.length));
  const crossed: Record<string, number> = {};
  for (const s of shown) if (s.kind === "cross") Object.assign(crossed, s.crossed);
  const filled: Record<string, number> = {};
  for (const s of shown) {
    if (s.kind !== "fill") continue;
    const blank = block.data.blanks.find((b) => b.id === s.blankId);
    if (blank) filled[blank.id] = blank.correct_index;
  }
  return { total: steps.length, used: shown.length, steps: shown, next: steps[shown.length] as FillBlankHintStep | undefined, crossed, filled };
}

// ---------------------------------------------------------------------------
// Put in order

/** Lock the first step, then the last, then the middle one, always leaving two to arrange. */
export function sequencingHintSteps(block: Sequencing): number[] {
  const n = block.data.correct_order.length;
  const positions = [...new Set([0, n - 1, Math.floor((n - 1) / 2)])];
  return positions.slice(0, Math.max(0, Math.min(MAX_HINTS, n - 2)));
}

export function sequencingHints(block: Sequencing, used: number) {
  const steps = sequencingHintSteps(block);
  const shown = steps.slice(0, clampUsed(used, steps.length));
  return { total: steps.length, used: shown.length, steps: shown, next: steps[shown.length] as number | undefined, locked: shown };
}

/**
 * The learner's order with every locked step at its correct place. The other steps keep the
 * order the learner gave them and fill the free places around the locked ones, so a drag that
 * passes over a locked step never moves it.
 */
export function withLockedSteps(order: readonly string[], correctOrder: readonly string[], lockedPositions: readonly number[]): string[] {
  const locked = new Set(lockedPositions);
  const lockedIds = new Set(lockedPositions.map((p) => correctOrder[p]));
  const free = order.filter((id) => !lockedIds.has(id));
  let next = 0;
  return correctOrder.map((id, pos) => (locked.has(pos) ? id : free[next++]));
}

// ---------------------------------------------------------------------------
// Sort into groups

/** Items a sort-into-groups hint places: one, or two on a block of nine or more. */
function categorizationPerStep(block: Categorization): number {
  return block.data.items.length >= 9 ? 2 : 1;
}

/**
 * Every item in the order hints take them: a group at a time in turn, so the first hints give an
 * example for different groups rather than three from the same one.
 */
function categorizationHintOrder(block: Categorization): string[] {
  const { buckets, items } = block.data;
  const queues = stableOrder(block.id, buckets, (b) => b.id).map((bucket) =>
    stableOrder(`${block.id}:${bucket.id}`, items.filter((i) => i.correct_bucket_id === bucket.id), (i) => i.id),
  );
  const order: string[] = [];
  for (let round = 0; ; round++) {
    const row = queues.flatMap((q) => (q[round] ? [q[round].id] : []));
    if (row.length === 0) return order;
    order.push(...row);
  }
}

/**
 * The hints a block offers when the learner has sorted nothing yet. Their number is the block's
 * hint count, which the server caps `hintsUsed` at; it always leaves two items to sort. It is also
 * how hints saved before they were stored item by item are read back (see
 * `restoreCategorizationHints`).
 */
export function categorizationHintSteps(block: Categorization): string[][] {
  const perStep = categorizationPerStep(block);
  const stepCount = Math.max(0, Math.min(MAX_HINTS, Math.floor((block.data.items.length - 2) / perStep)));
  const order = categorizationHintOrder(block);
  return Array.from({ length: stepCount }, (_, i) => order.slice(i * perStep, (i + 1) * perStep));
}

/**
 * Each hint puts items into their right group and locks them there. It skips the items a check
 * confirmed and the ones earlier hints placed. Of the rest it takes items that are unsorted or in
 * the wrong group first, in hint order, so it does not spend points on an item the learner
 * already dropped in the right place; only when every open item already sits right does it lock
 * those. A hint is offered only while it leaves at least two open items for the learner.
 *
 * `given` is the items each hint used so far placed, saved with the block's answer, since which
 * items a hint takes depends on where the learner had put things at the time. `sorted` is the
 * items a check confirmed in their right group (counting items merely dropped right made Help go
 * grey mid-activity and gave away which drops were right). `inPlace` is the items sitting in
 * their right group now, checked or not, which a hint takes last.
 */
export function categorizationHints(
  block: Categorization,
  given: readonly string[][],
  sorted: ReadonlySet<string>,
  inPlace: ReadonlySet<string> = new Set(),
) {
  const total = categorizationHintSteps(block).length;
  const steps = given.slice(0, total);
  const bucketOf = new Map(block.data.items.map((i) => [i.id, i.correct_bucket_id]));
  const placed: Record<string, string> = {};
  for (const id of steps.flat()) placed[id] = bucketOf.get(id)!;
  const open = categorizationHintOrder(block).filter((id) => !placed[id] && !sorted.has(id));
  // Unsorted or misplaced items first; ones already dropped in their right group last.
  const byNeed = [...open.filter((id) => !inPlace.has(id)), ...open.filter((id) => inPlace.has(id))];
  const perStep = categorizationPerStep(block);
  const next = steps.length < total && open.length - perStep >= 2 ? byNeed.slice(0, perStep) : undefined;
  return {
    total,
    used: steps.length,
    steps,
    /** The items the next hint would place; undefined when no hint is on offer. */
    next,
    /** Item id → its right group, for every item a hint has placed. */
    placed,
  };
}

/**
 * The hints a saved answer had used, as item lists. Saves from before hints were stored item by
 * item carry only a count; those hints were always the first ones in hint order. Anything that no
 * longer fits the block (an edited lesson) is dropped.
 */
export function restoreCategorizationHints(block: Categorization, saved: Record<string, unknown>): string[][] {
  const total = categorizationHintSteps(block).length;
  const known = new Set(block.data.items.map((i) => i.id));
  if (Array.isArray(saved.given)) {
    const seen = new Set<string>();
    const steps: string[][] = [];
    for (const step of saved.given.slice(0, total)) {
      if (!Array.isArray(step) || step.length === 0) break;
      if (!step.every((id) => typeof id === "string" && known.has(id) && !seen.has(id))) break;
      step.forEach((id) => seen.add(id));
      steps.push(step as string[]);
    }
    return steps;
  }
  if (typeof saved.hints === "number") {
    return categorizationHintSteps(block).slice(0, clampUsed(saved.hints, total));
  }
  return [];
}

// ---------------------------------------------------------------------------
// Points

/** How many hints a block offers; 0 for every block without hints. */
export function hintCount(block: LessonBlock): number {
  switch (block.type) {
    case "mcq":
      return mcqHintSteps(block).length;
    case "fill_blank":
      return fillBlankHintSteps(block).length;
    case "sequencing":
      return sequencingHintSteps(block).length;
    case "categorization":
      return categorizationHintSteps(block).length;
    default:
      return 0;
  }
}

/**
 * `max` points after `used` of `total` hints: each hint halves what is left, rounded down like
 * the retry rule (10 → 5 → 2 → 1). Halving rather than an equal share per hint, because no hint
 * gives the answer away, so a block with a single hint (a 3-option question) would otherwise
 * drop to nothing while the learner still has to pick between two options.
 */
export function hintedPoints(max: number, used: number | undefined, total: number): number {
  if (total <= 0) return max;
  const n = clampUsed(used ?? 0, total);
  return Math.floor(max / 2 ** n);
}
