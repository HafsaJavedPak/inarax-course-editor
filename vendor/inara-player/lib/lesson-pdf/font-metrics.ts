// Copied from inara-next lib/lesson-pdf/font-metrics.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import type { jsPDF } from "jspdf";

/**
 * jsPDF's built-in Helvetica widths are rounded to hundredths of an em ("e" is
 * 0.55, really 0.556), so it measures text about 0.7% short. A line is drawn
 * wider than it was laid out, and where the style changes late in a line (a
 * bold term after a long stretch of plain text) the bold run is drawn on top
 * of the space before it: "by learning" reads "bylearning".
 *
 * These are Helvetica's real advance widths in thousandths of an em, the same
 * as Adobe's Helvetica metrics. Glyphs not listed keep jsPDF's own width.
 */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const ASCII = range(32, 126);
// prettier-ignore
const ASCII_NORMAL = [
  278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,
  556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,
  667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,
  556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,
];
// prettier-ignore
const ASCII_BOLD = [
  278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,
  556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,
  667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,
  611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,
];

/** Accented capitals and small letters, U+00C0 to U+00FF, except the division sign. */
const LATIN = range(0xc0, 0xff).filter((c) => c !== 0xf7);
// prettier-ignore
const LATIN_NORMAL = [
  667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,
  778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,
  556,556,556,556,556,556,556,611,556,556,556,556,500,556,500,
];
// prettier-ignore
const LATIN_BOLD = [
  722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,
  778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,
  611,611,611,611,611,611,611,611,611,611,611,611,556,611,556,
];

/** © ® ° · – — ‘ ’ “ ” • … ™ */
const PUNCTUATION = [0xa9, 0xae, 0xb0, 0xb7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x2122];
const PUNCTUATION_NORMAL = [737, 737, 400, 278, 556, 1000, 222, 222, 333, 333, 350, 1000, 1000];
const PUNCTUATION_BOLD = [737, 737, 400, 278, 556, 1000, 278, 278, 500, 500, 350, 1000, 1000];

function table(ascii: number[], latin: number[], punctuation: number[]): Map<number, number> {
  const widths = new Map<number, number>();
  ASCII.forEach((code, i) => widths.set(code, ascii[i]));
  LATIN.forEach((code, i) => widths.set(code, latin[i]));
  PUNCTUATION.forEach((code, i) => widths.set(code, punctuation[i]));
  return widths;
}

export const HELVETICA_WIDTHS = table(ASCII_NORMAL, LATIN_NORMAL, PUNCTUATION_NORMAL);
export const HELVETICA_BOLD_WIDTHS = table(ASCII_BOLD, LATIN_BOLD, PUNCTUATION_BOLD);

/**
 * Give this document's Helvetica fonts their real widths, so getTextWidth
 * matches what PDF viewers draw. The obliques share their upright widths.
 * Only this document's font objects change; other documents are untouched.
 */
export function applyExactHelveticaWidths(doc: jsPDF): void {
  const previous = doc.getFont();
  const previousSize = doc.getFontSize();
  const styles: Array<[string, Map<number, number>]> = [
    ["normal", HELVETICA_WIDTHS],
    ["italic", HELVETICA_WIDTHS],
    ["bold", HELVETICA_BOLD_WIDTHS],
    ["bolditalic", HELVETICA_BOLD_WIDTHS],
  ];
  for (const [style, exact] of styles) {
    doc.setFont("helvetica", style);
    const unicode = doc.getFont().metadata?.Unicode;
    const current = unicode?.widths as Record<string, number> | undefined;
    if (!current) continue;
    const scale = 1000 / (current.fof || 1);
    const widths: Record<string, number> = { fof: 1000 };
    for (const [key, value] of Object.entries(current)) {
      if (key !== "fof") widths[key] = value * scale;
    }
    for (const [code, width] of exact) widths[code] = width;
    unicode.widths = widths;
  }
  doc.setFont(previous.fontName, previous.fontStyle);
  doc.setFontSize(previousSize);
}
