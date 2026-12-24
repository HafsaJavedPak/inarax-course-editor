// Checks a translated lesson against the platform's original. Learners' progress, points and answers are
// stored against the ids of sections and blocks, and answer keys are positions in lists, so a translation
// may change the words and nothing else.

import { uploadUrlsIn } from "@/lib/uploads"

export type Comparison = {
  /** What has to be fixed first: the lesson isn't the same lesson any more. */
  problems: string[]
  /** Where text is still word for word the original. */
  untranslated: string[]
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined }
type Rec = { [key: string]: Json | undefined }

/** Text that points at something else in the lesson, rather than words for the learner. */
const REFERENCE = /(^|_)ids?$|^correct_order$|^type$/
/** Where a pin sits on a picture: a translated screenshot may need it moved. */
const POSITION = /^[xy]$/
/** Addresses and code are the same in every language. */
const NOT_PROSE = /url$|^(code|solution)$|^metadata_fields$/

const isRec = (value: unknown): value is Rec => typeof value === "object" && value !== null && !Array.isArray(value)
const tokensIn = (text: string) => [...new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])].sort()
const hasWords = (text: string) => /\p{L}{2,}\s+\p{L}{2,}/u.test(text.replace(/```[\s\S]*?(```|$)/g, " "))

export function compareTranslation(original: unknown, translated: unknown): Comparison {
  const problems: string[] = []
  const untranslated: string[] = []
  const from = original as Rec
  const to = translated as Rec

  const walk = (a: Json | undefined, b: Json | undefined, key: string, at: string) => {
    if (typeof a === "string" || typeof b === "string") {
      if (REFERENCE.test(key)) {
        if (a !== b) problems.push(`${at}: something was added, deleted or moved (expected “${String(a)}”, found “${String(b)}”)`)
        return
      }
      // An optional text may be left out or added.
      if ((a !== undefined && typeof a !== "string") || (b !== undefined && typeof b !== "string")) {
        problems.push(`${at}: isn't text in both`)
        return
      }
      const before = a ?? ""
      const after = b ?? ""
      const missing = tokensIn(before).filter((t) => !after.includes(t))
      const extra = tokensIn(after).filter((t) => !before.includes(t))
      if (missing.length) problems.push(`${at}: ${missing.join(", ")} is missing`)
      if (extra.length) problems.push(`${at}: ${extra.join(", ")} isn't in the original`)
      if (before === after && !NOT_PROSE.test(key) && hasWords(before)) untranslated.push(at)
      const known = new Set(uploadUrlsIn(before).map((u) => u.url))
      for (const { url } of uploadUrlsIn(after)) {
        if (!known.has(url)) problems.push(`${at}: the image ${url} is only in the editor. Upload it to the platform and use that address`)
      }
      return
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) {
        problems.push(`${at}: has ${b.length} ${b.length === 1 ? "item" : "items"}, the original has ${a.length}`)
        return
      }
      a.forEach((item, i) => walk(item, b[i], key, `${at} ${i + 1}`))
      return
    }
    if (isRec(a) && isRec(b)) {
      fields(a, b, at)
      return
    }
    if (a !== b && !(POSITION.test(key) && typeof a === "number" && typeof b === "number")) {
      problems.push(`${at}: is ${JSON.stringify(b) ?? "missing"}, the original has ${JSON.stringify(a) ?? "nothing"}`)
    }
  }

  const fields = (a: Rec, b: Rec, at: string, skip?: string) => {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (key !== skip) walk(a[key], b[key], key, `${at}, ${key}`)
  }

  /** The same sections (or blocks), in the same order. */
  const sameItems = (a: Rec[], b: Rec[], what: string, at: string) => {
    if (a.length === b.length && a.every((item, i) => item.id === b[i].id)) return true
    const ids = (list: Rec[]) => new Set(list.map((item) => item.id))
    const deleted = a.filter((item) => !ids(b).has(item.id)).length
    const added = b.filter((item) => !ids(a).has(item.id)).length
    const parts = [deleted && `${deleted} deleted`, added && `${added} added`].filter(Boolean)
    problems.push(`${at}: the ${what} aren't the original's (${parts.join(", ") || "in another order"})`)
    return false
  }

  const list = (value: Json | undefined) => (Array.isArray(value) ? (value as Rec[]) : [])
  fields(from, to, "Lesson", "sections")
  const sections = list(from.sections)
  if (sameItems(sections, list(to.sections), "sections", "Lesson")) {
    sections.forEach((section, s) => {
      const other = list(to.sections)[s]
      const at = `Section ${s + 1}`
      fields(section, other, at, "blocks")
      const blocks = list(section.blocks)
      if (!sameItems(blocks, list(other.blocks), "blocks", at)) return
      blocks.forEach((block, b) => fields(block, list(other.blocks)[b], `${at}, block ${b + 1} (${String(block.type)})`))
    })
  }
  return { problems, untranslated }
}
