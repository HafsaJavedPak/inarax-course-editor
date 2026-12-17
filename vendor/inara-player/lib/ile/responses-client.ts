// Copied from inara-next lib/ile/responses-client.ts @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Client helpers for the learner's saved answers: written answers (`free_response` blocks) and
 * activity answers (see components/ile/useActivityAnswer.ts). Answers for a lesson are fetched
 * once and shared by every block in it.
 */

import { ILE_FETCH_TIMEOUT_MS } from "@/vendor/inara-player/lib/ile/points-client";

const cache = new Map<string, Promise<Record<string, string>>>();

async function fetchJson(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ILE_FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Saved answers by block id. Resolves to {} on any failure so the block stays usable. */
export function loadLessonResponses(lessonId: string): Promise<Record<string, string>> {
  let pending = cache.get(lessonId);
  if (!pending) {
    pending = fetchJson(`/api/ile/responses?lessonId=${encodeURIComponent(lessonId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`status ${res.status}`);
        const body = (await res.json()) as { responses?: Record<string, string> };
        return body.responses ?? {};
      })
      .catch(() => {
        cache.delete(lessonId); // let a later mount retry
        return {};
      });
    cache.set(lessonId, pending);
  }
  return pending;
}

/**
 * Forget the answers fetched in this tab: one lesson's, or every lesson's. A module quiz lock
 * sends the module's lessons back to blank, and the server stops returning answers from before it.
 */
export function forgetLessonResponses(lessonId?: string): void {
  if (lessonId === undefined) cache.clear();
  else cache.delete(lessonId);
}

/** Save one answer. Returns false when the server refused or could not be reached. */
export async function saveLessonResponse(lessonId: string, blockId: string, response: string): Promise<boolean> {
  try {
    const body = JSON.stringify({ lessonId, blockId, response });
    const res = await fetchJson("/api/ile/responses", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      // Lets the last save of an activity finish when the tab closes. Browsers refuse keepalive
      // bodies over 64KB, which only a very full form reaches; those save as a normal request.
      keepalive: body.length < 60_000,
    });
    if (!res.ok) return false;
    const saved = cache.get(lessonId);
    if (saved) cache.set(lessonId, saved.then((all) => ({ ...all, [blockId]: response })));
    return true;
  } catch {
    return false;
  }
}

/**
 * Put an answer in this tab's copy of the lesson's answers before its save completes, so a
 * block that unmounts and remounts straight away (leaving the lesson and coming back) reads
 * what the learner just did rather than the copy from before.
 */
export function rememberLessonResponse(lessonId: string, blockId: string, response: string): void {
  const saved = cache.get(lessonId);
  if (saved) cache.set(lessonId, saved.then((all) => ({ ...all, [blockId]: response })));
}
