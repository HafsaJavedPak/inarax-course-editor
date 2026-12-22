// Which markdown the visual editor can save without changing what learners see.
// Blocks using anything listed here open in markdown mode, so saving never
// silently rewrites them.

import { isCalloutKind } from "@/lib/callouts"
import { isBoxClosing, parseBoxOpening, type LessonBox } from "@/lib/lesson-boxes"
import { LISTEN_BOX, parseListenText } from "@/lib/listen-box"
import { isColoredTable } from "@/lib/table-colors"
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

const canEditBox = (box: LessonBox, body: string[]) =>
  isCalloutKind(box.name) || isColoredTable(box, body) || (box.name === LISTEN_BOX && parseListenText(body) !== null)

/** Every ::: line opens or closes a box the editor knows, one level deep. `lines` has its fenced code blanked, `source` doesn't. */
function hasOnlyKnownBoxes(lines: string[], source: string[]): boolean {
  let box: LessonBox | null = null
  let start = 0
  for (const [i, line] of lines.entries()) {
    if (!/^[\s>*+-]*:::/.test(line)) continue
    if (!box) {
      box = parseBoxOpening(line)
      start = i + 1
      if (!box) return false
    } else {
      if (!isBoxClosing(line) || !canEditBox(box, source.slice(start, i))) return false
      box = null
    }
  }
  return !box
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
  if (!hasOnlyKnownBoxes(lines, markdown.split("\n"))) found.push("special ::: boxes")
  if (!canEditTextStyles(text)) found.push("coloured words it can't read")
  if (/:image[[{]/.test(text)) found.push("image tags")
  // Dropping these would change the meaning ("x<sup>2</sup>" to "x2"), so the author decides.
  if (/<su[bp]\b/i.test(text)) found.push("superscript or subscript")
  // As the player reads lessons: a single $ is money, not maths.
  if (/\$\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/.test(text)) found.push("math")
  return found
}
