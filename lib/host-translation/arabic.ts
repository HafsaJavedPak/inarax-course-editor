// Pairs the lessons of an Arabic copy, written in the editor, with the platform course it was copied from
// (scripts/import-host-course.ts --copy-as). Pure: files in, a decision per lesson out.

import { isArabicText } from "@/lib/arabic"
import type { Course } from "@/lib/course"
import { lessonText } from "@/lib/course-validate"
import { convertHostCourse } from "@/lib/host-import/convert"
import { compareTranslation } from "@/lib/host-translation/compare"
import type { Lesson } from "@/lib/lesson"
import { computeBlockLessonWordCount } from "@/vendor/inara-player/lib/lesson-content/duration"
import { safeParseLessonContent } from "@/vendor/inara-player/lib/lesson-content/schema"

const MAX_TITLE = 255

export type ArabicLesson = {
  lessonId: string
  title: string
  content: unknown
  wordCount: number | null
  /** When the English was last changed, as of the export. */
  englishUpdatedAt: string
}

export type PairedLesson = {
  lessonId: string
  /** The English title. */
  title: string
  /** `not_started`: no Arabic in it yet, so it's left out. `blocked`: see `problems`. */
  state: "ready" | "not_started" | "blocked"
  problems: string[]
  untranslated: string[]
  arabic: ArabicLesson | null
}

type HostRow = { is_canonical?: boolean; updated_at?: unknown }
type HostExport = { course: { uuid: string; modules: { lessons: { uuid: string; generated_lessons: HostRow[] }[] }[] } }

/** `hostExport` is the platform's own export of the English course (npm run course-editor:export there). */
export function pairArabicCourse(hostExport: unknown, copy: { course: Course; lessons: ReadonlyMap<string, unknown> }): { courseId: string; lessons: PairedLesson[]; unknown: string[] } {
  const english = convertHostCourse(hostExport, { ownerId: copy.course.owner_id })
  const updatedAt = new Map(
    (hostExport as HostExport).course.modules.flatMap((m) =>
      m.lessons.map((l) => [l.uuid, String((l.generated_lessons.find((r) => r.is_canonical === true) ?? l.generated_lessons[0])?.updated_at ?? "")] as const),
    ),
  )
  const refs = (course: Course) => course.levels.flatMap((l) => l.modules.flatMap((m) => m.lessons))
  const arabicTitles = new Map(refs(copy.course).map((r) => [r.id, r.title.trim()]))
  const englishRefs = refs(english.course)

  const lessons = englishRefs.map((ref): PairedLesson => {
    const base = { lessonId: ref.id, title: ref.title, untranslated: [], arabic: null }
    const written = arabicTitles.has(ref.id) ? copy.lessons.get(ref.id) : undefined
    if (written === undefined) return { ...base, state: "blocked", problems: ["This lesson isn't in the Arabic copy"] }

    // Both through the platform's own schema: it would refuse anything else, and fills in the same defaults.
    const original = safeParseLessonContent(english.lessons.get(ref.id))
    const parsed = safeParseLessonContent(written)
    if (!original.success) return { ...base, state: "blocked", problems: ["The English lesson isn't valid on the platform any more"] }
    if (!parsed.success) {
      const issues = parsed.error.issues as { path: (string | number)[]; message: string }[]
      return { ...base, state: "blocked", problems: issues.map((i) => `${i.path.join(".") || "lesson"}: ${i.message}`) }
    }

    const text = lessonText(parsed.data as unknown as Lesson).join("\n")
    const title = arabicTitles.get(ref.id)!
    if (!/\p{Script=Arabic}/u.test(text + title)) return { ...base, state: "not_started", problems: [] }

    const { problems, untranslated } = compareTranslation(original.data, parsed.data)
    if (!isArabicText(text)) problems.unshift("Most of this lesson is still in English")
    if (title.length > MAX_TITLE) problems.push(`The title is longer than ${MAX_TITLE} characters`)
    if (title === ref.title) untranslated.unshift("Lesson title")
    if (Number.isNaN(Date.parse(updatedAt.get(ref.id) ?? ""))) problems.push("The export doesn't say when the English was last changed")
    if (problems.length) return { ...base, state: "blocked", problems, untranslated }
    return {
      ...base,
      state: "ready",
      problems,
      untranslated,
      arabic: { lessonId: ref.id, title, content: parsed.data, wordCount: computeBlockLessonWordCount(parsed.data), englishUpdatedAt: updatedAt.get(ref.id)! },
    }
  })

  const known = new Set(englishRefs.map((r) => r.id))
  return { courseId: english.course.id, lessons, unknown: refs(copy.course).filter((r) => !known.has(r.id)).map((r) => r.title) }
}
