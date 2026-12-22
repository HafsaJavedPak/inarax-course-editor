// Copied from inara-next lib/ile/points-client.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Client helpers for reporting interactive-lesson progress to the server.
 * The server computes and persists the points (see app/api/ile/*). These are
 * best-effort, fire-and-forget — a failed report must never block the learner.
 */

import type { BlockResult } from "@/vendor/inara-player/lib/ile/scoring";
import type { IleProgressState } from "@/vendor/inara-player/lib/ile/progress-state";

export type LessonOpenResult = {
  earnedPoints: number | null;
  progress: IleProgressState | null;
  /** Section ids the server has recorded as complete — the reliable half of resume. */
  completedSections: string[];
  /**
   * The learner already finished this lesson, so it replays as a locked answer key rather than
   * asking them to solve it again (except the sections below).
   */
  lessonCompleted: boolean;
  /**
   * Sections waiting for them: open at the first, unsolved, and block until done. A course update
   * sent them back to these, or (newSinceFinished) they were added since the learner finished.
   */
  pendingSections: { id: string; change: "added" | "updated"; newSinceFinished: boolean }[];
  /** They finished it before the module quiz locked, so going through it again earns its points back. */
  replayAfterLock: boolean;
  /** When that lock happened (ISO), or null: what this tab kept of the lesson before it is stale. */
  replayLockedAt: string | null;
  /** The module quiz is locked right now (not just replaying after a lock since opened). */
  moduleQuizLocked: boolean;
};

/** Bound lesson-open / checkpoint calls so a hung request cannot clobber state late. */
export const ILE_FETCH_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = ILE_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Call once when a lesson opens — grants the one-time open bonus (idempotent).
 * Returns the lesson's earned-points total and any saved progress, or null on failure.
 */
export async function recordLessonOpen(lessonId: string | number): Promise<LessonOpenResult | null> {
  try {
    const res = await fetchWithTimeout("/api/ile/lesson-open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonId }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      earned_points?: number;
      progress?: IleProgressState | null;
      completedSections?: string[];
      lessonCompleted?: boolean;
      pendingSections?: { id?: unknown; change?: unknown; newSinceFinished?: unknown }[];
      replayAfterLock?: boolean;
      replayLockedAt?: string | null;
      moduleQuizLocked?: boolean;
    };
    return {
      earnedPoints: typeof data.earned_points === "number" ? data.earned_points : null,
      progress: data.progress ?? null,
      completedSections: Array.isArray(data.completedSections) ? data.completedSections : [],
      lessonCompleted: data.lessonCompleted === true,
      pendingSections: Array.isArray(data.pendingSections)
        ? data.pendingSections.flatMap((p) =>
            typeof p?.id === "string"
              ? [
                  {
                    id: p.id,
                    change: p.change === "added" ? ("added" as const) : ("updated" as const),
                    newSinceFinished: p.newSinceFinished === true,
                  },
                ]
              : [],
          )
        : [],
      replayAfterLock: data.replayAfterLock === true,
      replayLockedAt: typeof data.replayLockedAt === "string" ? data.replayLockedAt : null,
      moduleQuizLocked: data.moduleQuizLocked === true,
    };
  } catch {
    // best-effort; never block the learner on a points write
    return null;
  }
}

/** How long to wait before each retry of a section report. */
export const SECTION_REPORT_RETRY_DELAYS_MS = [1_000, 3_000];

/**
 * Call when a section is completed (the gate is satisfied and the learner
 * advances). `blocks` carries each interactive block's result so the server can
 * score it. Idempotent per section — safe to call again on a back-and-forward.
 * Returns the lesson's new earned total, or null on failure.
 *
 * Retried, because points now decide whether a locked module quiz opens again and a dropped
 * report loses that section's points for the session. Safe to repeat for the same reason it
 * is safe on a back-and-forward: the server pays a section once. Only failures a retry can fix
 * are retried; a refusal (bad body, no access, not an interactive lesson) would come back the
 * same.
 */
export async function recordSectionComplete(
  lessonId: string | number,
  sectionId: string,
  blocks: BlockResult[],
  retryDelaysMs: number[] = SECTION_REPORT_RETRY_DELAYS_MS,
): Promise<number | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetchWithTimeout("/api/ile/section-complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId, sectionId, blocks }),
      });
      if (res.ok) {
        const data = (await res.json()) as { earned_points?: number };
        return typeof data.earned_points === "number" ? data.earned_points : null;
      }
      if (res.status < 500 && res.status !== 429) return null;
    } catch {
      // A network failure or the timeout: another try may get through.
    }
    if (attempt >= retryDelaysMs.length) return null;
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
  }
}

/**
 * Persist in-lesson progress for cross-device resume. Best-effort and debounced
 * by the caller — failures must not block the learner.
 */
export async function saveProgressCheckpoint(
  lessonId: string | number,
  progressState: IleProgressState,
): Promise<boolean> {
  try {
    const res = await fetchWithTimeout("/api/ile/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lessonId, progressState }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
