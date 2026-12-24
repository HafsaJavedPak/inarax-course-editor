// @vitest-environment happy-dom
import { Editor } from "@tiptap/core"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"

import { LessonPlayer } from "@/components/preview/lesson-player"
import { getMarkdown } from "@/components/tiptap-extension/markdown-extension"
import { createSimpleEditorExtensions } from "@/components/tiptap-templates/simple/simple-editor"
import { isArabicText } from "@/lib/arabic"

// The player reads the page address, which only exists inside a Next page.
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useSearchParams: () => new URLSearchParams() }))

const ARABIC = "## مقدمة\n\n- الأول\n- الثاني\n\n| البند | الشرح |\n| --- | --- |\n| واحد | اثنان |\n\n:::note ملاحظة مهمة\nنص الملاحظة\n:::"

describe("isArabicText", () => {
  it.each([
    ["", false],
    ["123 – 456", false],
    ["What is AI?", false],
    ["The Arabic word for book is كتاب, and it is a common one", false],
    ["ما هو الذكاء الاصطناعي؟", true],
    ["استخدم ChatGPT أو Claude لكتابة رسالة", true],
    ["مثال:\n```python\nprint('hello world, this is a long line of code')\n```", true],
  ])("%j → %s", (text, arabic) => expect(isArabicText(text)).toBe(arabic))
})

describe("the visual editor", () => {
  let editor: Editor
  afterEach(() => editor.destroy())
  const open = (content: string) => (editor = new Editor({ element: document.createElement("div"), extensions: createSimpleEditorExtensions(), content }))
  const dir = () => editor.view.dom.getAttribute("dir")

  it("runs right to left for Arabic and stays as it was for English", () => {
    open(ARABIC)
    expect(dir()).toBe("rtl")
    expect(editor.view.dom.getAttribute("lang")).toBe("ar")
    editor.destroy()
    open("Some English")
    expect(dir()).toBeNull()
  })

  it("follows the text as it's written", () => {
    open("")
    editor.commands.insertContent("مرحبا بكم")
    expect(dir()).toBe("rtl")
    editor.commands.setContent("Hello again")
    expect(dir()).toBeNull()
  })

  it("saves no trace of the direction in the lesson", () => {
    open(ARABIC)
    const saved = getMarkdown(editor)
    expect(saved).not.toMatch(/dir=|rtl|</)
    editor.destroy()
    expect(getMarkdown(open(saved))).toBe(saved)
  })
})

describe("the preview", () => {
  const lesson = (markdown: string) => ({
    version: 1,
    format: "blocks",
    sections: [{ id: "11111111-1111-4111-8111-111111111111", title: "1", required_to_advance: false, blocks: [{ id: "22222222-2222-4222-8222-222222222222", type: "rich_text", personalized: false, data: { markdown } }] }],
  })
  let root: Root
  afterEach(() => act(() => root.unmount()))
  async function html(markdown: string) {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    const el = document.createElement("div")
    root = createRoot(el)
    await act(async () => root.render(createElement(LessonPlayer, { lesson: lesson(markdown) })))
    return el.innerHTML
  }

  it("shows an Arabic lesson as Arabic learners see it", async () => {
    const out = await html("مرحبا بكم في الدرس")
    expect(out).toContain('dir="rtl" lang="ar"')
    expect(out).toContain("نهاية المعاينة") // the player's own words, not the lesson's
  })

  it("leaves English lessons alone", async () => {
    const out = await html("Welcome to the lesson")
    expect(out).toContain('dir="ltr" lang="en"')
    expect(out).toContain("End of preview")
  })
})
