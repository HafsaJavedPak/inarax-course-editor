"use client"

import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react"
import { Volume2 } from "lucide-react"

import { BoxTitle } from "@/components/tiptap-node/callout-node/box-title"
import { LISTEN_LABEL } from "@/lib/listen-box"

import "@/components/tiptap-node/callout-node/callout-node.scss"

/** An audio box in the visual editor. Learners get a Play button that reads the text aloud. */
export function ListenNode(props: NodeViewProps) {
  return (
    <NodeViewWrapper className="callout-node" data-kind="listen">
      <span className="callout-node-icon" contentEditable={false}>
        <Volume2 aria-hidden />
      </span>
      <div className="callout-node-main">
        <div className="callout-node-heading" contentEditable={false}>
          <BoxTitle {...props} bodyOffset={1} placeholder={LISTEN_LABEL} label="Audio box title" />
        </div>
        <NodeViewContent className="listen-node-body" />
        <div className="listen-node-hint" contentEditable={false}>
          {props.node.childCount ? "Learners press Play to hear this text read aloud." : "Write the text to read aloud."}
        </div>
      </div>
    </NodeViewWrapper>
  )
}
