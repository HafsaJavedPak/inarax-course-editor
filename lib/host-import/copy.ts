import type { Converted } from "@/lib/host-import/convert"

/**
 * A converted platform course as a separate draft with its own id and title, for writing a translation in.
 * Modules, lessons, sections and blocks keep the platform's ids: learners' progress is stored against them,
 * so a translated lesson has to carry the same ones. The platform refuses to publish such a copy, since its
 * modules belong to the original course.
 */
export function asSeparateCourse({ course, lessons, notes }: Converted, title: string, now = new Date().toISOString()): Converted {
  return {
    course: {
      ...course,
      id: crypto.randomUUID(),
      title: title.trim(),
      status: "draft",
      review_history: [{ status: "draft", action: "created", at: now, by: course.owner_id, note: `Copied from “${course.title}” on the platform`, changes: [] }],
      created_at: now,
      updated_at: now,
      published_at: null,
    },
    lessons,
    notes: ["This is a separate copy for writing a translation. Don't publish it: the platform refuses, because its modules belong to the original course.", ...notes],
  }
}
