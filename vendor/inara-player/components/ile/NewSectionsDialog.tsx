"use client";

// Copied from inara-next components/ile/NewSectionsDialog.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText, useLessonLanguage } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { lessonContentDirection } from "@/vendor/inara-player/lib/lesson-language";

/**
 * Tells a learner who finished this lesson that sections were added since, so they know why it
 * opens at one they have not done (lib/notifications-redo.ts, newSectionsSinceFinished). Shown each
 * time they open the lesson while one is still waiting; closing it lasts for this visit. Not when
 * they came from a notification (?from=notification), which already told them what changed.
 */
export default function NewSectionsDialog() {
  const t = useLessonText();
  const dir = lessonContentDirection(useLessonLanguage());
  const { lessonId, sessionHydrated, newSinceFinishedIds } = useLessonProgress();
  const fromNotification = useSearchParams().get("from") === "notification";
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  // Once shown it stays until closed: a section with nothing to do counts as done the moment it
  // is on screen, and the lesson then reloads its progress with nothing waiting.
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (
    !fromNotification &&
    sessionHydrated &&
    newSinceFinishedIds.length > 0 &&
    shownFor !== lessonId &&
    dismissedFor !== lessonId
  ) {
    setShownFor(lessonId);
  }

  const open = shownFor === lessonId && dismissedFor !== lessonId;
  const dismiss = () => setDismissedFor(lessonId);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDismissedFor(lessonId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lessonId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" dir={dir}>
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={dismiss} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-sections-dialog-text"
          className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/5 animate-in fade-in zoom-in duration-200"
        >
          <div className="flex gap-3">
            <InformationCircleIcon className="h-6 w-6 flex-none text-sky-600" aria-hidden />
            <p id="new-sections-dialog-text" className="!m-0 text-sm leading-relaxed text-slate-700">
              {t("newSectionsSinceFinished")}
            </p>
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
