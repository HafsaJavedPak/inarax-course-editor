"use client";

// Copied from inara-next components/ile/useBlockHints.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useState } from "react";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";

/**
 * How many hints a graded block has used, kept on the server with the block's saved answer so a
 * reload does not hand the hints out again for free. Everything a hint changes on screen is worked
 * out from this count (lib/ile/hints.ts), so restoring the count restores the hints.
 */
export function useBlockHints(blockId: string, total: number): [number, () => void] {
  const [used, setUsed] = useState(0);
  useActivityAnswer(blockId, { hints: used }, (saved) => {
    if (typeof saved.hints === "number") setUsed(Math.max(0, Math.min(total, Math.floor(saved.hints))));
  });
  return [used, () => setUsed((n) => Math.min(total, n + 1))];
}
