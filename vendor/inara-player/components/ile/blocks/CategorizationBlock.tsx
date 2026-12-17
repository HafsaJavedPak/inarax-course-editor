"use client";

// Copied from inara-next components/ile/blocks/CategorizationBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useCallback, useState } from "react";
import { Lock } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { blockEarnedPoints, blockHintedMaxPoints, blockMaxPoints } from "@/vendor/inara-player/lib/ile/scoring";
import { MAX_TRIES, wasAnswerRevealed } from "@/vendor/inara-player/lib/ile/tries";
import { categorizationHints, restoreCategorizationHints } from "@/vendor/inara-player/lib/ile/hints";
import { BlockButton, BlockCard, BlockFeedback, HelpButton, HelpNotes } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";

function ItemChip({
  label,
  lifted,
  locked,
  selected,
  full,
  wrong,
  placed,
}: {
  label: string;
  lifted?: boolean;
  locked?: boolean;
  selected?: boolean;
  /** Sorted items fill their column; unsorted ones sit as pills. */
  full?: boolean;
  /** In the wrong group at the last check, so the learner can see which one to move. */
  wrong?: boolean;
  /** Locked in its right group, by a hint or a check. */
  placed?: boolean;
}) {
  const tone = lifted
    ? "rotate-1 border-indigo-400 bg-white shadow-lg ring-2 ring-indigo-100"
    : placed
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : wrong
      ? "border-amber-400 bg-amber-50 text-amber-900"
      : selected
      ? "border-indigo-500 bg-indigo-50 text-indigo-900 ring-2 ring-indigo-200"
      : locked
        ? "border-slate-200 bg-white"
        : "border-slate-200 bg-white shadow-sm hover:border-indigo-300 hover:shadow";
  return (
    <span
      className={`block rounded-lg border-[1.5px] px-3.5 py-2 text-ile-text font-medium text-slate-800 transition-shadow ${
        full ? "w-full text-start" : "text-center"
      } ${placed ? "flex items-start gap-2" : ""} ${tone}`}
    >
      {placed ? <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" strokeWidth={2.5} aria-hidden /> : null}
      {label}
    </span>
  );
}

function DraggableItem({
  id,
  label,
  disabled,
  selected,
  full,
  wrong,
  placed,
  onTap,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  selected?: boolean;
  full?: boolean;
  wrong?: boolean;
  placed?: boolean;
  onTap?: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        // A tap inside a bucket must not also count as tapping the bucket.
        e.stopPropagation();
        if (!disabled) onTap?.();
      }}
      className={`touch-manipulation select-none rounded-lg [-webkit-touch-callout:none] ${full ? "w-full" : ""} ${
        disabled ? "cursor-default" : "cursor-grab active:cursor-grabbing"
      } ${isDragging ? "opacity-40" : ""}`}
    >
      <ItemChip label={label} locked={disabled} selected={selected} full={full} wrong={wrong} placed={placed} />
    </div>
  );
}

function DroppableBucket({
  id,
  label,
  status,
  countLabel,
  armed,
  onTap,
  children,
}: {
  id: string;
  label: string;
  /** Result of the last check; null before one has been run or after the learner moves an item. */
  status: "correct" | "wrong" | null;
  /** "N of M correct" for the last check; null with no check to describe. */
  countLabel: string | null;
  /** An item is picked up by tap, so tapping this bucket places it. */
  armed?: boolean;
  onTap?: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const frame = isOver
    ? "border-indigo-500 bg-indigo-50/60 ring-4 ring-indigo-100"
    : status === "correct"
      ? "border-emerald-400 bg-white"
      : status === "wrong"
        ? "border-amber-400 bg-white"
        : armed
          ? "border-dashed border-indigo-300 bg-white hover:border-indigo-500 hover:bg-indigo-50/40"
          : "border-dashed border-slate-300 bg-white";
  const header =
    status === "correct"
      ? "bg-emerald-50 text-emerald-800"
      : status === "wrong"
        ? "bg-amber-50 text-amber-900"
        : "bg-slate-50 text-indigo-700";
  return (
    <div
      ref={setNodeRef}
      onClick={armed ? onTap : undefined}
      onKeyDown={
        armed
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onTap?.();
              }
            }
          : undefined
      }
      role={armed ? "button" : undefined}
      tabIndex={armed ? 0 : undefined}
      aria-label={armed ? label : undefined}
      className={`flex flex-col overflow-hidden rounded-2xl border-2 transition-colors ${frame} ${armed ? "cursor-pointer" : ""}`}
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 ${header}`}>
        <span className="text-ile-small font-bold uppercase tracking-[0.1em] rtl:tracking-normal">{label}</span>
        {countLabel ? (
          <span
            className={`rounded-full px-2 py-0.5 text-ile-small font-bold ${
              status === "correct" ? "bg-emerald-600 text-white" : "bg-amber-100 text-amber-900"
            }`}
          >
            {countLabel}
          </span>
        ) : null}
      </div>
      <div className="flex min-h-[112px] flex-1 flex-col gap-2 p-3">{children}</div>
    </div>
  );
}

/**
 * What a check says about one bucket: how many of the items placed in it belong there.
 *
 * A bucket is marked right when every item in it belongs (green, "3 of 3 correct") and
 * wrong otherwise (rose, "2 of 3 correct"). An item that belongs here but sits elsewhere
 * shows up as the wrong one in that other bucket, so nothing is hidden by counting only
 * what is present. The numbers describe the arrangement that was actually checked; any
 * move clears them, so they cannot be read as a live oracle while dragging.
 */
export function bucketCheckFor(
  items: ReadonlyArray<{ id: string; correct_bucket_id: string }>,
  checked: Record<string, string | null> | null,
  bucketId: string,
): { correct: number; total: number; status: "correct" | "wrong" } | null {
  if (!checked) return null;
  const placed = items.filter((i) => checked[i.id] === bucketId);
  if (placed.length === 0) return null;
  const correct = placed.filter((i) => i.correct_bucket_id === bucketId).length;
  return { correct, total: placed.length, status: correct === placed.length ? "correct" : "wrong" };
}

export default function CategorizationBlock({
  block,
}: {
  block: Extract<LessonBlock, { type: "categorization" }>;
}) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete, getBlockResult, answerKeyMode } =
    useLessonProgress();
  const [placements, setPlacements] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(block.data.items.map((item) => [item.id, null])),
  );
  /**
   * The unsorted pile in a shuffled order. Authors tend to list items bucket by bucket (or one
   * per bucket in turn), so the authored order gave the answer away: first item into the first
   * bucket, second into the second, and so on.
   */
  const [poolOrder] = useState<Map<string, number>>(() => {
    const ids = block.data.items.map((i) => i.id);
    const shuffled = [...ids];
    for (let attempt = 0; attempt < 12 && ids.length > 1; attempt++) {
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      // Re-shuffle if we happened to land on the authored order.
      if (shuffled.some((id, idx) => id !== ids[idx])) break;
    }
    return new Map(shuffled.map((id, idx) => [id, idx]));
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Item picked up by tap; tapping a bucket then places it. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /**
   * Snapshot of the placements the last "Check answers" was run against — not a boolean, so
   * per-bucket marks describe the arrangement that was actually checked. Moving any item
   * clears it, which keeps the marks honest and stops the learner from brute-forcing the
   * answer by dragging one item at a time and watching a live colour change.
   */
  const [checked, setChecked] = useState<Record<string, string | null> | null>(null);
  const [wrongTries, setWrongTries] = useState(0);
  /** The items each hint used placed, saved with the answer so a reload shows the same ones. */
  const [given, setGiven] = useState<string[][]>([]);
  useActivityAnswer(block.id, { hints: given.length, given }, (saved) => {
    setGiven(restoreCategorizationHints(block, saved));
  });
  /** Items a check found in their right group, locked there like the ones a hint placed. */
  const [checkLocked, setCheckLocked] = useState<ReadonlySet<string>>(() => new Set());
  /**
   * Items confirmed in their right group, by a check, which a hint skips. Only confirmed ones: an
   * item merely dropped in the right group counted too, so Help went grey after a few right drops
   * mid-activity (QA: "the hint disappears once I start sorting") and, greying, told the learner
   * those drops were right without a check.
   */
  const sorted = checkLocked;
  /** Items sitting in their right group now, checked or not, which a hint takes last. */
  const inPlace = new Set(block.data.items.filter((i) => placements[i.id] === i.correct_bucket_id).map((i) => i.id));
  const hints = categorizationHints(block, given, sorted, inPlace);
  const hintsUsed = hints.used;
  /** Item id → its right group, for every item locked there by a hint or a check. */
  const locked: Record<string, string> = { ...hints.placed };
  for (const item of block.data.items) if (checkLocked.has(item.id)) locked[item.id] = item.correct_bucket_id;
  /** The learner's placements with every locked item sitting in its right group. */
  const current: Record<string, string | null> = { ...placements, ...locked };

  const sensors = useSensors(
    // As in sequencing: touch needs a short press-and-hold, so a swipe that starts on an item
    // still scrolls the page instead of dragging the item.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  // On revisit a completed block shows every item in its correct bucket, locked.
  const complete = isBlockComplete(block.id);
  const displayPlacements = complete
    ? Object.fromEntries(block.data.items.map((i) => [i.id, i.correct_bucket_id]))
    : current;

  const unplaced = block.data.items
    .filter((item) => !displayPlacements[item.id])
    .sort((a, b) => (poolOrder.get(a.id) ?? 0) - (poolOrder.get(b.id) ?? 0));

  const stored = getBlockResult(block.id);
  /** Two wrong checks showed the answer: done, for no points. */
  const revealed = complete && wasAnswerRevealed(block, stored);
  const resolvedAttempts = stored?.attempts ?? (wrongTries + 1);
  const resolvedHints = getBlockResult(block.id)?.hintsUsed ?? hintsUsed;
  // See McqBlock: on a solved replay the stored result is absent, so a points figure would
  // overstate what was actually earned.
  // Also when the result never came back (another device, a reload before the checkpoint): the
  // block is known done but not how, and a revealed one earned nothing.
  const pointsUnknown = (answerKeyMode || complete) && stored == null;
  const earnedPoints = blockEarnedPoints(block, {
    blockId: block.id,
    correct: !revealed,
    attempts: resolvedAttempts,
    hintsUsed: resolvedHints,
  });
  const maxPoints = blockMaxPoints(block);
  const worth = blockHintedMaxPoints(block, hintsUsed);
  const hintNotes = hints.steps.map((items) => t(items.length > 1 ? "hintPlacedTwo" : "hintPlaced"));
  const activeItem = block.data.items.find((i) => i.id === activeId);

  const bucketCheck = useCallback(
    (bucketId: string) => bucketCheckFor(block.data.items, checked, bucketId),
    [checked, block.data.items],
  );

  const runCheck = () => {
    const allPlaced = block.data.items.every((item) => current[item.id]);
    if (!allPlaced) return;
    const allCorrect = block.data.items.every(
      (item) => current[item.id] === item.correct_bucket_id,
    );
    if (allCorrect) {
      if (!isBlockComplete(block.id)) {
        markBlockComplete(block.id, {
          correct: true,
          attempts: wrongTries + 1,
          hintsUsed,
          answer: { placements: current },
        });
      }
      return;
    }
    const tries = wrongTries + 1;
    setWrongTries(tries);
    if (tries >= MAX_TRIES) {
      // Out of tries: show the answer and let the learner move on. Their own placements are
      // what is stored, so the server credits nothing.
      if (!isBlockComplete(block.id)) {
        markBlockComplete(block.id, {
          correct: false,
          attempts: tries,
          hintsUsed,
          answer: { placements: current },
        });
      }
      return;
    }
    setChecked({ ...current });
    // What the check found right is settled: lock it so a later drag cannot undo it.
    setCheckLocked(new Set(block.data.items.filter((i) => current[i.id] === i.correct_bucket_id).map((i) => i.id)));
  };

  const hint = () => {
    const next = hints.next;
    if (!next) return;
    setGiven((g) => [...g, next]);
    // The marks described the groups before the hint moved items into place.
    setChecked(null);
    setSelectedId(null);
  };

  const place = (itemId: string, bucketId: string | null) => {
    if (locked[itemId]) return;
    // Re-dropping an item where it already sits changes nothing, so the marks still describe
    // the current arrangement — clearing them there would just cost the learner their place.
    if (placements[itemId] !== bucketId) setChecked(null);
    setPlacements((prev) => ({ ...prev, [itemId]: bucketId }));
  };

  /** First tap picks an item up; a second tap on the same item puts a sorted one back. */
  const tapItem = (itemId: string) => {
    if (locked[itemId]) {
      // A locked item still marks its group: holding another item, the tap means "here".
      if (selectedId) tapBucket(locked[itemId]);
      return;
    }
    // Holding an item and tapping a group that already has items usually lands on one of
    // them (they fill the group's width). That tap means "this group", not "pick this up".
    if (selectedId && selectedId !== itemId && placements[itemId]) {
      place(selectedId, placements[itemId]);
      setSelectedId(null);
      return;
    }
    if (selectedId !== itemId) {
      setSelectedId(itemId);
      return;
    }
    if (placements[itemId]) place(itemId, null);
    setSelectedId(null);
  };

  const tapBucket = (bucketId: string) => {
    if (!selectedId) return;
    place(selectedId, bucketId);
    setSelectedId(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    setSelectedId(null);
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const itemId = String(active.id);
    const bucketId = String(over.id);
    if (!block.data.buckets.some((b) => b.id === bucketId)) return;
    place(itemId, bucketId);
  };

  const allPlaced = block.data.items.every((item) => current[item.id]);

  return (
    <BlockCard
      kind="categorization"
      help={
        <HelpButton
          used={hints.used}
          total={hints.total}
          cost={worth - blockHintedMaxPoints(block, hintsUsed + 1)}
          next={hints.next === undefined ? "" : t(hints.next.length > 1 ? "hintNextPlaceTwo" : "hintNextPlace")}
          offered={hints.next !== undefined}
          onHelp={hint}
        />
      }
      points={hintsUsed > 0 ? t("ptsNowOf", { now: worth, max: maxPoints }) : t("ptsTotal", { points: maxPoints })}
      hint={t("categorizationHint")}
      complete={isBlockComplete(block.id)}
      doneLabel={
        pointsUnknown
          ? t("completed")
          : earnedPoints < maxPoints
            ? t("pointsOf", { earned: earnedPoints, max: maxPoints })
            : t("points", { earned: earnedPoints })
      }
    >

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        {unplaced.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-2">
            {unplaced.map((item) => (
              <DraggableItem
                key={item.id}
                id={item.id}
                label={item.label}
                disabled={complete}
                selected={selectedId === item.id}
                onTap={() => tapItem(item.id)}
              />
            ))}
          </div>
        ) : null}

        <div
          className={`grid grid-cols-1 gap-3 ${
            block.data.buckets.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          {block.data.buckets.map((bucket) => {
            const itemsInBucket = block.data.items.filter((i) => displayPlacements[i.id] === bucket.id);
            const check = complete ? null : bucketCheck(bucket.id);
            return (
              <DroppableBucket
                key={bucket.id}
                id={bucket.id}
                label={bucket.label}
                status={check?.status ?? null}
                countLabel={
                  check ? t("bucketCount", { correct: check.correct, total: check.total }) : null
                }
                armed={Boolean(selectedId) && !complete}
                onTap={() => tapBucket(bucket.id)}
              >
                {itemsInBucket.map((item) => (
                  <DraggableItem
                    key={item.id}
                    id={item.id}
                    label={item.label}
                    disabled={complete || Boolean(locked[item.id])}
                    placed={!complete && Boolean(locked[item.id])}
                    selected={selectedId === item.id}
                    full
                    wrong={Boolean(check) && checked?.[item.id] === bucket.id && item.correct_bucket_id !== bucket.id}
                    onTap={() => tapItem(item.id)}
                  />
                ))}
              </DroppableBucket>
            );
          })}
        </div>

        <DragOverlay>
          {activeItem ? <ItemChip label={activeItem.label} lifted /> : null}
        </DragOverlay>
      </DndContext>

      {/* No sentence after a wrong check: the amber items, and the frames and counts on the
          buckets, already say which ones to move and how far off each group is. */}
      {!complete ? <HelpNotes notes={hintNotes} /> : null}
      {!complete && checked && wrongTries === MAX_TRIES - 1 ? (
        <BlockFeedback tone="warn">{t("oneTryLeft")}</BlockFeedback>
      ) : null}
      {revealed ? <BlockFeedback tone="warn">{t("answerRevealed")}</BlockFeedback> : null}

      {!isBlockComplete(block.id) ? (
        <BlockButton onClick={runCheck} disabled={!allPlaced}>
          {t("checkAnswers")}
        </BlockButton>
      ) : null}
    </BlockCard>
  );
}
