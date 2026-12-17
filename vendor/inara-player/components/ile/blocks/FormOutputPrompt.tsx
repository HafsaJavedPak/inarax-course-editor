"use client";

// Copied from inara-next components/ile/blocks/FormOutputPrompt.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useState } from "react";
import { ArrowUpRight, Copy } from "lucide-react";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { fillTemplate, filledTemplateText } from "@/vendor/inara-player/lib/ile/form-template";

type FormOutput = NonNullable<Extract<LessonBlock, { type: "free_response" }>["data"]["output"]>;

/**
 * The form's prompt, filled in from the learner's answers as they type (see lib/ile/form-template).
 * Answers are highlighted so the learner can see where each one went; a field still empty shows
 * as its label in brackets. Copy takes the prompt as plain text, ready to paste into the tool.
 */
export default function FormOutputPrompt({
  output,
  fields,
  values,
}: {
  output: FormOutput;
  fields: readonly { id: string; label: string }[];
  values: Record<string, string | undefined>;
}) {
  const t = useLessonText();
  const printing = useLessonPrintMode();
  const [copied, setCopied] = useState(false);
  const pieces = fillTemplate(output.template, fields, values);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(filledTemplateText(pieces));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-ile-small font-semibold uppercase tracking-wide text-slate-500">{output.heading}</span>
      <p
        className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-ile-text text-slate-800"
        aria-live="polite"
      >
        {pieces.map((p, i) =>
          p.kind === "text" ? (
            <span key={i}>{p.text}</span>
          ) : (
            <span
              key={i}
              className={
                p.kind === "answer"
                  ? "rounded bg-indigo-50 px-0.5 font-semibold text-indigo-900"
                  : "rounded bg-amber-50 px-0.5 text-amber-700"
              }
            >
              {p.text}
            </span>
          ),
        )}
      </p>
      {/* A printed lesson can't copy or open a link. */}
      {printing ? null : (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={copy}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-ile-small font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Copy className="h-4 w-4" aria-hidden /> {copied ? t("builderCopied") : t("builderCopy")}
          </button>
          {output.link ? (
            <a
              href={output.link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 text-ile-small font-semibold text-indigo-700 no-underline transition-colors hover:bg-indigo-50"
            >
              {output.link.label} <ArrowUpRight className="h-4 w-4" aria-hidden />
            </a>
          ) : null}
        </div>
      )}
    </div>
  );
}
