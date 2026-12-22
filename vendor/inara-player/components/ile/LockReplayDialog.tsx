"use client";

// Copied from inara-next components/ile/LockReplayDialog.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText, useLessonLanguage } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { lessonContentDirection } from "@/vendor/inara-player/lib/lesson-language";

/** One key per lock, not per lesson: the popup speaks for every lesson in the module. */
const seenKey = (lockedAt: string) => `ile-lock-notice:${lockedAt}`;

function hasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) != null;
  } catch {
    return false;
  }
}

function markSeen(key: string): void {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage blocked (private window): the popup simply shows again next time.
  }
}

/**
 * Tells a learner whose module quiz locked why this lesson opens blank: going through the
 * module's lessons again earns their points back (lib/ile/forced-replay.ts, the lock replay).
 * Shown once per lock on this browser, on the first of the module's lessons they open after it,
 * rather than a banner on every one.
 */
export default function LockReplayDialog() {
  const t = useLessonText();
  const dir = lessonContentDirection(useLessonLanguage());
  const { sessionHydrated, replayLockedAt, moduleQuizLocked } = useLessonProgress();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  // Only while the quiz is still locked: the replay goes on after it opens, and the popup
  // would then say it is locked when it is not (on another device, or with storage blocked).
  const key = replayLockedAt && moduleQuizLocked ? seenKey(replayLockedAt) : null;
  // Read at render, not copied into state from an effect: before hydration (and on the server)
  // there is no lock to report, so storage is only read in the browser.
  const open = sessionHydrated && key != null && key !== dismissedKey && !hasSeen(key);

  const dismiss = () => {
    if (key) markSeen(key);
    setDismissedKey(key);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // dismiss only reads `key`, which is stable while the popup is open.
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" dir={dir}>
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={dismiss} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="lock-replay-dialog-title"
          aria-describedby="lock-replay-dialog-text"
          className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/5 animate-in fade-in zoom-in duration-200"
        >
          <div className="flex gap-3">
            <Lock className="h-6 w-6 flex-none text-amber-500" aria-hidden />
            <div>
              <h2 id="lock-replay-dialog-title" className="!m-0 text-base font-semibold text-slate-900">
                {t("moduleQuizLockedTitle")}
              </h2>
              <p id="lock-replay-dialog-text" className="!mb-0 !mt-1 text-sm leading-relaxed text-slate-700">
                {t("replayAfterLock")}
              </p>
            </div>
          </div>
          <div className="mt-6 flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={dismiss}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              {t("gotIt")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
