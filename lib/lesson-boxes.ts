// The lines that open and close a ::: box in a lesson's markdown
// (":::tip Title" … ":::"), whatever kind of box it is.

export type LessonBox = { name: string; title: string }

/** ":::tip Try this" → name and title. Null when it isn't an opening line, or uses brackets, attributes or a one-line box. */
export function parseBoxOpening(line: string): LessonBox | null {
  const match = /^:::([a-z-]+)(?:[ \t]+(.*?))?[ \t]*$/.exec(line)
  if (!match) return null
  const title = match[2] ?? ""
  if (/[[\]{}]/.test(title) || title.endsWith(":::")) return null
  return { name: match[1], title }
}

export const isBoxClosing = (line: string) => /^:::[ \t]*$/.test(line)

/** A title fits on the opening line: brackets, line breaks and ::: there would change how the box is read. */
export const cleanBoxTitle = (title: string) => title.replace(/[[\]{}]|:{3,}/g, "").replace(/\s*\n\s*/g, " ")

/** The opening line for a box. */
export function formatBoxOpening(name: string, title: string): string {
  const clean = cleanBoxTitle(title).trim()
  return `:::${name}${clean ? ` ${clean}` : ""}`
}
