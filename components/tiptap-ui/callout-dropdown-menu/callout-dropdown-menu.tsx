"use client"

import { Volume2 } from "lucide-react"

// --- Hooks ---
import { useTiptapEditor } from "@/hooks/use-tiptap-editor"

// --- Icons ---
import { CalloutIcon } from "@/components/tiptap-icons/callout-icon"
import { ChevronDownIcon } from "@/components/tiptap-icons/chevron-down-icon"
import { TrashIcon } from "@/components/tiptap-icons/trash-icon"
import { CALLOUT_ICONS } from "@/components/tiptap-node/callout-node/callout-icons"

// --- Lib ---
import { CALLOUT_KINDS, CALLOUTS } from "@/lib/callouts"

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

/** Puts the current text in a callout or audio box, or changes or removes the box the cursor is in. */
export function CalloutDropdownMenu({ modal = true }: { modal?: boolean }) {
  const { editor } = useTiptapEditor()
  const isAudio = editor?.isActive("listenBox") ?? false
  const isActive = isAudio || (editor?.isActive("callout") ?? false)
  const canSetCallout = !!editor?.isEditable && editor.can().setCallout("info")
  const canSetAudio = !!editor?.isEditable && editor.can().setListenBox()
  const disabled = !canSetCallout && !canSetAudio && !(isAudio && editor?.isEditable)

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
          aria-label="Callout box"
          tooltip="Callout box"
        >
          <CalloutIcon className="tiptap-button-icon" />
          <ChevronDownIcon className="tiptap-button-dropdown-small" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start">
        <DropdownMenuGroup>
          {CALLOUT_KINDS.map((kind) => {
            const Icon = CALLOUT_ICONS[kind]
            return (
              <DropdownMenuItem key={kind} asChild disabled={!canSetCallout} onSelect={() => editor?.chain().focus().setCallout(kind).run()}>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!canSetCallout}
                  data-active-state={editor?.isActive("callout", { kind }) ? "on" : "off"}
                  showTooltip={false}
                >
                  <Icon className="tiptap-button-icon" />
                  <span className="tiptap-button-text">{CALLOUTS[kind].label}</span>
                </Button>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild disabled={!canSetAudio} onSelect={() => editor?.chain().focus().setListenBox().run()}>
          <Button type="button" variant="ghost" disabled={!canSetAudio} data-active-state={isAudio ? "on" : "off"} showTooltip={false}>
            <Volume2 className="tiptap-button-icon" />
            <span className="tiptap-button-text">Audio box (read aloud)</span>
          </Button>
        </DropdownMenuItem>
        {isActive && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild onSelect={() => (isAudio ? editor?.chain().focus().unsetListenBox().run() : editor?.chain().focus().unsetCallout().run())}>
              <Button type="button" variant="ghost" showTooltip={false}>
                <TrashIcon className="tiptap-button-icon" />
                <span className="tiptap-button-text">Remove box, keep text</span>
              </Button>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
