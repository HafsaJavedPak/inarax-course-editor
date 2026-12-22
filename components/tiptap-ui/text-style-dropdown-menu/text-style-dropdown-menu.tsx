"use client"

// --- Hooks ---
import { useTiptapEditor } from "@/hooks/use-tiptap-editor"

// --- Icons ---
import { ChevronDownIcon } from "@/components/tiptap-icons/chevron-down-icon"
import { HighlighterIcon } from "@/components/tiptap-icons/highlighter-icon"

// --- Lib ---
import { HIGHLIGHT_COLORS, TEXT_COLORS } from "@/lib/text-styles"
import { isMarkInSchema } from "@/lib/tiptap-utils"

// --- UI Primitives ---
import { Button } from "@/components/tiptap-ui-primitive/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/tiptap-ui-primitive/dropdown-menu"

// --- Tiptap UI ---
import { SwatchMenuGroup } from "@/components/tiptap-ui/swatch-menu-group"

const options = (palette: Record<string, { label: string; hex: string }>) =>
  Object.entries(palette).map(([value, { label, hex }]) => ({ value, label, hex }))

/** Colours or highlights the selected words, in the tones learners can see. */
export function TextStyleDropdownMenu({ modal = true }: { modal?: boolean }) {
  const { editor } = useTiptapEditor()
  const active = (mark: string) => (editor?.isActive(mark) ? (editor.getAttributes(mark).color as string) : null)
  const color = active("textColor")
  const highlight = active("highlight")
  const canSet = !!editor?.isEditable && isMarkInSchema("textColor", editor) && editor.can().setTextColor("blue")

  return (
    <DropdownMenu modal={modal}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          data-active-state={color || highlight ? "on" : "off"}
          tabIndex={-1}
          disabled={!canSet}
          data-disabled={!canSet}
          aria-label="Colour and highlight"
          tooltip="Colour and highlight"
        >
          <HighlighterIcon className="tiptap-button-icon" />
          <ChevronDownIcon className="tiptap-button-dropdown-small" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start">
        <SwatchMenuGroup
          label="Text colour"
          colors={options(TEXT_COLORS)}
          active={color}
          onSelect={(value) => {
            const chain = editor?.chain().focus()
            if (value) chain?.setTextColor(value).run()
            else chain?.unsetTextColor().run()
          }}
        />
        <SwatchMenuGroup
          label="Highlight"
          colors={options(HIGHLIGHT_COLORS)}
          active={highlight}
          onSelect={(value) => {
            const chain = editor?.chain().focus()
            if (value) chain?.setHighlight({ color: value }).run()
            else chain?.unsetHighlight().run()
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
