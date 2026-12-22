import { Node, type Editor } from "@tiptap/core"
import type { Node as PMNode } from "@tiptap/pm/model"
import { Markdown as TiptapMarkdown } from "tiptap-markdown"

import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { ImageUploadNode } from "@/components/tiptap-node/image-upload-node/image-upload-node-extension"

/**
 * Lessons are stored as markdown (course/*.json -> data.markdown).
 *
 * The lesson player shows HTML as text, so every mark and node here has to have
 * markdown of its own: tiptap-markdown writes any that don't as inline HTML.
 *
 * Tables, ::: callout boxes and coloured words have their own markdown
 * (tiptap-node/table-node, tiptap-node/callout-node, text-style-extension.ts).
 */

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
