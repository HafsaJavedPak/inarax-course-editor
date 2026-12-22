"use client";

// Copied from inara-next components/ile/blocks/WheelDiagramBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useState, type KeyboardEvent } from "react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { EXPLORE_POINTS } from "@/vendor/inara-player/lib/ile/scoring";
import { autoColor, COLOR_CLASSES } from "@/vendor/inara-player/lib/ile/palette";

// Geometry in SVG user units; the viewBox scales it to the container width.
const SIZE = 240;
const CENTER = SIZE / 2;
const OUTER_R = 116;
const HUB_R = 40;
const LABEL_R = (OUTER_R + HUB_R) / 2;
/** Where an opened slice's check badge sits: near the rim, in the slice's far corner. */
const CHECK_R = OUTER_R - 13;
/** Degrees kept between the badge and the slice's edge, and the furthest it goes from the middle. */
const CHECK_EDGE_GAP = 6;
const CHECK_MAX_OFFSET = 30;
const LABEL_LINE_CHARS = 13;
const LABEL_MAX_LINES = 3;

// Rounded so the server and the browser print the same numbers (their last digits of
// cos/sin can differ, which React reports as a hydration mismatch).
const r2 = (n: number) => Math.round(n * 100) / 100;

function polar(radius: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [r2(CENTER + radius * Math.cos(rad)), r2(CENTER + radius * Math.sin(rad))];
}

/** Clockwise angles for slice `index` of `count`, starting at 12 o'clock. */
export function sliceAngles(index: number, count: number): { start: number; end: number; mid: number } {
  const span = 360 / count;
  const start = -90 + index * span;
  return { start, end: start + span, mid: start + span / 2 };
}

/**
 * Angle of an opened slice's check badge. On the slice's middle line it covered the ends of the
 * labels on the left and right of the wheel, so it sits towards the slice's end corner.
 */
export function checkAngle(index: number, count: number): number {
  const { mid, end } = sliceAngles(index, count);
  return mid + Math.min(CHECK_MAX_OFFSET, end - mid - CHECK_EDGE_GAP);
}

/** SVG path for one ring segment between the hub and the outer edge. */
export function slicePath(index: number, count: number): string {
  const { start, end } = sliceAngles(index, count);
  const largeArc = end - start > 180 ? 1 : 0;
  const [ox0, oy0] = polar(OUTER_R, start);
  const [ox1, oy1] = polar(OUTER_R, end);
  const [ix1, iy1] = polar(HUB_R, end);
  const [ix0, iy0] = polar(HUB_R, start);
  return [
    `M ${ox0} ${oy0}`,
    `A ${OUTER_R} ${OUTER_R} 0 ${largeArc} 1 ${ox1} ${oy1}`,
    `L ${ix1} ${iy1}`,
    `A ${HUB_R} ${HUB_R} 0 ${largeArc} 0 ${ix0} ${iy0}`,
    "Z",
  ].join(" ");
}

/**
 * Greedy word-wrap for SVG text, which has no wrapping of its own. Overflow past
 * the last line is cut with an ellipsis; the full label is always in the panel.
 */
export function wrapLabel(label: string, lineChars = LABEL_LINE_CHARS, maxLines = LABEL_MAX_LINES): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of label.trim().split(/\s+/)) {
    if (!word) continue;
    const next = current ? `${current} ${word}` : word;
    if (next.length <= lineChars || !current) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) {
    return lines.map((l) => (l.length > lineChars ? `${l.slice(0, lineChars - 1)}…` : l));
  }
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1];
  kept[maxLines - 1] = `${last.slice(0, Math.max(0, lineChars - 1))}…`;
  return kept;
}

export default function WheelDiagramBlock({
  block,
}: {
  block: Extract<LessonBlock, { type: "wheel_diagram" }>;
}) {
  const t = useLessonText();
  const { markBlockComplete, isBlockComplete } = useLessonProgress();
  // Printed, every slice's note is listed under the wheel, in the wheel's order.
  const printMode = useLessonPrintMode();
  // The wheel starts with no slice open, so nothing counts as seen yet.
  const [visited, setVisited] = useState<Set<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const slices = block.data.slices;

  useEffect(() => {
    const allVisited = slices.every((s) => visited.has(s.id));
    if (allVisited && !isBlockComplete(block.id)) {
      markBlockComplete(block.id);
    }
  }, [visited, slices, block.id, isBlockComplete, markBlockComplete]);

  const open = (id: string) => {
    setVisited((prev) => new Set(prev).add(id));
    setActiveId(id);
  };

  const onKeyDown = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open(id);
    }
  };

  const complete = isBlockComplete(block.id);
  const activeSlice = slices.find((s) => s.id === activeId);
  const hubLines = block.data.center_label ? wrapLabel(block.data.center_label, 13, 3) : [];

  return (
    <BlockCard
      kind="wheel_diagram"
      points={t("ptsTotal", { points: EXPLORE_POINTS })}
      hint={t("wheelHint")}
      complete={complete}
    >
      {/* QA: the slice's text used to open below the wheel, so reading meant scrolling back and forth.
          From md up it sits beside the wheel; on a phone it stays below. */}
      <div className={printMode ? "flex flex-col gap-4" : "flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start"}>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="mx-auto block w-full max-w-sm select-none"
        role="group"
        aria-label={block.data.center_label || undefined}
      >
        {slices.map((slice, index) => {
          const isActive = activeId === slice.id;
          const isVisited = complete || visited.has(slice.id);
          const { mid } = sliceAngles(index, slices.length);
          const [lx, ly] = polar(LABEL_R, mid);
          const [cx, cy] = polar(CHECK_R, checkAngle(index, slices.length));
          const lines = wrapLabel(slice.label);
          // Every slice has its own colour (the author's, else a different one per slice).
          const tone = COLOR_CLASSES[slice.color ?? autoColor(index)];
          const fill = isActive ? tone.fillActive : isVisited ? tone.fillVisited : tone.fillRest;
          const text = isActive ? "fill-white" : "fill-slate-800";
          return (
            <g
              key={slice.id}
              role="button"
              tabIndex={0}
              aria-pressed={isActive}
              aria-label={slice.label}
              onClick={() => open(slice.id)}
              onKeyDown={(e) => onKeyDown(e, slice.id)}
              className="group cursor-pointer outline-none"
            >
              <path
                d={slicePath(index, slices.length)}
                className={`${fill} stroke-white transition-colors group-focus-visible:stroke-indigo-500`}
                strokeWidth={2}
              />
              <text
                x={lx}
                y={ly - ((lines.length - 1) * 11) / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                className={`${text} pointer-events-none text-[9.5px] font-semibold`}
              >
                {lines.map((line, i) => (
                  <tspan key={i} x={lx} dy={i === 0 ? 0 : 11}>
                    {line}
                  </tspan>
                ))}
              </text>
              {/* QA: a learner couldn't tell which slices were still to read; opened ones get a check. */}
              {isVisited ? (
                <g aria-hidden className="pointer-events-none">
                  <circle cx={cx} cy={cy} r={6.5} className="fill-white" />
                  <path
                    d={`M ${r2(cx - 3)} ${cy} L ${r2(cx - 0.8)} ${r2(cy + 2.3)} L ${r2(cx + 3.2)} ${r2(cy - 2.4)}`}
                    className="fill-none stroke-emerald-600"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ) : null}
            </g>
          );
        })}
        <circle cx={CENTER} cy={CENTER} r={HUB_R - 3} className="fill-white stroke-slate-200" strokeWidth={1.5} />
        {hubLines.length ? (
          <text
            x={CENTER}
            y={CENTER - ((hubLines.length - 1) * 10) / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            className="pointer-events-none fill-slate-900 text-[9px] font-bold"
          >
            {hubLines.map((line, i) => (
              <tspan key={i} x={CENTER} dy={i === 0 ? 0 : 10}>
                {line}
              </tspan>
            ))}
          </text>
        ) : null}
      </svg>
      {activeSlice && !printMode ? (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-5" aria-live="polite">
          <div className="font-heading text-ile-text font-bold text-slate-900">{activeSlice.label}</div>
          <div className={BLOCK_BODY_TEXT}>
            <Markdown content={activeSlice.body} variant="lesson" />
          </div>
        </div>
      ) : null}
      {/* Holds the column beside the wheel until a slice is opened, so the wheel doesn't jump. */}
      {!activeSlice && !printMode ? (
        <div className="hidden min-h-[8rem] items-center justify-center rounded-xl border border-dashed border-slate-200 p-5 text-center text-ile-text text-slate-500 md:flex">
          {t("wheelHint")}
        </div>
      ) : null}
      </div>
      {printMode
        ? slices.map((slice) => (
            <div key={slice.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-5">
              <div className="font-heading text-ile-text font-bold text-slate-900">{slice.label}</div>
              <div className={BLOCK_BODY_TEXT}>
                <Markdown content={slice.body} variant="lesson" />
              </div>
            </div>
          ))
        : null}
    </BlockCard>
  );
}
