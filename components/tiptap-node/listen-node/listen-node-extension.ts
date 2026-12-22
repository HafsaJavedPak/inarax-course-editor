import { Node } from "@tiptap/core"
import type { Node as PMNode } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"
import { ReactNodeViewRenderer } from "@tiptap/react"
import type MarkdownIt from "markdown-it"

import { addBoxRule } from "@/components/tiptap-extension/box-markdown"
import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { ListenNode as ListenNodeComponent } from "@/components/tiptap-node/listen-node/listen-node"
import { formatBoxOpening } from "@/lib/lesson-boxes"
import { formatListenText, LISTEN_BOX, parseListenText } from "@/lib/listen-box"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    listenBox: {
      /** Turns the selected paragraphs into an audio box, or adds an empty one below anything else. */
      setListenBox: () => ReturnType
      /** Turns the audio box the cursor is in back into paragraphs. */
      unsetListenBox: () => ReturnType
    }
  }
}

const listenMarkdown = {
  serialize(state: MarkdownSerializerState, node: PMNode) {
    for (const line of [formatBoxOpening(LISTEN_BOX, node.attrs.title), ...formatListenText(node.textContent)]) {
      state.write(line)
      state.ensureNewLine()
    }
    state.write(":::")
    state.closeBlock(node)
  },
  parse: {
    setup(md: MarkdownIt) {
      addBoxRule(md, {
        name: LISTEN_BOX,
        accepts: (box, body) => box.name === LISTEN_BOX && parseListenText(body) !== null,
        render(state, box, body) {
          const { escapeHtml } = state.md.utils
          const title = box.title ? ` data-title="${escapeHtml(box.title)}"` : ""
          state.push("html_block", "", 0).content = `<div data-listen${title}>${escapeHtml(parseListenText(body) ?? "")}</div>\n`
        },
      })
    },
  },
}

/**
 * An audio box: plain lines of text the learner's browser reads aloud. `code`
 * makes the editor treat it as plain text (no marks, Enter adds a line).
 * Top level only, like callout boxes (see LessonDocument).
 */
export const ListenNode = Node.create({
  name: "listenBox",
  group: "wide",
  content: "text*",
  marks: "",
  code: true,
  defining: true,

  addAttributes() {
    return {
      title: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-title") ?? "",
        renderHTML: ({ title }) => (title ? { "data-title": title } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: "div[data-listen]", preserveWhitespace: "full" }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", { "data-listen": "", ...HTMLAttributes }, 0]
  },

  addStorage() {
    return { markdown: listenMarkdown }
  },

  addNodeView() {
    return ReactNodeViewRenderer(ListenNodeComponent)
  },

  addCommands() {
    return {
      setListenBox:
        () =>
        ({ tr, dispatch }) => {
          const { $from, $to } = tr.selection
          const range = $from.blockRange($to, (node) => node.type === tr.doc.type)
          if (!range || $from.parent.type === this.type) return false
          const lines: string[] = []
          let plain = true
          for (let i = range.startIndex; i < range.endIndex; i++) {
            const block = range.parent.child(i)
            if (block.type.name === "paragraph") lines.push(block.textBetween(0, block.content.size, "\n", "\n"))
            else plain = false
          }
          if (!dispatch) return true
          const text = plain ? lines.join("\n") : ""
          const at = plain ? range.start : range.end
          tr.replaceWith(at, range.end, this.type.create(null, text ? tr.doc.type.schema.text(text) : null))
          tr.setSelection(TextSelection.create(tr.doc, at + 1 + text.length))
          return true
        },
      unsetListenBox:
        () =>
        ({ tr, dispatch }) => {
          const { $from } = tr.selection
          if ($from.parent.type !== this.type) return false
          if (!dispatch) return true
          const { schema } = tr.doc.type
          const lines = $from.parent.textContent.split("\n").filter((line, i) => line.trim() || i === 0)
          tr.replaceWith(
            $from.before(),
            $from.after(),
            lines.map((line) => schema.nodes.paragraph.create(null, line ? schema.text(line) : null)),
          )
          tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1))
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      // Blank lines mean nothing in an audio box, so Enter on one at the end leaves the box, as in a code block.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        const box = $from.parent
        if (!empty || box.type !== this.type || $from.parentOffset < box.content.size || !box.textContent.endsWith("\n")) return false
        return editor
          .chain()
          .command(({ tr }) => {
            tr.delete($from.pos - 1, $from.pos)
            return true
          })
          .exitCode()
          .run()
      },
      Backspace: ({ editor }) => {
        const { parent } = editor.state.selection.$from
        return parent.type === this.type && !parent.childCount ? editor.commands.unsetListenBox() : false
      },
    }
  },
})
