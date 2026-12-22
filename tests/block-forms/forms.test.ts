// The form-driven blocks against inara-next's own schema (the vendored copy):
// every host block type is authorable, every form accepts the host's example
// content, and every field the host schema has appears in the form.
// tests/fixtures/host-block-defaults.json is inara-next's lesson builder defaults
// (components/admin/lesson-builder/blockDefaults.ts), one block per type.

import { describe, expect, it } from "vitest"
import { ZodArray, ZodBranded, ZodDefault, ZodEffects, ZodNullable, ZodObject, ZodOptional, type ZodTypeAny } from "zod/v3"

import { SPEC_BLOCK_TYPES, SPEC_FORMS, isSpecBlockType, type FieldSpec } from "@/lib/block-forms"
import { validateSpecBlock } from "@/lib/block-forms/validate"
import { BLOCK_CATALOG, createBlock, parseLesson } from "@/lib/lesson"
import { BLOCK_TYPES, LessonContentSchema } from "@/vendor/inara-player/lib/lesson-content/schema"

import defaults from "../fixtures/host-block-defaults.json"
import exercise from "../fixtures/host-python-exercise.json"

type Fixture = { id: string; type: string; personalized: boolean; data: Record<string, unknown> }
// The host's defaults for these two are blank, so they aren't valid examples.
const written: Record<string, Fixture> = {
  free_response: { id: "x", type: "free_response", personalized: false, data: { prompt: "What did you notice?", min_words: 20, guidance: ["Names one example"] } },
  checklist: { id: "x", type: "checklist", personalized: false, data: { title: "Before you start", items: [{ id: "i1", label: "Open the tool" }] } },
}
const fixtures = { ...(defaults as unknown as Record<string, Fixture>), ...written }

const unwrap = (t: ZodTypeAny): ZodTypeAny => {
  if (t instanceof ZodOptional || t instanceof ZodNullable || t instanceof ZodDefault) return unwrap(t._def.innerType ?? t._def.innerType)
  if (t instanceof ZodEffects) return unwrap(t._def.schema)
  if (t instanceof ZodBranded) return unwrap(t._def.type)
  return t
}

/** The host's `data` object for each block type. */
function hostDataSchemas(): Map<string, ZodObject<Record<string, ZodTypeAny>>> {
  const content = unwrap(LessonContentSchema) as ZodObject<Record<string, ZodTypeAny>>
  const section = unwrap((unwrap(content.shape.sections) as ZodArray<ZodTypeAny>).element) as ZodObject<Record<string, ZodTypeAny>>
  const union = unwrap((unwrap(section.shape.blocks) as ZodArray<ZodTypeAny>).element) as unknown as { optionsMap: Map<unknown, ZodObject<Record<string, ZodTypeAny>>> }
  const out = new Map<string, ZodObject<Record<string, ZodTypeAny>>>()
  for (const [type, option] of union.optionsMap) out.set(String(type), unwrap(option.shape.data) as ZodObject<Record<string, ZodTypeAny>>)
  return out
}

/** Keys the host schema defines that the form doesn't draw, as "path". */
function missingFields(schema: ZodObject<Record<string, ZodTypeAny>>, fields: FieldSpec[], path = ""): string[] {
  const missing: string[] = []
  for (const [key, raw] of Object.entries(schema.shape)) {
    if (key === "id") continue // ids are minted by the editor
    const field = fields.find((f) => f.key === key)
    if (!field) {
      missing.push(path + key)
      continue
    }
    const inner = unwrap(raw)
    const element = inner instanceof ZodArray ? unwrap(inner.element) : inner
    if (element instanceof ZodObject && "fields" in field) missing.push(...missingFields(element, field.fields, `${path}${key}.`))
  }
  return missing
}

describe("block forms", () => {
  it("covers every block type the host has (drift guard)", () => {
    const missing = BLOCK_TYPES.filter((type) => !(type in BLOCK_CATALOG))
    expect(missing).toEqual([])
  })

  it("has a form for exactly the types the host defines", () => {
    for (const type of SPEC_BLOCK_TYPES) expect(BLOCK_TYPES).toContain(type)
  })

  describe.each(SPEC_BLOCK_TYPES.filter((t) => t !== "workplace_scenario"))("%s", (type) => {
    it("accepts the host's example content", () => {
      const fixture = fixtures[type]
      expect(fixture, `no fixture for ${type}`).toBeTruthy()
      expect(validateSpecBlock({ type, personalized: false, data: fixture.data }, SPEC_FORMS[type].fields)).toEqual([])
    })
  })

  it("accepts a workplace scenario with and without generated text", () => {
    const form = SPEC_FORMS.workplace_scenario
    const data = { component_prompt: "Write a story about {{domain}}.", metadata_fields: ["domain"] }
    expect(validateSpecBlock({ type: "workplace_scenario", personalized: true, data }, form.fields)).toEqual([])
    expect(validateSpecBlock({ type: "workplace_scenario", personalized: true, data: { ...data, generated: { markdown: "A story." } } }, form.fields)).toEqual([])
    expect(validateSpecBlock({ type: "workplace_scenario", personalized: false, data }, form.fields)).not.toEqual([])
  })

  describe.each(SPEC_BLOCK_TYPES)("%s fields", (type) => {
    it("has a control for every field in the host schema", () => {
      const schema = hostDataSchemas().get(type)
      expect(schema, `host has no ${type}`).toBeTruthy()
      expect(missingFields(schema!, SPEC_FORMS[type].fields)).toEqual([])
    })

    it("starts as a new block the host schema can check (blanks are for the author to fill in)", () => {
      const block = createBlock(type)
      expect(block.personalized).toBe("personalized" in SPEC_FORMS[type])
      // Complaints are fine (blank text, "pick a category"); a starter the host can't even parse as this type is not.
      const issues = validateSpecBlock(block, SPEC_FORMS[type].fields)
      for (const issue of issues) expect(issue.message).not.toMatch(/Invalid discriminator|expected/i)
      // …and it round-trips through the lesson parser untouched.
      expect(parseLesson({ version: 1, format: "blocks", sections: [{ id: "s", required_to_advance: true, blocks: [block] }] })).toEqual({
        lesson: { version: 1, format: "blocks", sections: [{ id: "s", required_to_advance: true, blocks: [block] }] },
      })
    })

    it("is a known form type", () => {
      expect(isSpecBlockType(type)).toBe(true)
    })
  })

  describe("free_response output (a prompt that fills in from the answers)", () => {
    const base = { prompt: "Describe your deck.", fields: [{ id: "f1", label: "Topic", long: false, optional: false }] }
    const check = (output: unknown, extra: Record<string, unknown> = {}) =>
      validateSpecBlock({ type: "free_response", personalized: false, data: { ...base, ...extra, output } }, SPEC_FORMS.free_response.fields)

    it("accepts a template that names a field, with or without a link", () => {
      expect(check({ heading: "Your prompt", template: "Make a deck about {{f1}}." })).toEqual([])
      expect(check({ heading: "Your prompt", template: "Make a deck about {{f1}}.", link: { label: "Open Gamma", url: "https://gamma.app" } })).toEqual([])
    })

    it("rejects a template with no field, an unknown field, or a link that isn't an address", () => {
      expect(check({ heading: "Your prompt", template: "No blanks here." })).not.toEqual([])
      expect(check({ heading: "Your prompt", template: "About {{nope}}." })).not.toEqual([])
      expect(check({ heading: "Your prompt", template: "About {{f1}}.", link: { label: "Open", url: "gamma" } })).not.toEqual([])
    })

    it("needs a one-entry form", () => {
      expect(check({ heading: "Your prompt", template: "About {{f1}}." }, { entries: 2 })).not.toEqual([])
    })
  })

  describe("slider_set score ranges", () => {
    const base = { mode: "rate", levels: ["No", "Somewhat", "Yes"], items: [{ id: "i1", text: "Writes drafts" }] }
    const check = (bands: unknown, mode = "rate") =>
      validateSpecBlock({ type: "slider_set", personalized: false, data: { ...base, mode, bands } }, SPEC_FORMS.slider_set.fields)

    it("accepts ranges that start at 0 with different starts", () => {
      expect(check([{ min: 0, text: "Just starting" }, { min: 2, text: "Well on your way" }])).toEqual([])
    })

    it("rejects ranges with no 0 start, repeated starts, or in judge mode", () => {
      expect(check([{ min: 1, text: "Starting" }])).not.toEqual([])
      expect(check([{ min: 0, text: "A" }, { min: 0, text: "B" }])).not.toEqual([])
      expect(check([{ min: 0, text: "A" }], "judge")).not.toEqual([])
    })
  })

  describe("python_repl (code box and notebook)", () => {
    const check = (data: Record<string, unknown>) => validateSpecBlock({ type: "python_repl", personalized: false, data }, SPEC_FORMS.python_repl.fields)
    const notebook = [
      { kind: "text", text: "Run the cells in order." },
      { kind: "code", code: "prices = [120, 80, 45]" },
      { kind: "code", code: "print(sum(prices))" },
    ]

    it("accepts a code box, with or without starter code", () => {
      expect(check({ mode: "editor", code: 'print("hi")' })).toEqual([])
      expect(check({ mode: "editor" })).toEqual([])
    })

    it("accepts a notebook of text and code cells", () => {
      expect(check({ mode: "notebook", cells: notebook })).toEqual([])
    })

    it("rejects a notebook with no code cell, a blank text cell, or too many cells", () => {
      expect(check({ mode: "notebook", cells: [{ kind: "text", text: "Only words." }] })).not.toEqual([])
      expect(check({ mode: "notebook", cells: [{ kind: "text", text: "" }, { kind: "code", code: "x = 1" }] })).not.toEqual([])
      expect(check({ mode: "notebook", cells: Array.from({ length: 31 }, () => ({ kind: "code", code: "x = 1" })) })).not.toEqual([])
    })

    it("rejects starter code over 10,000 characters", () => {
      expect(check({ mode: "editor", code: "x".repeat(10_001) })).not.toEqual([])
    })

    it("accepts the host's exercise example, in a notebook or a code box", () => {
      expect(check(exercise)).toEqual([])
      expect(check({ mode: "editor", code: "def total(values):\n    pass", tests: exercise.tests })).toEqual([])
    })

    it("rejects a check with no name or code, too many checks, or limits out of range, naming the field", () => {
      expect(check({ ...exercise, tests: [{ name: "", code: "assert True" }] }).map((i) => i.message)).toEqual(["Checks › Check 1 › What it checks (learners see this) can't be empty"])
      expect(check({ ...exercise, tests: [{ name: "Adds", code: "" }] }).map((i) => i.message)).toEqual(["Checks › Check 1 › Check code can't be empty"])
      expect(check({ ...exercise, tests: Array.from({ length: 21 }, () => exercise.tests[0]) })).not.toEqual([])
      expect(check({ ...exercise, points: -1 })).not.toEqual([])
      expect(check({ ...exercise, checks_before_skip: 0 })).not.toEqual([])
    })

    it("shows the points, skip and solution fields only once there is a check", () => {
      const shown = (data: Record<string, unknown>) => SPEC_FORMS.python_repl.fields.filter((f) => !f.when || f.when(data, data)).map((f) => f.key)
      expect(shown({ mode: "notebook", cells: notebook })).toEqual(["prompt", "mode", "cells", "tests"])
      expect(shown(exercise)).toEqual(["prompt", "mode", "cells", "tests", "points", "checks_before_skip", "solution"])
    })

    it("knows every key a host notebook cell has (the cells editor is custom, so the field check above can't see inside it)", () => {
      const cell = unwrap((unwrap(hostDataSchemas().get("python_repl")!.shape.cells) as ZodArray<ZodTypeAny>).element) as unknown as { options: ZodObject<Record<string, ZodTypeAny>>[] }
      expect(cell.options.map((o) => Object.keys(o.shape))).toEqual([["kind", "text"], ["kind", "code", "locked"]])
    })
  })
})
