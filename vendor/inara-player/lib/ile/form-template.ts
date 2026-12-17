// Copied from inara-next lib/ile/form-template.ts @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Filling a form's prompt template (`free_response.data.output.template`) from the learner's
 * answers. `{{field_id}}` stands for that field's answer; a field that has no answer yet shows
 * as its label in brackets, so the prompt still reads as a prompt and the gap is obvious.
 */

export type TemplatePiece =
  | { kind: "text"; text: string }
  | { kind: "answer"; fieldId: string; text: string }
  | { kind: "gap"; fieldId: string; text: string };

const TOKEN = /\{\{\s*([^{}\s]+)\s*\}\}/g;

export function fillTemplate(
  template: string,
  fields: readonly { id: string; label: string }[],
  values: Record<string, string | undefined>,
): TemplatePiece[] {
  const labels = new Map(fields.map((f) => [f.id, f.label]));
  const pieces: TemplatePiece[] = [];
  let last = 0;
  for (const m of template.matchAll(TOKEN)) {
    if (m.index > last) pieces.push({ kind: "text", text: template.slice(last, m.index) });
    const fieldId = m[1];
    const answer = (values[fieldId] ?? "").trim();
    pieces.push(
      answer
        ? { kind: "answer", fieldId, text: answer }
        : { kind: "gap", fieldId, text: `[${labels.get(fieldId) ?? fieldId}]` },
    );
    last = m.index + m[0].length;
  }
  if (last < template.length) pieces.push({ kind: "text", text: template.slice(last) });
  return pieces;
}

/** The filled prompt as plain text, ready to paste. */
export function filledTemplateText(pieces: TemplatePiece[]): string {
  return pieces.map((p) => p.text).join("");
}
