"use client"

import { useState, type KeyboardEvent } from "react"
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react"

import { CALLOUT_ICONS } from "@/components/tiptap-node/callout-node/callout-icons"
import { CALLOUTS, cleanCalloutTitle, type CalloutKind } from "@/lib/callouts"

import "@/components/tiptap-node/callout-node/callout-node.scss"

/** A callout box in the visual editor: the learner's colours and icon, with the title as a field. */
export function CalloutNode({ node, editor, getPos, updateAttributes }: NodeViewProps) {
  const kind = node.attrs.kind as CalloutKind
  const saved = node.attrs.title as string
  const Icon = CALLOUT_ICONS[kind]
  const { label } = CALLOUTS[kind]

  // Kept here while typing, so the caret stays put; follows changes made elsewhere (undo, live editing).
  const [title, setTitle] = useState({ text: saved, saved })
  if (title.saved !== saved) setTitle({ text: saved, saved })

  const bodyStart = () => {
    const pos = getPos()
    return pos === undefined ? null : pos + 2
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
    <NodeViewWrapper className="callout-node" data-kind={kind}>
      <span className="callout-node-icon" contentEditable={false}>
        <Icon aria-hidden />
      </span>
      <div className="callout-node-main">
        <div className="callout-node-heading" contentEditable={false}>
          {/* A project box always shows its label, with the title as a heading under it. */}
          {kind === "project" && <span className="callout-node-label">{label}</span>}
          <input
            className="callout-node-title"
            value={title.text}
            placeholder={kind === "project" ? "Title (optional)" : label}
            aria-label={`${label} box title`}
            onChange={(event) => {
              const text = cleanCalloutTitle(event.target.value)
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
        </div>
        <NodeViewContent className="callout-node-body" />
      </div>
    </NodeViewWrapper>
  )
}
