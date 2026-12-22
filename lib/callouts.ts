// The ::: boxes a lesson's markdown can hold and the visual editor can edit
// (":::tip Title" … ":::"). Kinds and default titles mirror inara-next's player
// (vendor/inara-player/components/Markdown.tsx); tests/lesson-editor checks them.

export const CALLOUT_KINDS = ["info", "note", "tip", "warning", "good", "clarification", "reflect", "project", "takeaways"] as const

export type CalloutKind = (typeof CALLOUT_KINDS)[number]

/** `label` is the heading learners see when the box has no title of its own. */
export const CALLOUTS: Record<CalloutKind, { label: string }> = {
  info: { label: "Information" },
  note: { label: "Note" },
  tip: { label: "Tip" },
  warning: { label: "Warning" },
  good: { label: "Good for" },
  clarification: { label: "Clarification" },
  reflect: { label: "Reflect" },
  project: { label: "Your project" },
  takeaways: { label: "Key takeaways" },
}

export const isCalloutKind = (value: unknown): value is CalloutKind => (CALLOUT_KINDS as readonly unknown[]).includes(value)

/** A title fits on the opening line: brackets, line breaks and ::: there would change how the box is read. */
export const cleanCalloutTitle = (title: string) => title.replace(/[[\]]|:{3,}/g, "").replace(/\s*\n\s*/g, " ")

/** ":::tip Try this" → kind and title. Null for anything the visual editor doesn't edit (other names, attributes, one-line boxes). */
export function parseCalloutOpening(line: string): { kind: CalloutKind; title: string } | null {
  const match = /^:::([a-z-]+)(?:[ \t]+(.*?))?[ \t]*$/.exec(line)
  if (!match || !isCalloutKind(match[1])) return null
  const title = match[2] ?? ""
  if (/[[\]{}]/.test(title) || title.endsWith(":::")) return null
  return { kind: match[1], title }
}

export const isCalloutClosing = (line: string) => /^:::[ \t]*$/.test(line)
