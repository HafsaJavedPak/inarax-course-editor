"use client"

import type { ChainedCommands } from "@tiptap/react"

// --- Hooks ---
import { useTiptapEditor } from "@/hooks/use-tiptap-editor"

// --- Icons ---
import { ChevronDownIcon } from "@/components/tiptap-icons/chevron-down-icon"
import { TableIcon } from "@/components/tiptap-icons/table-icon"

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

/** Inserts a table, or changes the rows and columns of the one the cursor is in. */
export function TableDropdownMenu({ modal = true }: { modal?: boolean }) {
  const { editor } = useTiptapEditor()
  const isActive = editor?.isActive("table") ?? false
  const disabled = !editor?.isEditable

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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
