import type { Node as PMNode } from "@tiptap/pm/model"
import type MarkdownIt from "markdown-it"
import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { cleanCalloutTitle, isCalloutClosing, parseCalloutOpening } from "@/lib/callouts"

/** Reads ":::tip Title" … ":::" into <div data-callout="tip" data-title="Title">…</div>. */
function calloutPlugin(md: MarkdownIt) {
  md.block.ruler.before(
    "fence",
    "callout",
    (state, startLine, endLine, silent) => {
      const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n])
      const opening = state.sCount[startLine] === 0 && state.blkIndent === 0 ? parseCalloutOpening(line(startLine)) : null
      if (!opening) return false

      let closing = startLine + 1
      while (closing < endLine && !isCalloutClosing(line(closing))) closing++
      if (closing >= endLine) return false // never closed: leave it as text
      if (silent) return true

      const { lineMax } = state
      const open = state.push("callout_open", "div", 1)
      open.block = true
      open.map = [startLine, closing]
      open.attrSet("data-callout", opening.kind)
      if (opening.title) open.attrSet("data-title", opening.title)
      state.lineMax = closing
      state.md.block.tokenize(state, startLine + 1, closing)
      state.lineMax = lineMax
      state.push("callout_close", "div", -1).block = true
      state.line = closing + 1
      return true
    },
    { alt: ["paragraph", "list", "blockquote"] },
  )
}

// tiptap-markdown runs `setup` before every parse, on the same parser.
const ready = new WeakSet<MarkdownIt>()

export const calloutMarkdown = {
  serialize(state: MarkdownSerializerState, node: PMNode) {
    const title = cleanCalloutTitle(node.attrs.title).trim()
    state.write(`:::${node.attrs.kind}${title ? ` ${title}` : ""}`)
    state.ensureNewLine()
    state.renderContent(node)
    state.flushClose(1)
    state.write(":::")
    state.closeBlock(node)
  },
  parse: {
    setup(md: MarkdownIt) {
      if (ready.has(md)) return
      ready.add(md)
      md.use(calloutPlugin)
    },
  },
}
