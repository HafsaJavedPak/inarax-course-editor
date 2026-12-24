// Which way a piece of lesson text runs. A course has no language setting, so the editor and the
// preview work it out from the words themselves.

/** Arabic lessons keep product names, code and links in Latin letters, so it needn't be most of the text. */
const ARABIC_SHARE = 0.3

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0

/** Whether a text is written in Arabic, and so reads right to left. Code blocks don't count. */
export function isArabicText(text: string): boolean {
  const prose = text.replace(/```[\s\S]*?(```|$)/g, " ")
  const arabic = count(prose, /\p{Script=Arabic}/gu)
  return arabic > 0 && arabic / count(prose, /\p{L}/gu) >= ARABIC_SHARE
}
