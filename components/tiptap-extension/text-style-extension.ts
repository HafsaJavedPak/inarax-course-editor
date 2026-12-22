import { Mark, mergeAttributes } from "@tiptap/core"
import { Highlight } from "@tiptap/extension-highlight"
import type MarkdownIt from "markdown-it"

import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { knownTone, parseTextStyle, toneHex, type TextStyleKind } from "@/lib/text-styles"

/**
 * Coloured words (":color[…]{blue}") and highlights (":highlight[…]{yellow}"),
 * in the few tones learners can see (lib/text-styles.ts). Both hold the tone's
 * name in their `color` attribute.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textColor: {
      setTextColor: (color: string) => ReturnType
      unsetTextColor: () => ReturnType
    }
  }
}

const TAGS: Record<TextStyleKind, string> = { color: "span", highlight: "mark" }

/** Reads coloured words into <span data-tone="blue"> and <mark data-tone="yellow">. */
function textStylePlugin(md: MarkdownIt) {
  md.inline.ruler.before("emphasis", "text_style", (state, silent) => {
    const style = parseTextStyle(state.src, state.pos)
    if (!style || style.end > state.posMax) return false
    if (!silent) {
      const { posMax } = state
      state.push("text_style_open", TAGS[style.kind], 1).attrSet("data-tone", style.tone)
      state.pos = style.labelStart
      state.posMax = style.labelEnd
      state.md.inline.tokenize(state)
      state.push("text_style_close", TAGS[style.kind], -1)
      state.posMax = posMax
    }
    state.pos = style.end
    return true
  })
}

// tiptap-markdown runs `setup` before every parse, on the same parser.
const ready = new WeakSet<MarkdownIt>()
const parse = {
  setup(md: MarkdownIt) {
    if (ready.has(md)) return
    ready.add(md)
    md.use(textStylePlugin)
  },
}

const markdown = (kind: TextStyleKind) => ({
  serialize: {
    open(state: MarkdownSerializerState) {
      // "Key:" right before ":color[…]" would read as "::color", which isn't a coloured word.
      if (/(^|[^\\]):$/.test(state.out)) state.out = `${state.out.slice(0, -1)}\\:`
      return `:${kind}[`
    },
    close: (_state: MarkdownSerializerState, mark: { attrs: { color: string } }) => `]{${mark.attrs.color}}`,
  },
  parse,
})

// Outside every other mark: "**:color[a]{blue}**b" isn't bold, but ":color[**a**]{blue}b" is.
const OUTERMOST = 1100

export const TextColor = Mark.create({
  name: "textColor",
  priority: OUTERMOST,

  addAttributes() {
    return {
      color: {
        default: knownTone("color", null),
        parseHTML: (element) => knownTone("color", element.getAttribute("data-tone")),
        renderHTML: ({ color }) => ({ "data-tone": color, style: `color: ${toneHex("color", color)}` }),
      },
    }
  },

  parseHTML() {
    return [{ tag: "span[data-tone]" }]
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "text-color" }), 0]
  },

  addStorage() {
    return { markdown: markdown("color") }
  },

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})

/** Highlights saved as HTML by earlier versions ("var(--tt-color-highlight-red)"), which learners saw as code. */
const EARLIER_TONES: Record<string, string> = { red: "pink", purple: "pink" }

export const LessonHighlight = Highlight.extend({
  priority: OUTERMOST,

  addAttributes() {
    return {
      color: {
        default: knownTone("highlight", null),
        parseHTML: (element) => {
          const earlier = /--tt-color-highlight-([a-z]+)/.exec(element.getAttribute("data-color") ?? "")?.[1]
          return knownTone("highlight", element.getAttribute("data-tone") ?? (earlier && (EARLIER_TONES[earlier] ?? earlier)))
        },
        renderHTML: ({ color }) => ({ "data-tone": color, style: `background-color: ${toneHex("highlight", color)}` }),
      },
    }
  },

  addStorage() {
    return { markdown: markdown("highlight") }
  },
})
