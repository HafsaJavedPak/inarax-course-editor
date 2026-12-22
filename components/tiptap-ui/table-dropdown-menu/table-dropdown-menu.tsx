"use client"

import type { ChainedCommands } from "@tiptap/react"

// --- Hooks ---
import { useTiptapEditor } from "@/hooks/use-tiptap-editor"

// --- Icons ---
import { ChevronDownIcon } from "@/components/tiptap-icons/chevron-down-icon"
import { TableIcon } from "@/components/tiptap-icons/table-icon"

// --- Lib ---
import { COLOR_HEX, TABLE_COLORS, type BlockColor } from "@/lib/table-colors"

// --- UI Primitives ---
import { Button } from "@/components/tiptap-ui-primitive/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/tiptap-ui-primitive/dropdown-menu"

// --- Tiptap UI ---
import { SwatchMenuGroup } from "@/components/tiptap-ui/swatch-menu-group"

type Action = { label: string; run: (chain: ChainedCommands) => ChainedCommands }

const INSERT: Action[][] = [
  [{ label: "Insert table", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) }],
]

const EDIT: Action[][] = [
  [
    { label: "Add row above", run: (c) => c.addRowBefore() },
    { label: "Add row below", run: (c) => c.addRowAfter() },
    { label: "Add column before", run: (c) => c.addColumnBefore() },
    { label: "Add column after", run: (c) => c.addColumnAfter() },
  ],
  [
    { label: "Delete row", run: (c) => c.deleteRow() },
    { label: "Delete column", run: (c) => c.deleteColumn() },
    { label: "Delete table", run: (c) => c.deleteTable() },
  ],
]

const COLORS = TABLE_COLORS.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1), hex: COLOR_HEX[value].head }))

/** Inserts a table, or changes the rows, columns and colours of the one the cursor is in. */
export function TableDropdownMenu({ modal = true }: { modal?: boolean }) {
  const { editor } = useTiptapEditor()
  const isActive = editor?.isActive("table") ?? false
  const disabled = !editor?.isEditable
  const cell = editor?.isActive("tableHeader") ? "tableHeader" : "tableCell"
  const columnColor = (isActive && (editor?.getAttributes(cell).color as BlockColor | null)) || null
  const striped = editor?.isActive("table", { striped: true }) ?? false

  return (
    <DropdownMenu modal={modal}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          data-active-state={isActive ? "on" : "off"}
          tabIndex={-1}
          disabled={disabled}
          data-disabled={disabled}
          aria-label="Table"
          tooltip="Table"
        >
          <TableIcon className="tiptap-button-icon" />
          <ChevronDownIcon className="tiptap-button-dropdown-small" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start">
        {(isActive ? EDIT : INSERT).map((group, i) => (
          <DropdownMenuGroup key={i}>
            {i > 0 && <DropdownMenuSeparator />}
            {group.map(({ label, run }) => (
              <DropdownMenuItem key={label} asChild onSelect={() => editor && run(editor.chain().focus()).run()}>
                <Button type="button" variant="ghost" showTooltip={false}>
                  <span className="tiptap-button-text">{label}</span>
                </Button>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ))}
        {isActive && editor && (
          <>
            <DropdownMenuSeparator />
            <SwatchMenuGroup
              label="Column colour"
              colors={COLORS}
              active={columnColor}
              disabled={!editor.can().setColumnColor(null)}
              onSelect={(value) => editor.chain().focus().setColumnColor(value as BlockColor | null).run()}
            />
            <DropdownMenuItem asChild disabled={!editor.can().toggleStripedRows()} onSelect={() => editor.chain().focus().toggleStripedRows().run()}>
              <Button type="button" variant="ghost" data-active-state={striped ? "on" : "off"} disabled={!editor.can().toggleStripedRows()} showTooltip={false}>
                <span className="tiptap-button-text">Striped rows</span>
              </Button>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
