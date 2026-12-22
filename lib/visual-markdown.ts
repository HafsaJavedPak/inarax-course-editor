// Which markdown the visual editor can save without changing what learners see.
// Blocks using anything listed here open in markdown mode, so saving never
// silently rewrites them.

import { isCalloutClosing, parseCalloutOpening } from "@/lib/callouts"
import { canEditTextStyles } from "@/lib/text-styles"

/** Blanks fenced code, so its contents are never mistaken for tables or boxes. */
function withoutFences(markdown: string): string[] {
  let fence: string | null = null
  return markdown.split("\n").map((line) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = null
      return ""
    }
    if (mark) {
      fence = mark
      return ""
    }
    return line
  })
}

/** Every ::: line opens or closes a box the editor knows, one level deep. */
function hasOnlyKnownCallouts(lines: string[]): boolean {
  let open = false
  for (const line of lines) {
    if (!/^[\s>*+-]*:::/.test(line)) continue
    if (open ? !isCalloutClosing(line) : !parseCalloutOpening(line)) return false
    open = !open
  }
  return !open
}

const isTableRow = (line: string) => /^[\s>*+-]*\|.*\|\s*$/.test(line)

/** What in this markdown the visual editor can't edit, in the author's words. Empty when it can edit all of it. */
export function findUnsupportedMarkdown(markdown: string): string[] {
  const lines = withoutFences(markdown)
  const text = lines.join("\n")
  const rows = lines.filter(isTableRow)
  const found: string[] = []
  if (rows.some((row) => !row.startsWith("|"))) found.push("tables inside lists or quotes")
  if (rows.some((row) => /<br|!\[/i.test(row))) found.push("line breaks or images in table cells")
  if (!hasOnlyKnownCallouts(lines)) found.push("special ::: boxes")
  if (!canEditTextStyles(text)) found.push("coloured words it can't read")
  if (/:image[[{]/.test(text)) found.push("image tags")
  // As the player reads lessons: a single $ is money, not maths.
  if (/\$\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/.test(text)) found.push("math")
  return found
}
