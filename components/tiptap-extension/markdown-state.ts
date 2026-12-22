import type { Node as PMNode } from "@tiptap/pm/model"

/** Minimal shape of tiptap-markdown's serializer state (not exported in its types). */
export type MarkdownSerializerState = {
  readonly nodes: unknown
  readonly marks: unknown
  readonly options: unknown
  out: string
  write(content: string): void
  /** Writes text, escaped so markdown reads it literally. */
  text(content: string): void
  repeat(content: string, count: number): string
  renderInline(node: PMNode, fromBlockStart?: boolean): void
  renderContent(node: PMNode): void
  ensureNewLine(): void
  /** Ends the block closed last, followed by `size - 1` blank lines. */
  flushClose(size?: number): void
  closeBlock(node: PMNode): void
}
