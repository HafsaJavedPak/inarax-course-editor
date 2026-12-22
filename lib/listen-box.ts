// Audio boxes: text the learner's browser reads aloud (":::listen Title" …
// ":::", inara-next's ListenBox). The player drops formatting and keeps line
// breaks, so the visual editor treats the body as plain lines of text.

export const LISTEN_BOX = "listen"

/** The heading learners see when the box has no title of its own. */
export const LISTEN_LABEL = "Listen"

const PUNCTUATION = /\\([!-/:-@[-`{-~])/g

/** The body as plain text. Null when it has formatting, which the visual editor would lose. */
export function parseListenText(body: string[]): string | null {
  const lines: string[] = []
  for (const raw of body) {
    const line = raw.trim()
    if (!line) continue
    if (/^(#{1,6}(\s|$)|[-+>=|]|\d+[.)](\s|$))/.test(line)) return null
    const unescaped = line.replace(PUNCTUATION, "")
    if (/[*`~]|(^|\W)_|_(\W|$)|\]\(|!\[|<[a-z/!]|&#?\w+;|\$\$|:(:|color|highlight|image)/i.test(unescaped)) return null
    lines.push(line.replace(PUNCTUATION, "$1"))
  }
  return lines.join("\n")
}

/** The text as markdown the player reads back unchanged. */
export function formatListenText(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .replace(/[\\*`~_]|(?<=\])\(|!(?=\[)|<(?=[a-z/!])|&(?=#?\w+;)|\$(?=\$)|(?<=\$)\$|:(?=:|color|highlight|image)|(?<=:(?:color|highlight|image))\[/gi, "\\$&")
        .replace(/^(#{1,6}(\s|$)|[-+>=|])/, "\\$&")
        .replace(/^(\d+)([.)])(?=\s|$)/, "$1\\$2"),
    )
}
