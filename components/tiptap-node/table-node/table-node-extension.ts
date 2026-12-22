import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state"
import { TableMap } from "@tiptap/pm/tables"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"

import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"

/**
 * Tables as markdown can store them: one header row, one line of text per
 * cell, no merged cells. The schema and `keepMarkdownShape` hold every table to
 * that, however it got there (toolbar, or pasted from a page or spreadsheet).
 */

const DELIMITERS: Record<string, string> = { left: ":---", center: ":---:", right: "---:" }

type SerializerClass = new (nodes: unknown, marks: unknown, options: unknown) => MarkdownSerializerState

/** One cell's text on one line, with the pipes that aren't column borders escaped. */
function cellMarkdown(state: MarkdownSerializerState, cell: PMNode): string {
  const text = cell.firstChild
  if (!text?.childCount) return ""
  // Written on its own: the serializer remembers positions in its output, which escaping would shift.
  const { nodes, marks, options } = state
  const own = new (state.constructor as SerializerClass)(nodes, marks, options)
  own.renderContent(cell.copy(Fragment.from(text.type.create(null, text.content))))
  // A line break (backslash + newline) would end the row, and the player shows <br> as text.
  return own.out.replace(/\\?\n/g, " ").replace(/\|/g, "\\|").trim()
}

const tableMarkdown = {
  serialize(state: MarkdownSerializerState, table: PMNode) {
    const lines: string[] = []
    table.forEach((row, _offset, index) => {
      const cells: string[] = []
      const borders: string[] = []
      row.forEach((cell) => {
        cells.push(cellMarkdown(state, cell))
        borders.push(DELIMITERS[cell.attrs.align] ?? "---")
      })
      lines.push(`| ${cells.join(" | ")} |`)
      if (index === 0) lines.push(`| ${borders.join(" | ")} |`)
    })
    lines.forEach((line, i) => {
      if (i > 0) state.ensureNewLine()
      state.write(line)
    })
    state.closeBlock(table)
  },
}

/** The same table with each merged cell split: its text stays in the first of the cells it covered. */
function withoutMergedCells(table: PMNode): PMNode {
  const { width, height, map } = TableMap.get(table)
  const { tableRow, tableCell } = table.type.schema.nodes
  const placed = new Set<number>()
  const rows = Array.from({ length: height }, (_, r) =>
    tableRow.create(
      null,
      Array.from({ length: width }, (_, c) => {
        const pos = map[r * width + c]
        if (placed.has(pos)) return tableCell.createAndFill()!
        placed.add(pos)
        const cell = table.nodeAt(pos)!
        return cell.type.create({ ...cell.attrs, colspan: 1, rowspan: 1, colwidth: null }, cell.content)
      }),
    ),
  )
  return table.copy(Fragment.from(rows))
}

/** Makes the first row the header and the other rows plain, splits merged cells, and drops text alignment inside cells. */
export function keepMarkdownShape(state: EditorState): Transaction | null {
  const { tr } = state
  const { tableHeader, tableCell } = state.schema.nodes
  state.doc.descendants((found, foundPos) => {
    if (found.type.name !== "table") return !found.isTextblock

    let table = found
    let merged = false
    table.descendants((cell) => {
      if (cell.attrs.colspan > 1 || cell.attrs.rowspan > 1) merged = true
      return cell.type.name === "tableRow"
    })
    const start = tr.mapping.map(foundPos)
    if (merged) {
      table = withoutMergedCells(found)
      tr.replaceWith(start, start + found.nodeSize, table)
    }

    table.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffset) => {
        const pos = start + 1 + rowOffset + 1 + cellOffset
        const type = rowIndex === 0 ? tableHeader : tableCell
        if (cell.type !== type) tr.setNodeMarkup(pos, type, cell.attrs)
        if (cell.firstChild?.attrs.textAlign) tr.setNodeAttribute(pos + 1, "textAlign", null)
      })
    })
    return false
  })
  return tr.docChanged ? tr : null
}

const LessonTable = Table.extend({
  // Not "block": the visual editor keeps tables out of lists and quotes (see LessonDocument).
  group: "wide",

  addStorage() {
    return { markdown: tableMarkdown }
  },

  addKeyboardShortcuts() {
    // Cells hold one line, so Enter moves on instead of breaking it.
    const nextCell = () => {
      if (!this.editor.isActive("table")) return false
      this.editor.commands.goToNextCell()
      return true
    }
    return { ...this.parent?.(), Enter: nextCell, "Shift-Enter": nextCell, "Mod-Enter": nextCell }
  },

  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        key: new PluginKey("lessonTableShape"),
        appendTransaction: (transactions, _old, state) => (transactions.some((tr) => tr.docChanged) ? keepMarkdownShape(state) : null),
      }),
    ]
  },
}).configure({ resizable: false, renderWrapper: true })

export const LessonTableNodes = [LessonTable, TableRow, TableHeader.extend({ content: "paragraph" }), TableCell.extend({ content: "paragraph" })]
