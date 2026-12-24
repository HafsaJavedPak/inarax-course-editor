// Turns an Arabic copy of a platform course, written in the editor, into SQL for inara-next's database.
// The steps before and after are in docs/platform-courses.md ("Writing the Arabic of a platform course").
//
//   npm run arabic:sql -- <platform export.json> <course download.zip> [--out arabic.sql] [--replace] [--only-ready]
//
// Reads two files and writes one; it never connects to a database. Nothing is written while a lesson has a
// problem, unless --only-ready leaves those lessons out. Lessons with no Arabic yet are always left out.

import { readFileSync, writeFileSync } from "node:fs"

import { strFromU8, unzipSync } from "fflate"

import { CourseSchema } from "../lib/course"
import { ConvertError } from "../lib/host-import/convert"
import { pairArabicCourse } from "../lib/host-translation/arabic"
import { arabicLessonsSql } from "../lib/host-translation/sql"

const args = process.argv.slice(2)
const outAt = args.indexOf("--out")
const out = outAt === -1 ? "arabic.sql" : args[outAt + 1]
const [exportFile, zipFile] = args.filter((a, i) => !a.startsWith("--") && (outAt === -1 || i !== outAt + 1))

function stop(message: string, code = 1): never {
  console.error(message)
  process.exit(code)
}

if (!exportFile || !zipFile || !out) stop("Usage: npm run arabic:sql -- <platform export.json> <course download.zip> [--out arabic.sql] [--replace] [--only-ready]", 2)

function readDownload(file: string) {
  const files = unzipSync(readFileSync(file), { filter: (f) => f.name.endsWith(".json") })
  const names = Object.keys(files).filter((n) => /^course\/[^/]+\/course\.json$/.test(n))
  if (names.length !== 1) stop(`${file} has ${names.length} courses in it; download just the Arabic one from the editor.`)
  const json = (name: string): unknown => JSON.parse(strFromU8(files[name]))
  const course = CourseSchema.safeParse(json(names[0]))
  if (!course.success) stop(`The course in ${file} isn't one the editor wrote.`)
  const lessons = new Map<string, unknown>()
  for (const name of Object.keys(files)) {
    const id = /^course\/[^/]+\/lessons\/([^/]+)\.json$/.exec(name)?.[1]
    if (id) lessons.set(id, json(name))
  }
  return { course: course.data, lessons }
}

const list = (items: string[]) => items.forEach((item) => console.log(`      - ${item}`))

try {
  const { courseId, lessons, unknown } = pairArabicCourse(JSON.parse(readFileSync(exportFile, "utf8")), readDownload(zipFile))
  const ready = lessons.flatMap((l) => (l.arabic ? [l.arabic] : []))
  const blocked = lessons.filter((l) => l.state === "blocked")
  const notStarted = lessons.filter((l) => l.state === "not_started")

  for (const lesson of lessons) {
    if (lesson.state === "not_started") continue
    if (lesson.state === "ready" && !lesson.untranslated.length) continue
    console.log(`\n${lesson.state === "blocked" ? "FIX  " : "CHECK"} ${lesson.title}`)
    list(lesson.problems)
    if (lesson.untranslated.length) {
      console.log("    Still the same as the English:")
      list(lesson.untranslated)
    }
  }
  if (notStarted.length) {
    console.log("\nNo Arabic yet, left out:")
    list(notStarted.map((l) => l.title))
  }
  if (unknown.length) {
    console.log("\nNot in the English course, left out:")
    list(unknown)
  }
  console.log(`\n${ready.length} ready, ${blocked.length} to fix, ${notStarted.length} not started.`)

  if (!ready.length) stop("Nothing to write.")
  if (blocked.length && !args.includes("--only-ready")) stop("Nothing written. Fix those lessons, or add --only-ready to leave them out.")
  writeFileSync(out, arabicLessonsSql({ courseId, lessons: ready, replace: args.includes("--replace") }))
  console.log(`Wrote ${out}. Run it on a copy of inara-next's database first.`)
} catch (error) {
  if (error instanceof ConvertError) stop(`Can't read the platform export: ${error.message}`)
  throw error
}
