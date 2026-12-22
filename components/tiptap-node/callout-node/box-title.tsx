"use client"

import { useState, type KeyboardEvent } from "react"
import type { NodeViewProps } from "@tiptap/react"

import { cleanBoxTitle } from "@/lib/lesson-boxes"

/** The title field of a ::: box. `bodyOffset` is where the box's text starts, counted from the box. */
export function BoxTitle({
  node,
  editor,
  getPos,
  updateAttributes,
  bodyOffset,
  placeholder,
  label,
}: Pick<NodeViewProps, "node" | "editor" | "getPos" | "updateAttributes"> & { bodyOffset: number; placeholder: string; label: string }) {
  const saved = node.attrs.title as string
  // Kept here while typing, so the caret stays put; follows changes made elsewhere (undo, live editing).
  const [title, setTitle] = useState({ text: saved, saved })
  if (title.saved !== saved) setTitle({ text: saved, saved })

  const bodyStart = () => {
    const pos = getPos()
    return pos === undefined ? null : pos + bodyOffset
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" && event.key !== "ArrowDown") return
    event.preventDefault()
    const pos = bodyStart()
    if (pos === null) return
    editor.commands.setTextSelection(pos)
    editor.view.focus() // at once: Tiptap's focus command waits a frame, and the next key would land in the title
  }

  return (
    <input
      className="callout-node-title"
      value={title.text}
      placeholder={placeholder}
      aria-label={label}
      onChange={(event) => {
        const text = cleanBoxTitle(event.target.value)
        setTitle({ text, saved: text })
        updateAttributes({ title: text })
      }}
      onFocus={() => {
        // So the toolbar's box menu acts on this box.
        const pos = bodyStart()
        if (pos !== null) editor.commands.setTextSelection(pos)
      }}
      onKeyDown={onKeyDown}
    />
  )
}
