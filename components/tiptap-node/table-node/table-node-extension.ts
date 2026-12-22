import { Fragment, type Node as PMNode } from "@tiptap/pm/model"
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state"
import { isInTable, selectedRect, TableMap } from "@tiptap/pm/tables"
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table"
import type MarkdownIt from "markdown-it"

import { addBoxRule } from "@/components/tiptap-extension/box-markdown"
import type { MarkdownSerializerState } from "@/components/tiptap-extension/markdown-state"
import { COLOR_HEX, formatTableColors, isBlockColor, isColoredTable, MAX_COLORED_COLUMNS, parseTableColors, type BlockColor } from "@/lib/table-colors"

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    lessonTable: {
      /** Colours the columns the cursor or selection is in. Not in a callout box, where learners wouldn't see it. */
      setColumnColor: (color: BlockColor | null) => ReturnType
      /** Shades every other row, or stops. */
      toggleStripedRows: () => ReturnType
    }
  }
}

/**
 * Tables as markdown can store them: one header row, one line of text per
 * cell, no merged cells. The schema and `keepMarkdownShape` hold every table to
 * that, however it got there (toolbar, or pasted from a page or spreadsheet).
 *
 * A column's colour is held by each of its cells, so it moves with the column;
 * in markdown it goes on a box around the table (lib/table-colors.ts).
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
    const columns: (BlockColor | null)[] = []
    table.firstChild?.forEach((cell) => columns.push(cell.attrs.color))
    const colors = formatTableColors({ columns, striped: table.attrs.striped })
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
    if (colors) {
      lines.unshift(`:::table-colors ${colors}`)
      lines.push(":::")
    }
    lines.forEach((line, i) => {
      if (i > 0) state.ensureNewLine()
      state.write(line)
    })
    state.closeBlock(table)
  },
  parse: {
    /** Reads ":::table-colors …" by putting the colours on the table and cells inside it. */
    setup(md: MarkdownIt) {
      addBoxRule(md, {
        name: "table-colors",
        accepts: isColoredTable,
        render(state, box, _body, parseBody) {
          const { columns, striped } = parseTableColors(box.title)
          const first = state.tokens.length
          parseBody()
          let column = 0
          for (const token of state.tokens.slice(first)) {
            if (token.type === "table_open" && striped) token.attrSet("data-striped", "")
            if (token.type === "tr_open") column = 0
            if (token.type === "th_open" || token.type === "td_open") {
              const color = columns[column++]
              if (color) token.attrSet("data-color", color)
            }
          }
        },
      })
    },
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

/** Each column's colour. A new header row takes the colours of the row it replaced or was put above. */
function columnColors(table: PMNode): (BlockColor | null)[] {
  const colors: (BlockColor | null)[] = []
  table.firstChild?.forEach((top, _offset, column) => {
    let color = top.attrs.color
    if (top.type.name !== "tableHeader") for (let r = 1; !color && r < table.childCount; r++) color = table.child(r).maybeChild(column)?.attrs.color
    colors.push(column < MAX_COLORED_COLUMNS ? (color ?? null) : null)
  })
  return colors
}

/**
 * Makes the first row the header and the other rows plain, splits merged cells,
 * gives each column one colour, and drops the colours of a table in a callout
 * box: a box can't hold another, so learners wouldn't see them.
 */
export function keepMarkdownShape(state: EditorState): Transaction | null {
  const { tr } = state
  const { tableHeader, tableCell } = state.schema.nodes
  state.doc.descendants((found, foundPos, parent) => {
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

    const inBox = parent?.type.name === "callout"
    if (inBox && table.attrs.striped) tr.setNodeAttribute(start, "striped", false)
    const colors = columnColors(table)
    table.forEach((row, rowOffset, rowIndex) => {
      row.forEach((cell, cellOffset, column) => {
        const pos = start + 1 + rowOffset + 1 + cellOffset
        const type = rowIndex === 0 ? tableHeader : tableCell
        const color = inBox ? null : (colors[column] ?? null)
        if (cell.type !== type || cell.attrs.color !== color) tr.setNodeMarkup(pos, type, { ...cell.attrs, color })
      })
    })
    return false
  })
  return tr.docChanged ? tr : null
}

const LessonTable = Table.extend({
  // Not "block": the visual editor keeps tables out of lists and quotes (see LessonDocument).
  group: "wide",

  addAttributes() {
    return {
      ...this.parent?.(),
      striped: {
        default: false,
        parseHTML: (element) => element.hasAttribute("data-striped"),
        renderHTML: ({ striped }) => (striped ? { "data-striped": "" } : {}),
      },
    }
  },

  addStorage() {
    return { markdown: tableMarkdown }
  },

  addCommands() {
    /** The table the cursor is in, if it can have colours. */
    const colorable = (state: EditorState) => {
      if (!isInTable(state)) return null
      const rect = selectedRect(state)
      return state.doc.resolve(rect.tableStart - 1).parent.type.name === "callout" ? null : rect
    }
    return {
      ...this.parent?.(),
      setColumnColor:
        (color) =>
        ({ state, tr, dispatch }) => {
          const rect = colorable(state)
          if (!rect || rect.right > MAX_COLORED_COLUMNS) return false
          if (!dispatch) return true
          for (const pos of rect.map.cellsInRect({ ...rect, top: 0, bottom: rect.map.height })) {
            tr.setNodeAttribute(rect.tableStart + pos, "color", color)
          }
          return true
        },
      toggleStripedRows:
        () =>
        ({ state, tr, dispatch }) => {
          const rect = colorable(state)
          if (!rect) return false
          if (dispatch) tr.setNodeAttribute(rect.tableStart - 1, "striped", !rect.table.attrs.striped)
          return true
        },
    }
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

const colorAttribute = {
  color: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const color = element.getAttribute("data-color") ?? ""
      return isBlockColor(color) ? color : null
    },
    renderHTML: ({ color }: { color?: BlockColor | null }) =>
      color ? { "data-color": color, style: `--column-head: ${COLOR_HEX[color].head}; --column-tint: ${COLOR_HEX[color].tint}` } : {},
  },
}

export const LessonTableNodes = [
  LessonTable,
  TableRow,
  TableHeader.extend({
    content: "paragraph",
    addAttributes() {
      return { ...this.parent?.(), ...colorAttribute }
    },
  }),
  TableCell.extend({
    content: "paragraph",
    addAttributes() {
      return { ...this.parent?.(), ...colorAttribute }
    },
  }),
]
