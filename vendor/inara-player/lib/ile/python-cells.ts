// Copied from inara-next lib/ile/python-cells.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";

type PythonRepl = Extract<LessonBlock, { type: "python_repl" }>;

/**
 * A Python block's cells as the learner has them: the author's (`origin` is the cell's index in
 * the block; the editor mode is one code cell) and any code cells the learner added (`origin` null).
 */
export type WorkCell =
  | { key: string; kind: "text"; text: string; origin: number }
  | { key: string; kind: "code"; code: string; starter: string; locked: boolean; origin: number | null };

/** Longest code a cell keeps, as in the block's schema. */
const MAX_CELL_CODE = 10000;

let learnerCellSeq = 0;

export function learnerCell(code = ""): WorkCell {
  return { key: `u${++learnerCellSeq}`, kind: "code", code, starter: "", locked: false, origin: null };
}

export function authorCells(block: PythonRepl): WorkCell[] {
  if (block.data.mode !== "notebook") {
    return [{ key: "a0", kind: "code", code: block.data.code, starter: block.data.code, locked: false, origin: 0 }];
  }
  return block.data.cells.map((cell, i): WorkCell =>
    cell.kind === "text"
      ? { key: `a${i}`, kind: "text", text: cell.text, origin: i }
      : { key: `a${i}`, kind: "code", code: cell.code, starter: cell.code, locked: cell.locked === true, origin: i },
  );
}

/** Saved form: the author's cells by index (with the learner's code where they can edit it), and the learner's own cells. */
export function saveCells(cells: WorkCell[]): unknown[] {
  return cells.map((c) => {
    if (c.kind === "text") return { a: c.origin };
    if (c.origin === null) return { code: c.code };
    return c.locked ? { a: c.origin } : { a: c.origin, code: c.code };
  });
}

/**
 * The saved cells, if they still fit the block: every author cell, in order. A lesson whose cells
 * were added, removed or reordered since starts again from the author's cells. A locked cell is
 * always the author's code.
 */
export function restoreCells(author: WorkCell[], saved: unknown): WorkCell[] | null {
  if (!Array.isArray(saved)) return null;
  const out: WorkCell[] = [];
  let next = 0;
  for (const entry of saved) {
    if (!entry || typeof entry !== "object") return null;
    const { a, code } = entry as { a?: unknown; code?: unknown };
    if (a === undefined) {
      if (typeof code !== "string" || code.length > MAX_CELL_CODE) return null;
      out.push(learnerCell(code));
      continue;
    }
    if (a !== next || next >= author.length) return null;
    const cell = author[next++];
    const keepsCode = cell.kind === "code" && !cell.locked && typeof code === "string" && code.length <= MAX_CELL_CODE;
    out.push(keepsCode ? { ...cell, code: code as string } : cell);
  }
  return next === author.length ? out : null;
}
