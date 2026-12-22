import { findParentNode, mergeAttributes, Node } from "@tiptap/core"
import { findWrapping } from "@tiptap/pm/transform"
import { ReactNodeViewRenderer } from "@tiptap/react"

import { calloutMarkdown } from "@/components/tiptap-node/callout-node/callout-markdown"
import { CalloutNode as CalloutNodeComponent } from "@/components/tiptap-node/callout-node/callout-node"
import { isCalloutKind, type CalloutKind } from "@/lib/callouts"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      /** Puts the selected blocks in a box, or changes the kind of the box the cursor is in. */
      setCallout: (kind: CalloutKind) => ReturnType
      /** Removes the box around the cursor and keeps its contents. */
      unsetCallout: () => ReturnType
    }
  }
}

/**
 * A lesson callout box (":::tip Title" … ":::"). Its own group rather than
 * "block": the player only reads boxes at the top level, so lists, quotes,
 * table cells and other boxes must not accept one (see LessonDocument).
 */
export const CalloutNode = Node.create({
  name: "callout",
  group: "wide",
  content: "(block | table)+",
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: "info",
        parseHTML: (element) => {
          const kind = element.getAttribute("data-callout")
          return isCalloutKind(kind) ? kind : "info"
        },
        renderHTML: ({ kind }) => ({ "data-callout": kind }),
      },
      title: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-title") ?? "",
        renderHTML: ({ title }) => (title ? { "data-title": title } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0]
  },

  addStorage() {
    return { markdown: calloutMarkdown }
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeComponent)
  },

  addCommands() {
    const current = findParentNode((node) => node.type.name === this.name)
    return {
      setCallout:
        (kind) =>
        ({ tr, dispatch }) => {
          const box = current(tr.selection)
          if (box) {
            if (dispatch) tr.setNodeAttribute(box.pos, "kind", kind)
            return true
          }
          const range = tr.selection.$from.blockRange(tr.selection.$to, (node) => node.type === tr.doc.type)
          const wrapping = range && findWrapping(range, this.type, { kind })
          if (!wrapping) return false
          if (dispatch) tr.wrap(range, wrapping)
          return true
        },
      unsetCallout:
        () =>
        ({ tr, dispatch }) => {
          const box = current(tr.selection)
          if (!box) return false
          if (dispatch) tr.replaceWith(box.pos, box.pos + box.node.nodeSize, box.node.content)
          return true
        },
    }
  },
})
