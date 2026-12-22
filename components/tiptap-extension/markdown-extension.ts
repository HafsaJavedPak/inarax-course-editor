import { getHTMLFromFragment, Node, type Editor } from "@tiptap/core"
import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import { Paragraph } from "@tiptap/extension-paragraph"
import { Heading } from "@tiptap/extension-heading"
import { Markdown as TiptapMarkdown } from "tiptap-markdown"

import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { ImageUploadNode } from "@/components/tiptap-node/image-upload-node/image-upload-node-extension"

/**
 * Lessons are stored as markdown (course/*.json -> data.markdown).
 *
 * Plain markdown can't express everything the editor supports, so anything
 * without a markdown equivalent is written as inline HTML, which markdown
 * renderers pass through and the editor parses back losslessly:
 *  - underline / sup / sub marks              -> tiptap-markdown's html mode
 *  - aligned paragraphs and headings          -> the overrides below
 *
 * Tables, ::: callout boxes and coloured words have their own markdown
 * (tiptap-node/table-node, tiptap-node/callout-node, text-style-extension.ts).
 */

type Serialize = (state: MarkdownSerializerState, node: PMNode) => void

function isAligned(node: PMNode) {
  const align = node.attrs.textAlign
  return !!align && align !== "left"
}

function htmlWhenAligned(serializeMarkdown: Serialize): Serialize {
  return (state, node) => {
    if (!isAligned(node)) return serializeMarkdown(state, node)
    state.write(getHTMLFromFragment(Fragment.from(node), node.type.schema))
    state.closeBlock(node)
  }
}

const isBalanced = (text: string) => {
  let depth = 0
  for (const char of text) {
    if (char === "[") depth++
    else if (char === "]" && --depth < 0) return false
  }
  return depth === 0
}

/**
 * Text, without ever writing "\[…\]" around plain words: the lesson player reads
 * that as a formula, so "Dear [name]" would become maths.
 */
export const MarkdownText = Node.create({
  name: "text",
  group: "inline",

  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownSerializerState, node: PMNode) {
          const text = node.text ?? ""
          const start = state.out.length
          state.text(text.replace(/</g, "&lt;").replace(/>/g, "&gt;"))
          const written = state.out.slice(start)
          const inBrackets = node.marks.some((mark) => ["link", "textColor", "highlight"].includes(mark.type.name))
          let safe = written
          // Escaping "[" is enough on its own. Inside a link or coloured words
          // brackets have to pair up, so there they stay as they are.
          if (!inBrackets) safe = written.replace(/\\\]/g, "]")
          else if (isBalanced(text) && !/\][[({:]/.test(text)) safe = written.replace(/\\([[\]])/g, "$1")
          state.out = state.out.slice(0, start) + safe
        },
      },
    }
  },
})

export const MarkdownParagraph = Paragraph.extend({
  addStorage() {
    return {
      markdown: {
        serialize: htmlWhenAligned((state, node) => {
          state.renderInline(node)
          state.closeBlock(node)
        }),
      },
    }
  },
})

export const MarkdownHeading = Heading.extend({
  addStorage() {
    return {
      markdown: {
        serialize: htmlWhenAligned((state, node) => {
          state.write(state.repeat("#", node.attrs.level) + " ")
          state.renderInline(node, false)
          state.closeBlock(node)
        }),
      },
    }
  },
})

/**
 * The document: ordinary blocks, plus the "wide" ones (tables and callout
 * boxes) that only go at the top level, where the lesson player reads them.
 */
export const LessonDocument = Node.create({
  name: "doc",
  topNode: true,
  content: "(block | wide)+",
})

/** Upload placeholders are transient UI and must never be saved. */
export const MarkdownImageUploadNode = ImageUploadNode.extend({
  addStorage() {
    return {
      markdown: {
        serialize() {},
      },
    }
  },
})

export const Markdown = TiptapMarkdown.configure({
  html: true,
  tightLists: true,
  linkify: false,
  breaks: false,
  transformPastedText: true,
  transformCopiedText: false,
})

export function getMarkdown(editor: Editor): string {
  const storage = editor.storage as unknown as {
    markdown: { getMarkdown(): string }
  }
  return storage.markdown.getMarkdown()
}
