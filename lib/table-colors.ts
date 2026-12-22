// Coloured table columns, as inara-next's player reads them: a table inside
// ":::table-colors indigo - emerald rows" … ":::". Colours go to the columns in
// order, "-" leaves one as it is, and "rows" stripes alternate rows.

import { COLOR_HEX, isBlockColor, type BlockColor } from "@/vendor/inara-player/lib/ile/palette"
import type { LessonBox } from "@/lib/lesson-boxes"

export { COLOR_HEX, isBlockColor, type BlockColor } from "@/vendor/inara-player/lib/ile/palette"

/** The player colours no column after the sixth. */
export const MAX_COLORED_COLUMNS = 6

export const TABLE_COLORS = Object.keys(COLOR_HEX) as BlockColor[]

export type TableColors = { columns: (BlockColor | null)[]; striped: boolean }

export function parseTableColors(words: string): TableColors {
  const list = words.split(/[\s,]+/).filter(Boolean)
  return {
    columns: list.filter((word) => word !== "rows").slice(0, MAX_COLORED_COLUMNS).map((word) => (isBlockColor(word) ? word : null)),
    striped: list.includes("rows"),
  }
}

/** The words after ":::table-colors", or "" for a plain table. */
export function formatTableColors({ columns, striped }: TableColors): string {
  const words: string[] = columns.map((color) => color ?? "-")
  while (words.at(-1) === "-") words.pop()
  if (striped) words.push("rows")
  return words.join(" ")
}

/** A coloured table the visual editor can edit: colours, and one table with nothing around it. */
export function isColoredTable(box: LessonBox, body: string[]): boolean {
  if (box.name !== "table-colors" || !formatTableColors(parseTableColors(box.title))) return false
  const rows = body.join("\n").trim().split("\n")
  return rows.length >= 2 && rows.every((row) => /^\|.*\|\s*$/.test(row)) && /^\|[\s:|-]+\|\s*$/.test(rows[1])
}
