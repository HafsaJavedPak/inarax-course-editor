"use client"

import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react"

import { BoxTitle } from "@/components/tiptap-node/callout-node/box-title"
import { CALLOUT_ICONS } from "@/components/tiptap-node/callout-node/callout-icons"
import { CALLOUTS, type CalloutKind } from "@/lib/callouts"

import "@/components/tiptap-node/callout-node/callout-node.scss"

/** A callout box in the visual editor: the learner's colours and icon, with the title as a field. */
export function CalloutNode(props: NodeViewProps) {
  const kind = props.node.attrs.kind as CalloutKind
  const Icon = CALLOUT_ICONS[kind]
  const { label } = CALLOUTS[kind]

  return (
    <NodeViewWrapper className="callout-node" data-kind={kind}>
      <span className="callout-node-icon" contentEditable={false}>
        <Icon aria-hidden />
      </span>
      <div className="callout-node-main">
        <div className="callout-node-heading" contentEditable={false}>
          {/* A project box always shows its label, with the title as a heading under it. */}
          {kind === "project" && <span className="callout-node-label">{label}</span>}
          {/* Offset 2: into the box, then into its first block. */}
          <BoxTitle {...props} bodyOffset={2} placeholder={kind === "project" ? "Title (optional)" : label} label={`${label} box title`} />
        </div>
        <NodeViewContent className="callout-node-body" />
      </div>
    </NodeViewWrapper>
  )
}
