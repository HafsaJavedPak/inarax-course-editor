import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { CourseSchema } from "@/lib/course"
import { convertHostCourse } from "@/lib/host-import/convert"
import { asSeparateCourse } from "@/lib/host-import/copy"
import { pairArabicCourse } from "@/lib/host-translation/arabic"
import { compareTranslation } from "@/lib/host-translation/compare"
import { arabicLessonsSql } from "@/lib/host-translation/sql"

import mini from "../fixtures/host-export-mini.json"

const OWNER = "ed3def53-8058-407a-b92e-b1c4c5c5b4cd"

/** Puts Arabic in front of every text a learner reads, as a translator would leave everything else alone. */
function translate(value: unknown, key = ""): unknown {
  if (typeof value === "string") {
    if (/(^|_)ids?$|^type$|^format$|_order$|url$|^(color|size|align|display|mode|style|kind|complete_on|tone|role|on|source)$/.test(key) || !/\p{L}/u.test(value)) return value
    return value.replace(/[A-Za-z]{3,}(?![^{]*\}\})/g, "كلمة")
  }
  if (Array.isArray(value)) return value.map((v) => translate(v, key))
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, translate(v, k)]))
  return value
}

function arabicCopy() {
  const { course, lessons } = asSeparateCourse(convertHostCourse(mini, { ownerId: OWNER }), "AI Essentials (Arabic)")
  course.levels.forEach((l) => l.modules.forEach((m) => m.lessons.forEach((r, i) => (r.title = `درس ${i + 1}`))))
  return { course, lessons: new Map([...lessons].map(([id, lesson]) => [id, translate(lesson)])) }
}

describe("asSeparateCourse", () => {
  const original = convertHostCourse(mini, { ownerId: OWNER })
  const copy = asSeparateCourse(original, "AI Essentials (Arabic)")

  it("is a draft of its own that the editor accepts", () => {
    expect(CourseSchema.safeParse(copy.course).success).toBe(true)
    expect(copy.course).toMatchObject({ title: "AI Essentials (Arabic)", status: "draft", published_at: null, owner_id: OWNER })
    expect(copy.course.id).not.toBe(original.course.id)
    expect(original.course.status).toBe("published")
  })

  it("keeps the ids learners' progress is stored against", () => {
    expect(copy.course.levels).toEqual(original.course.levels)
    expect(copy.lessons).toEqual(original.lessons)
  })
})

describe("compareTranslation", () => {
  const block = (data: object, id = "b1", type = "mcq") => ({ id, type, personalized: false, data })
  const lesson = (...blocks: object[]) => ({ version: 1, format: "blocks", sections: [{ id: "s1", title: "Start here", required_to_advance: false, blocks }] })
  const mcq = { question: "What is it?", options: ["A cat here", "A dog here"], correct_index: 1 }
  const problems = (a: object, b: object) => compareTranslation(a, b).problems

  it("accepts new words in the same places", () => {
    const arabic = { ...lesson(block({ question: "ما هو؟", options: ["قطة", "كلب"], correct_index: 1 })) }
    arabic.sections[0].title = "ابدأ هنا"
    expect(compareTranslation(lesson(block(mcq)), arabic)).toEqual({ problems: [], untranslated: [] })
  })

  it("lists text that is still the English", () => {
    expect(compareTranslation(lesson(block(mcq)), lesson(block(mcq))).untranslated).toEqual([
      "Section 1, title",
      "Section 1, block 1 (mcq), data, question",
      "Section 1, block 1 (mcq), data, options 1",
      "Section 1, block 1 (mcq), data, options 2",
    ])
  })

  it.each([
    ["a changed answer key", lesson(block({ ...mcq, correct_index: 0 })), /correct_index: is 0, the original has 1/],
    ["a missing answer", lesson(block({ ...mcq, options: ["قطة"] })), /options: has 1 item, the original has 2/],
    ["a deleted block", lesson(), /Section 1: the blocks aren't the original's \(1 deleted\)/],
    ["an added block", lesson(block(mcq), block(mcq, "b2")), /1 added/],
    ["a block made again with a new id", lesson(block(mcq, "b9")), /1 deleted, 1 added/],
  ])("stops %s", (_, changed, message) => expect(problems(lesson(block(mcq)), changed).join("\n")).toMatch(message))

  it("stops reordered blocks and list items", () => {
    expect(problems(lesson(block(mcq), block(mcq, "b2")), lesson(block(mcq, "b2"), block(mcq))).join()).toMatch(/another order/)
    const cards = (...ids: string[]) => lesson(block({ cards: ids.map((id) => ({ id, front: "Front side" })) }, "b1", "flip_cards"))
    expect(problems(cards("c1", "c2"), cards("c2", "c1"))).toHaveLength(2)
  })

  it("stops lost or made-up {{markers}}", () => {
    const fill = (template: string) => lesson(block({ template }, "b1", "fill_blank"))
    expect(problems(fill("AI is {{b1}} and {{b2}}"), fill("هو {{b1}}")).join()).toMatch(/\{\{b2\}\} is missing/)
    expect(problems(fill("AI is {{b1}}"), fill("هو {{b1}} {{فراغ}}")).join()).toMatch(/isn't in the original/)
  })

  it("stops images that only the editor has, and lets pins move", () => {
    const pin = (image_url: string, x: number) => lesson(block({ image_url, hotspots: [{ id: "h1", x, y: 5 }] }, "b1", "image_hotspot"))
    const upload = "https://editor.example/uploads/3b7dff49-7fbe-4db6-85b8-680b29a8bac5.png"
    expect(problems(pin("https://cdn.example/en.png", 10), pin("https://cdn.example/ar.png", 90))).toEqual([])
    expect(problems(pin("https://cdn.example/en.png", 10), pin(upload, 10)).join()).toMatch(/only in the editor/)
  })
})

describe("pairArabicCourse", () => {
  it("has every lesson of a full translation ready", () => {
    const { courseId, lessons, unknown } = pairArabicCourse(mini, arabicCopy())
    expect(courseId).toBe(mini.course.uuid)
    expect(lessons.flatMap((l) => l.problems)).toEqual([])
    expect(lessons.map((l) => l.state)).toEqual(lessons.map(() => "ready"))
    expect(unknown).toEqual([])
    expect(lessons[0].arabic).toMatchObject({ title: "درس 1", englishUpdatedAt: mini.course.modules[0].lessons[0].generated_lessons[0].updated_at })
  })

  it("leaves out lessons nobody has started, and stops half-finished or missing ones", () => {
    const copy = arabicCopy()
    const english = convertHostCourse(mini, { ownerId: OWNER })
    const refs = copy.course.levels.flatMap((l) => l.modules.flatMap((m) => m.lessons))
    const [first, second] = refs
    copy.lessons.set(first.id, english.lessons.get(first.id)!)
    const states = () => new Map(pairArabicCourse(mini, copy).lessons.map((l) => [l.lessonId, l]))
    expect(states().get(first.id)!.problems[0]).toMatch(/still in English/) // only its title is Arabic
    first.title = "What is it"
    expect(states().get(first.id)!.state).toBe("not_started")
    copy.lessons.delete(second.id)
    expect(states().get(second.id)!.problems).toEqual(["This lesson isn't in the Arabic copy"])
  })

  it("names lessons the English course doesn't have", () => {
    const copy = arabicCopy()
    copy.course.levels[0].modules[0].lessons.push({ id: crypto.randomUUID(), title: "درس جديد" })
    expect(pairArabicCourse(mini, copy).unknown).toEqual(["درس جديد"])
  })
})

describe("arabicLessonsSql, run on Postgres", () => {
  let db: PGlite
  const { courseId, lessons } = pairArabicCourse(mini, arabicCopy())
  const arabic = lessons.map((l) => l.arabic!)
  const rows = async () => (await db.query<{ language: string; title: string | null; status: string; is_canonical: boolean; structured_content: unknown; uuid: string; updated_at: string }>("select * from generated_lessons order by language, lesson_id")).rows
  const run = async (sql: string) => {
    try {
      await db.exec(sql)
    } catch (error) {
      await db.exec("ROLLBACK")
      throw error
    }
  }

  // The columns and constraints of inara-next's prisma/schema.prisma that this touches.
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      CREATE TYPE generated_lesson_status AS ENUM ('DRAFT', 'APPROVED');
      CREATE TABLE courses (id int PRIMARY KEY, uuid uuid UNIQUE NOT NULL);
      CREATE TABLE modules (id int PRIMARY KEY, uuid uuid UNIQUE NOT NULL, course_id int NOT NULL REFERENCES courses);
      CREATE TABLE lessons (id int PRIMARY KEY, uuid uuid UNIQUE NOT NULL, module_id int NOT NULL REFERENCES modules);
      CREATE TABLE generated_lessons (
        id serial PRIMARY KEY, uuid uuid UNIQUE NOT NULL, lesson_id int NOT NULL REFERENCES lessons, course_id int REFERENCES courses,
        status generated_lesson_status NOT NULL, created_at timestamp(6) NOT NULL DEFAULT now(), updated_at timestamp(6) NOT NULL DEFAULT now(),
        generated_text text NOT NULL, structured_content json, is_canonical boolean NOT NULL, quiz_generated boolean NOT NULL,
        quiz_generation_attempted boolean NOT NULL, word_count int, language varchar(255) NOT NULL DEFAULT 'English', title varchar(255));
      CREATE UNIQUE INDEX _generated_lesson_lang_uc ON generated_lessons (lesson_id, language);`)
  })
  afterAll(() => db.close())
  beforeEach(async () => {
    await db.exec("TRUNCATE courses, modules, lessons, generated_lessons")
    await db.query("insert into courses values ($1, $2)", [mini.course.id, mini.course.uuid])
    for (const m of mini.course.modules) {
      await db.query("insert into modules values ($1, $2, $3)", [m.id, m.uuid, mini.course.id])
      for (const l of m.lessons) {
        await db.query("insert into lessons values ($1, $2, $3)", [l.id, l.uuid, m.id])
        await db.query(
          "insert into generated_lessons (uuid, lesson_id, course_id, status, updated_at, generated_text, structured_content, is_canonical, quiz_generated, quiz_generation_attempted) values ($1, $2, $3, 'APPROVED', $4::timestamp + interval '400 microseconds', '', '{}', true, true, true)",
          [l.generated_lessons[0].uuid, l.id, mini.course.id, l.generated_lessons[0].updated_at.replace("Z", "")],
        )
      }
    }
  })

  it("adds an approved Arabic row beside each English one, word for word", async () => {
    const tricky = arabic.map((l, i) => (i ? l : { ...l, title: "درس 'الأول' \\ $check$" }))
    const english = (await rows()).filter((r) => r.language === "English")
    await run(arabicLessonsSql({ courseId, lessons: tricky }))
    const after = await rows()
    const added = after.filter((r) => r.language === "Arabic")
    expect(after.filter((r) => r.language === "English")).toEqual(english)
    expect(added).toHaveLength(lessons.length)
    expect(added.every((r) => r.status === "APPROVED" && r.is_canonical)).toBe(true)
    expect(added.map((r) => r.title).sort()).toEqual(tricky.map((l) => l.title).sort())
    expect(added.map((r) => r.structured_content)).toEqual(expect.arrayContaining(tricky.map((l) => JSON.parse(JSON.stringify(l.content)))))
  })

  it("doesn't overwrite Arabic unless asked, and then keeps the same row", async () => {
    await run(arabicLessonsSql({ courseId, lessons: arabic }))
    const before = await rows()
    const edited = arabic.map((l) => ({ ...l, title: "عنوان جديد" }))
    await expect(run(arabicLessonsSql({ courseId, lessons: edited }))).rejects.toThrow(/already have Arabic/)
    expect(await rows()).toEqual(before)
    await run(arabicLessonsSql({ courseId, lessons: edited, replace: true }))
    const after = await rows()
    expect(after.map((r) => r.uuid)).toEqual(before.map((r) => r.uuid))
    expect(new Set(after.filter((r) => r.language === "Arabic").map((r) => r.title))).toEqual(new Set(["عنوان جديد"]))
  })

  it("changes nothing when the English moved on or the course isn't there", async () => {
    await db.exec("update generated_lessons set updated_at = updated_at + interval '1 minute' where id = (select min(id) from generated_lessons)")
    await expect(run(arabicLessonsSql({ courseId, lessons: arabic }))).rejects.toThrow(/English of 1 lesson/)
    await expect(run(arabicLessonsSql({ courseId: OWNER, lessons: arabic }))).rejects.toThrow(/not in this course/)
    expect((await rows()).some((r) => r.language === "Arabic")).toBe(false)
  })
})
