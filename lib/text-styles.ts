// Coloured and highlighted words in a lesson's markdown, as inara-next's player
// reads them: ":color[words]{blue}" and ":highlight[words]{yellow}".

import { HIGHLIGHT_COLORS, TEXT_COLORS, type TextStyleKind } from "@/vendor/inara-player/lib/lesson-content/text-styles"

export { HIGHLIGHT_COLORS, TEXT_COLORS, toneHex, type TextStyleKind } from "@/vendor/inara-player/lib/lesson-content/text-styles"

const PALETTES: Record<TextStyleKind, Record<string, { label: string; hex: string }>> = { color: TEXT_COLORS, highlight: HIGHLIGHT_COLORS }

/** The tone if the palette has it, else the player's fallback: the first one. */
export const knownTone = (kind: TextStyleKind, tone: string | null | undefined) =>
  tone && Object.hasOwn(PALETTES[kind], tone) ? tone : Object.keys(PALETTES[kind])[0]

export type TextStyle = { kind: TextStyleKind; tone: string; labelStart: number; labelEnd: number; end: number }

/** Reads the coloured words starting at `start` (the colon). Null when the visual editor can't edit them as written. */
export function parseTextStyle(src: string, start: number): TextStyle | null {
  const name = /^:(color|highlight)\[/.exec(src.slice(start, start + 11))
  if (!name) return null
  // An escaped colon is plain text, and "::color" isn't a coloured word, but "\::color" is a colon and then one.
  const before = src[start - 1]
  if (before === "\\" || (before === ":" && src[start - 2] !== "\\")) return null

  const kind = name[1] as TextStyleKind
  const labelStart = start + name[0].length
  let depth = 1
  let labelEnd = labelStart
  for (; labelEnd < src.length; labelEnd++) {
    const char = src[labelEnd]
    if (char === "\\") labelEnd++
    else if (char === "`") return null // code can't be coloured in the visual editor
    else if (char === "[") depth++
    else if (char === "]" && --depth === 0) break
  }
  const label = src.slice(labelStart, labelEnd)
  if (depth > 0 || !label.trim() || /!\[|\n[ \t]*\n/.test(label)) return null

  const after = src.slice(labelEnd + 1)
  if (!after.startsWith("{")) return { kind, tone: knownTone(kind, null), labelStart, labelEnd, end: labelEnd + 1 }
  const tone = /^\{\.?([a-z]+)\}/.exec(after)
  if (!tone) return null
  return { kind, tone: knownTone(kind, tone[1]), labelStart, labelEnd, end: labelEnd + 1 + tone[0].length }
}

/** Every coloured word in this markdown is one the visual editor can edit. */
export function canEditTextStyles(markdown: string): boolean {
  return [...markdown.matchAll(/:(?:color|highlight)\[/g)].every((found) => parseTextStyle(markdown, found.index))
}
