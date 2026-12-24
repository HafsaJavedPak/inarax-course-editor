import { Extension } from "@tiptap/react"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import type { Node } from "@tiptap/pm/model"

import { isArabicText } from "@/lib/arabic"

const key = new PluginKey<boolean>("autoDirection")

function isArabicDoc(doc: Node): boolean {
  const texts: string[] = []
  doc.descendants((node) => {
    if (node.type.spec.code) return false
    if (node.isText) texts.push(node.text ?? "")
    return true
  })
  return isArabicText(texts.join(" "))
}

/**
 * Turns the whole editor right to left while its text is Arabic, as learners see it. One direction for
 * all of it, not Tiptap's `textDirection: "auto"`: that one sets each block apart, which leaves bullets,
 * table columns and boxes on the left. Only how the text is shown: nothing is saved in the lesson.
 */
export const AutoDirection = Extension.create({
  name: "autoDirection",

  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key,
        state: {
          init: (_, state) => isArabicDoc(state.doc),
          apply: (tr, arabic) => (tr.docChanged ? isArabicDoc(tr.doc) : arabic),
        },
        props: {
          attributes: (state): Record<string, string> => (key.getState(state) ? { dir: "rtl", lang: "ar" } : {}),
        },
      }),
    ]
  },
})
