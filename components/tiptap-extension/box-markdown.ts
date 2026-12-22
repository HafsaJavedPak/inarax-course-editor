import type MarkdownIt from "markdown-it"

import { isBoxClosing, parseBoxOpening, type LessonBox } from "@/lib/lesson-boxes"

type BlockState = Parameters<Parameters<MarkdownIt["block"]["ruler"]["push"]>[1]>[0]

/** How one kind of ::: box is read. */
export type BoxRule = {
  name: string
  accepts: (box: LessonBox, body: string[]) => boolean
  /** Pushes the box's tokens. `parseBody` reads the lines inside it as markdown. */
  render: (state: BlockState, box: LessonBox, body: string[], parseBody: () => void) => void
}

const added = new WeakMap<MarkdownIt, Set<string>>()

/** Teaches the parser a kind of ::: box, once: tiptap-markdown runs `setup` before every parse, on the same parser. */
export function addBoxRule(md: MarkdownIt, rule: BoxRule) {
  const names = added.get(md) ?? new Set()
  if (names.has(rule.name)) return
  added.set(md, names.add(rule.name))

  md.block.ruler.before(
    "fence",
    rule.name,
    (state, startLine, endLine, silent) => {
      const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n])
      const box = state.sCount[startLine] === 0 && state.blkIndent === 0 ? parseBoxOpening(line(startLine)) : null
      if (!box) return false

      const body: string[] = []
      let closing = startLine + 1
      for (; closing < endLine && !isBoxClosing(line(closing)); closing++) body.push(line(closing))
      if (closing >= endLine) return false // never closed: leave it as text
      if (!rule.accepts(box, body)) return false
      if (silent) return true

      rule.render(state, box, body, () => {
        const { lineMax } = state
        state.lineMax = closing
        state.md.block.tokenize(state, startLine + 1, closing)
        state.lineMax = lineMax
      })
      state.line = closing + 1
      return true
    },
    { alt: ["paragraph", "list", "blockquote"] },
  )
}
