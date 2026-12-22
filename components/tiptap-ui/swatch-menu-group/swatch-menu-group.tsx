"use client"

// --- Icons ---
import { BanIcon } from "@/components/tiptap-icons/ban-icon"

// --- UI Primitives ---
import { Button } from "@/components/tiptap-ui-primitive/button"
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/components/tiptap-ui-primitive/dropdown-menu"

import "@/components/tiptap-ui/swatch-menu-group/swatch-menu-group.scss"

/** A labelled row of colours in a toolbar menu, ending with "none". */
export function SwatchMenuGroup({
  label,
  colors,
  active,
  disabled = false,
  onSelect,
}: {
  label: string
  colors: { value: string; label: string; hex: string }[]
  active: string | null
  disabled?: boolean
  onSelect: (value: string | null) => void
}) {
  return (
    <>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      <DropdownMenuGroup className="swatch-menu-group" data-orientation="horizontal" aria-label={label}>
        {colors.map((color) => (
          <DropdownMenuItem key={color.value} asChild disabled={disabled} onSelect={() => onSelect(color.value)}>
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              data-active-state={active === color.value ? "on" : "off"}
              aria-label={`${label}: ${color.label}`}
              title={color.label}
              showTooltip={false}
            >
              <span className="swatch" style={{ backgroundColor: color.hex }} />
            </Button>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem asChild disabled={disabled || !active} onSelect={() => onSelect(null)}>
          <Button type="button" variant="ghost" disabled={disabled || !active} aria-label={`${label}: none`} title="None" showTooltip={false}>
            <BanIcon className="tiptap-button-icon" />
          </Button>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}
