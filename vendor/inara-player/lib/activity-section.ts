// Copied from inara-next lib/activity-section.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * The section (part) of a block lesson currently on screen, for the activity heartbeat.
 *
 * The lesson player (components/ile/LessonProgressProvider.tsx) sets it as the learner moves
 * between sections; components/providers/ActivityHeartbeat.tsx reads it once a minute. A
 * module-level value rather than React state: the heartbeat lives in the layout, far above the
 * player, and only needs the value at the moment it sends.
 */
let activeSection: { lessonKey: string; sectionId: string } | null = null;

export function setActiveLessonSection(lessonKey: string, sectionId: string): void {
    activeSection = { lessonKey, sectionId };
}

/** Clears only if `lessonKey` still owns the value, so a newer lesson's section survives. */
export function clearActiveLessonSection(lessonKey: string): void {
    if (activeSection?.lessonKey === lessonKey) activeSection = null;
}

export function getActiveLessonSection(): string | null {
    return activeSection?.sectionId ?? null;
}
