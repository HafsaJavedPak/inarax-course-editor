import type { Node as PMNode } from "@tiptap/pm/model"
import type MarkdownIt from "markdown-it"

import { addBoxRule } from "@/components/tiptap-extension/box-markdown"
import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { isCalloutKind } from "@/lib/callouts"
import { formatBoxOpening } from "@/lib/lesson-boxes"

export const calloutMarkdown = {
  serialize(state: MarkdownSerializerState, node: PMNode) {
    state.write(formatBoxOpening(node.attrs.kind, node.attrs.title))
    state.ensureNewLine()
    state.renderContent(node)
    state.flushClose(1)
    state.write(":::")
    state.closeBlock(node)
  },
  parse: {
    /** Reads ":::tip Title" … ":::" into <div data-callout="tip" data-title="Title">…</div>. */
    setup(md: MarkdownIt) {
      addBoxRule(md, {
        name: "callout",
        accepts: (box) => isCalloutKind(box.name),
        render(state, box, _body, parseBody) {
          const open = state.push("callout_open", "div", 1)
          open.block = true
          open.attrSet("data-callout", box.name)
          if (box.title) open.attrSet("data-title", box.title)
          parseBody()
          state.push("callout_close", "div", -1).block = true
        },
      })
    },
  },
}
