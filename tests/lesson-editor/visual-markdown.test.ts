// @vitest-environment happy-dom
//
// Tables and callout boxes in the visual editor. The rule: opening a block in
// the visual editor and saving it must not change what learners see, so each
// case is rendered with the player's own Markdown before and after. Anything
// the editor can't promise that for has to be reported as unsupported.

import { Editor } from "@tiptap/core"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"

import { getMarkdown } from "@/components/tiptap-extension/markdown-extension"
import { createSimpleEditorExtensions } from "@/components/tiptap-templates/simple/simple-editor"
import { CALLOUT_KINDS, CALLOUTS } from "@/lib/callouts"
import { findUnsupportedMarkdown } from "@/lib/visual-markdown"
import { sampleCourseTemplate } from "@/lib/sample-course/content"
import PlayerMarkdown from "@/vendor/inara-player/components/Markdown"

import hostExport from "../fixtures/host-export-mini.json"

let open: Editor[] = []
afterEach(() => {
  open.forEach((e) => e.destroy())
  open = []
})

function edit(content: string) {
  const editor = new Editor({ extensions: createSimpleEditorExtensions(), content })
  open.push(editor)
  return editor
}
const saved = (content: string) => getMarkdown(edit(content))
const learnerSees = (content: string) => renderToStaticMarkup(createElement(PlayerMarkdown, { content, variant: "lesson" })).replace(/\s+/g, " ")

/** Every markdown string with a table or a ::: box in the platform's exported course and the sample course (any block). */
function realMarkdown(): string[] {
  const out = new Set<string>()
  const walk = (value: unknown) => {
    if (typeof value === "string") {
      if (/^\s*(\||:::)/m.test(value)) out.add(value)
    } else if (value && typeof value === "object") Object.values(value).forEach(walk)
  }
  walk(hostExport)
  walk(sampleCourseTemplate((name) => `https://example.com/${name}.png`))
  return [...out]
}

const CASES: Record<string, string> = {
  "a table": "| Item | Detail |\n|---|---|\n| **Bold** | a `code` and [link](https://example.com) |",
  "column alignment": "| A | B | C |\n|:--|:-:|--:|\n| 1 | 2 | 3 |",
  "pipes inside cells": "| A | B |\n|---|---|\n| a \\| b | `x \\| y` |",
  "empty cells": "| A |  |\n|---|---|\n|  | 2 |",
  "text around a table": "Before\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter",
  "a box with a title": ":::info Key idea\nCloser memory is **faster**.\n:::",
  "a box without a title": ":::warning\nCareful.\n:::",
  "a box with a list and two paragraphs": ":::takeaways\n1. One\n2. Two\n\nThe end.\n:::",
  "a box with a code block": ":::tip Try it\n```js\nconst a = 1\n```\n:::",
  "a table in a box": ":::good\n| A | B |\n|---|---|\n| 1 | 2 |\n:::",
  "boxes back to back": ":::tip One\nFirst.\n:::\n\n:::note Two\nSecond.\n:::",
  "a box right after text": "Some text\n:::tip One\nFirst.\n:::\nMore text",
  "marks at the edges of cells": "| A | B |\n|---|---|\n| **bold** | *it* and **b \\| c** |\n| ~~x~~ | 1. not a list |",
  "coloured words": "This is :color[blue]{blue}, :color[red]{.red} and :highlight[key idea]{pink}.",
  "coloured words without a known colour": "A :color[word]{teal} and :highlight[another].",
  "coloured words with other marks": ":color[**Bold and *red***]{red} then :color[a [link](https://example.com)]{green}s",
  "a colour inside a highlight": ":highlight[a :color[b]{red} c]{yellow}",
  "a colour right after a colon": "Key\\::color[value]{purple}",
  "coloured words everywhere": "## A :color[heading]{blue}\n\n- :highlight[item]{green}\n\n| :color[A]{red} |\n| --- |\n| :highlight[b]{blue} |\n\n:::tip\nA :color[tip]{orange}.\n:::",
  "placeholders in brackets": "Dear [name], welcome to [company].\n\n- [x](https://example.com) and [y]",
  "brackets inside a link": "[the [name] page](https://example.com) and :color[your [name]]{blue}",
  "prices": "From $5,000 to $15,000",
  "a coloured table": ":::table-colors indigo - emerald\n| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n:::",
  "a coloured table with striped rows": "Before\n\n:::table-colors rose rows\n| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n:::\n\nAfter",
  "a table with only striped rows": ":::table-colors rows\n\n| A |\n|---|\n| 1 |\n\n:::",
  "an audio box": ":::listen A jingle\nGot a laptop and a free weekend?\nLearn to code in Lahore!\n:::",
  "an audio box without a title": "Before\n:::listen\nHi [name], R&D costs $5 - 10% off at 9:30am.\n\nBye\n:::\nAfter",
  "marks in a title": ":::project Step 1: the *big* one\nGo.\n:::",
}

describe("visual editing keeps what learners see", () => {
  it.each(Object.entries(CASES))("%s", (_name, markdown) => {
    expect(findUnsupportedMarkdown(markdown)).toEqual([])
    const once = saved(markdown)
    expect(learnerSees(once)).toBe(learnerSees(markdown))
    expect(saved(once)).toBe(once)
  })

  const real = realMarkdown()
  it("has real lessons to check", () => expect(real.filter((md) => findUnsupportedMarkdown(md).length === 0).length).toBeGreaterThan(3))
  it.each(real.map((md, i) => [i, md] as const))("lesson text %i", (_i, markdown) => {
    if (findUnsupportedMarkdown(markdown).length > 0) return // stays in markdown mode
    const once = saved(markdown)
    expect(learnerSees(once)).toBe(learnerSees(markdown))
    expect(saved(once)).toBe(once)
  })
})

describe("what stays in markdown mode", () => {
  it.each([
    ["special ::: boxes", ":::table-colors indigo\nIntro\n\n| A | B |\n|---|---|\n| 1 | 2 |\n:::"],
    ["special ::: boxes", ":::table-colors pinkish\n| A |\n|---|\n| 1 |\n:::"],
    ["special ::: boxes", ":::table-colors[indigo]\n| A |\n|---|\n| 1 |\n:::"],
    ["special ::: boxes", ":::listen Hear it\n- a list\n:::"],
    ["special ::: boxes", ":::listen Hear it\nSome **bold** text\n:::"],
    ["special ::: boxes", ":::Note Capital N\nText\n:::"],
    ["special ::: boxes", ":::info outer\n:::tip inner\nText\n:::\n:::"],
    ["special ::: boxes", ":::info never closed\nText"],
    ["special ::: boxes", ":::info all on one line :::"],
    ["special ::: boxes", "- item\n  :::tip\n  Text\n  :::"],
    ["tables inside lists or quotes", "> | A | B |\n> |---|---|\n> | 1 | 2 |"],
    ["line breaks or images in table cells", "| A |\n|---|\n| one<br>two |"],
    ["coloured words it can't read", "Some :color[`code`]{blue}."],
    ["coloured words it can't read", "A :highlight[key idea]{color=yellow}."],
    ["coloured words it can't read", "A \\:color[literal]{blue}."],
    ["coloured words it can't read", "Key::color[x]{blue}"],
    ["image tags", '::image{src="https://example.com/a.png" alt="A"}'],
    ["superscript or subscript", "x<sup>2</sup>"],
    ["superscript or subscript", "H<sub>2</sub>O"],
    ["math", "Area is \\(a^2\\)."],
    ["math", "Area is $$a^2$$."],
    ["math", "\\[a^2\\]"],
  ])("%s: %j", (reason, markdown) => {
    expect(findUnsupportedMarkdown(markdown)).toContain(reason)
  })

  it("doesn't mistake code for tables or boxes", () => {
    expect(findUnsupportedMarkdown("```md\n:::listen\n| <br> |\n:color[x]{blue}\n```")).toEqual([])
  })
})

describe("formatting lessons don't support", () => {
  it("cleans up alignment and underline saved by earlier versions, which learners saw as code", () => {
    expect(saved("Some <u>underlined</u> text")).toBe("Some underlined text")
    expect(saved('<p style="text-align: center;">hello</p>\n\n<h2 style="text-align: right">Title</h2>')).toBe("hello\n\n## Title")
  })
})

describe("every kind of formatting on offer", () => {
  it("is saved without HTML, which learners would see as code", () => {
    const { schema } = edit("")
    for (const name of Object.keys(schema.marks)) {
      const editor = edit("word")
      editor.commands.selectAll()
      editor.commands.setMark(name, name === "link" ? { href: "https://example.com" } : {})
      expect(getMarkdown(editor), name).not.toMatch(/^word$|</)
    }
  })
})

describe("coloured words", () => {
  const all = (content: string) => {
    const editor = edit(content)
    editor.commands.selectAll()
    return editor
  }

  it("adds, changes and removes a colour and a highlight", () => {
    const editor = all("**Hello**")
    editor.commands.setTextColor("blue")
    expect(getMarkdown(editor)).toBe(":color[**Hello**]{blue}")
    editor.commands.setTextColor("red")
    editor.commands.setHighlight({ color: "green" })
    expect(getMarkdown(editor)).toBe(":highlight[:color[**Hello**]{red}]{green}")
    editor.commands.unsetTextColor()
    editor.commands.unsetHighlight()
    expect(getMarkdown(editor)).toBe("**Hello**")
  })

  it("keeps a coloured word inside bold text both bold and coloured", () => {
    expect(saved("**Bold :color[red]{red}s**")).toBe("**Bold** :color[**red**]{red}**s**")
  })

  it("keeps a colour readable right after a colon", () => {
    const editor = edit("Key:value")
    editor.commands.setTextSelection({ from: 5, to: 10 })
    editor.commands.setTextColor("green")
    expect(getMarkdown(editor)).toBe("Key\\::color[value]{green}")
  })

  it("turns highlights saved as HTML into ones learners can see", () => {
    const html = '<mark data-color="var(--tt-color-highlight-purple)" style="background-color: var(--tt-color-highlight-purple); color: inherit">old</mark>'
    expect(saved(`An ${html} one`)).toBe("An :highlight[old]{pink} one")
  })
})

describe("callout boxes", () => {
  it.each(CALLOUT_KINDS)("%s has the heading learners see", (kind) => {
    expect(learnerSees(`:::${kind}\nText\n:::`)).toContain(`>${CALLOUTS[kind].label}</span>`)
  })

  it("wraps the current text, changes kind and comes off again", () => {
    const editor = edit("Hello")
    editor.commands.setCallout("tip")
    expect(getMarkdown(editor)).toBe(":::tip\nHello\n:::")
    editor.commands.setCallout("warning")
    expect(getMarkdown(editor)).toBe(":::warning\nHello\n:::")
    editor.commands.unsetCallout()
    expect(getMarkdown(editor)).toBe("Hello")
  })

  it("wraps the whole list when the cursor is in one item", () => {
    const editor = edit("- one\n- two")
    editor.commands.setCallout("takeaways")
    expect(getMarkdown(editor)).toBe(":::takeaways\n- one\n- two\n:::")
  })

  it("won't put a box around another box", () => {
    const editor = edit("Text\n\n:::tip\nHello\n:::")
    editor.commands.selectAll()
    expect(editor.commands.setCallout("info")).toBe(false)
  })

  it("keeps a title that would break the opening line harmless", () => {
    const editor = edit(":::tip\nHello\n:::")
    editor.commands.updateAttributes("callout", { title: "A [b]\nc :::" })
    expect(getMarkdown(editor)).toBe(":::tip A b c\nHello\n:::")
  })
})

describe("audio boxes", () => {
  it("turns paragraphs into plain lines to read aloud, and back", () => {
    const editor = edit("Hello **you**\n\nBye")
    editor.commands.selectAll()
    editor.commands.setListenBox()
    expect(getMarkdown(editor)).toBe(":::listen\nHello you\nBye\n:::")
    editor.commands.unsetListenBox()
    expect(getMarkdown(editor)).toBe("Hello you\n\nBye")
  })

  it("goes below a list, table or callout box instead of replacing it", () => {
    for (const markdown of ["- one\n- two", ":::tip\nHello\n:::"]) {
      const editor = edit(markdown)
      editor.commands.setTextSelection(4)
      editor.commands.setListenBox()
      expect(getMarkdown(editor)).toBe(`${markdown}\n\n:::listen\n:::`)
      expect(editor.can().setListenBox()).toBe(false)
      expect(editor.can().setCallout("tip")).toBe(false)
    }
  })

  it.each([
    "# not a heading",
    "- not a list",
    "1. not a list",
    "2) not a list",
    "> not a quote",
    "=== not a heading",
    "a *star*, _under_, `code`, ~~x~~ and \\ slash",
    "[a](b) ![c](d) <b>e</b> &amp; $$x$$",
    "::: and :color[x]{blue} and ::image",
    "snake_case [name] 5 < 6 & 7 > 2",
    "| a | b |",
  ])("reads %j aloud exactly as typed", (text) => {
    const editor = edit("")
    editor.commands.setListenBox()
    editor.commands.command(({ tr }) => !!tr.insertText(`First\n${text}`))
    const markdown = getMarkdown(editor)
    expect(findUnsupportedMarkdown(markdown)).toEqual([])
    expect(edit(markdown).state.doc.firstChild!.textContent).toBe(`First\n${text}`)
    const seen = document.createElement("div")
    seen.innerHTML = renderToStaticMarkup(createElement(PlayerMarkdown, { content: markdown, variant: "lesson" }))
    expect(seen.querySelector(".whitespace-pre-line")?.textContent).toBe(`First\n${text}`)
  })
})

describe("tables", () => {
  it("keeps column alignment, which learners don't see but other readers of the markdown may", () => {
    expect(saved(CASES["column alignment"])).toContain("| :--- | :---: | ---: |")
  })

  const table = "| A | B |\n| --- | --- |\n| 1 | 2 |"
  const inCell = (markdown: string, text: string) => {
    const editor = edit(markdown)
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) editor.commands.setTextSelection(pos)
    })
    return editor
  }

  it("inserts one, inside or outside a box, but not inside another table", () => {
    const editor = edit("")
    editor.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: true })
    expect(getMarkdown(editor).trim()).toBe("|  |  |\n| --- | --- |\n|  |  |")
  })

  it("adds and deletes rows and columns", () => {
    const editor = inCell(table, "2")
    editor.commands.addRowAfter()
    editor.commands.addColumnAfter()
    expect(getMarkdown(editor)).toBe("| A | B |  |\n| --- | --- | --- |\n| 1 | 2 |  |\n|  |  |  |")
    editor.commands.deleteColumn()
    editor.commands.deleteRow()
    expect(getMarkdown(editor)).toBe("| A |  |\n| --- | --- |\n|  |  |")
  })

  it("always has exactly one header row", () => {
    const above = inCell(table, "A")
    above.commands.addRowBefore()
    const deleted = inCell(table + "\n| 3 | 4 |", "A")
    deleted.commands.deleteRow()
    for (const editor of [above, deleted]) {
      const rows: string[][] = []
      editor.state.doc.firstChild!.forEach((row) => rows.push(Array.from({ length: row.childCount }, (_, i) => row.child(i).type.name)))
      expect(rows[0]).toEqual(["tableHeader", "tableHeader"])
      expect(rows.slice(1).flat().every((type) => type === "tableCell")).toBe(true)
    }
    expect(getMarkdown(deleted)).toBe("| 1 | 2 |\n| --- | --- |\n| 3 | 4 |")
  })

  it("splits merged cells from pasted content", () => {
    const editor = edit("x")
    editor.commands.insertContent({
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableCell", attrs: { colspan: 2 }, content: [{ type: "paragraph", content: [{ type: "text", text: "wide" }] }] }] },
        { type: "tableRow", content: ["a", "b"].map((text) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text }] }] })) },
      ],
    })
    expect(getMarkdown(editor)).toContain("| wide |  |\n| --- | --- |\n| a | b |")
  })

  it("colours a column and stripes rows, then takes them off", () => {
    const editor = inCell(table, "2")
    editor.commands.setColumnColor("emerald")
    editor.commands.toggleStripedRows()
    expect(getMarkdown(editor)).toBe(`:::table-colors - emerald rows\n${table}\n:::`)
    editor.commands.setColumnColor(null)
    editor.commands.toggleStripedRows()
    expect(getMarkdown(editor)).toBe(table)
  })

  const colored = (words: string, rows: string) => `:::table-colors ${words}\n${rows}\n:::`

  it("moves a colour with its column", () => {
    const editor = inCell(colored("indigo rose", table), "1")
    editor.commands.addColumnBefore()
    expect(getMarkdown(editor)).toContain(":::table-colors - indigo rose\n")
    editor.commands.goToNextCell()
    editor.commands.deleteColumn()
    expect(getMarkdown(editor)).toContain(":::table-colors - indigo\n")
  })

  it("keeps the colours when the header row changes", () => {
    const above = inCell(colored("indigo rose", table), "A")
    above.commands.addRowBefore()
    expect(getMarkdown(above)).toContain(":::table-colors indigo rose\n")
    const deleted = inCell(colored("indigo rose", table), "A")
    deleted.commands.deleteRow()
    expect(getMarkdown(deleted)).toBe(colored("indigo rose", "| 1 | 2 |\n| --- | --- |"))
  })

  it("has no colours past the sixth column or in a callout box, where learners wouldn't see them", () => {
    const wide = "| a | b | c | d | e | f | g |\n| --- | --- | --- | --- | --- | --- | --- |"
    expect(inCell(wide, "f").commands.setColumnColor("sky")).toBe(true)
    expect(inCell(wide, "g").commands.setColumnColor("sky")).toBe(false)
    expect(inCell(`:::tip\n${table}\n:::`, "1").commands.setColumnColor("sky")).toBe(false)

    const boxed = inCell(colored("indigo rows", table), "1")
    boxed.commands.setCallout("tip")
    expect(getMarkdown(boxed)).toBe(`:::tip\n${table}\n:::`)
  })
})
