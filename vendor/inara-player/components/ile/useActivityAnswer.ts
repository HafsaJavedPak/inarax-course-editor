"use client";

// Copied from inara-next components/ile/useActivityAnswer.ts @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useRef } from "react";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { loadLessonResponses, rememberLessonResponse, saveLessonResponse } from "@/vendor/inara-player/lib/ile/responses-client";

/** Typing or dragging settles before a save goes out; the last change is sent on unmount. */
const SAVE_DELAY_MS = 800;

/**
 * Keeps an activity's state on the server (with the written answers, in
 * lesson_block_responses) so a learner who comes back sees what they built or picked. Without
 * it a done activity reopened blank: completion survives a revisit, but the block's own state
 * lived only in React.
 *
 * `state` is what the block shows, as plain JSON (Sets as arrays). The hook saves it whenever
 * it changes. `restore` gets the saved state once, as unchecked JSON: the block keeps only what
 * still fits the block as it is now, since the lesson may have been edited since. A learner who
 * has already started on the block keeps what they are doing; the saved state is not applied.
 *
 * Nothing is loaded or saved in the admin preview or the downloaded lesson (no persistPoints).
 * Nothing is restored after a reset either: the learner is doing the lesson again from blank.
 */
export function useActivityAnswer(
  blockId: string,
  state: object,
  restore: (saved: Record<string, unknown>) => void,
): void {
  const { lessonId, persistPoints, resetCount } = useLessonProgress();
  const json = JSON.stringify(state);

  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });
  /** The state already on the server (or the untouched blank one); unchanged means no save. */
  const lastJson = useRef(json);
  /** The learner has changed something, so a late-arriving saved state must not overwrite it. */
  const touched = useRef(false);
  /** What the server holds for this block; reaching it again (by restoring) needs no save. */
  const serverJson = useRef<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!persistPoints || resetCount > 0) return;
    let cancelled = false;
    void loadLessonResponses(lessonId).then((all) => {
      const raw = all[blockId];
      if (cancelled || raw === undefined || touched.current) return;
      let saved: unknown = null;
      try {
        saved = JSON.parse(raw);
      } catch {
        return;
      }
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      serverJson.current = raw;
      restoreRef.current(saved as Record<string, unknown>);
    });
    return () => {
      cancelled = true;
    };
  }, [lessonId, persistPoints, resetCount, blockId]);

  const flushRef = useRef(() => {});
  useEffect(() => {
    flushRef.current = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const body = pending.current;
      pending.current = null;
      if (body !== null) void saveLessonResponse(lessonId, blockId, body);
    };
  });

  useEffect(() => {
    if (json === lastJson.current) return;
    lastJson.current = json;
    if (json === serverJson.current) return;
    touched.current = true;
    if (!persistPoints) return;
    serverJson.current = json;
    pending.current = json;
    rememberLessonResponse(lessonId, blockId, json);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), SAVE_DELAY_MS);
  }, [json, persistPoints, lessonId, blockId]);

  // Moving to the next part unmounts the block: send what is still waiting.
  useEffect(() => () => flushRef.current(), []);
}
