"use client";

// Copied from inara-next components/ile/blocks/BlockCard.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import {
  ArrowDownUp,
  ArrowLeftRight,
  BrainCircuit,
  Briefcase,
  GitFork,
  Puzzle,
  ChartPie,
  Images,
  Layers2,
  Highlighter,
  MessageSquare,
  Map as MapIcon,
  Milestone,
  Scissors,
  SearchCheck,
  Sparkles,
  Workflow,
  Bot,
  MessagesSquare,
  Table2,
  TerminalSquare,
  CheckCircle2,
  GitCommitHorizontal,
  Layers,
  LayoutGrid,
  LayoutPanelTop,
  LifeBuoy,
  MessageCircleQuestion,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  Gauge,
  SquareStack,
  ListChecks,
  ListTodo,
  PenLine,
  ListCollapse,
  MousePointerClick,
  Shapes,
  TextCursorInput,
  type LucideIcon,
} from "lucide-react";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import type { IleStringKey } from "@/vendor/inara-player/lib/ile/strings";

export type BlockKind =
  | "mcq"
  | "fill_blank"
  | "categorization"
  | "sequencing"
  | "flip_cards"
  | "accordion"
  | "tabs"
  | "stepped_timeline"
  | "image_hotspot"
  | "add_next_layer"
  | "checklist"
  | "free_response"
  | "wheel_diagram"
  | "nested_layers"
  | "format_switcher"
  | "image_switcher"
  | "vertical_roadmap"
  | "context_window_slider"
  | "cliche_highlighter"
  | "tokenizer_playground"
  | "be_the_model"
  | "workflow_simulator"
  | "agent_simulator"
  | "dual_chatbot"
  | "data_sandbox"
  | "quick_question"
  | "tile_reveal"
  | "color_sort"
  | "slider_judge"
  | "slider_rate"
  | "scenario_sort"
  | "spot_the_errors"
  | "decision_tree"
  | "prompt_builder"
  | "filter_compare"
  | "train_model"
  | "meaning_map"
  | "python_repl"
  | "python_exercise";

const KIND: Record<BlockKind, { label: IleStringKey; Icon: LucideIcon }> = {
  mcq: { label: "blockMcq", Icon: ListChecks },
  fill_blank: { label: "blockFillBlank", Icon: TextCursorInput },
  categorization: { label: "blockCategorization", Icon: Shapes },
  sequencing: { label: "blockSequencing", Icon: ArrowDownUp },
  flip_cards: { label: "blockFlipCards", Icon: Layers },
  accordion: { label: "blockExplore", Icon: ListCollapse },
  tabs: { label: "blockExplore", Icon: LayoutPanelTop },
  stepped_timeline: { label: "blockTimeline", Icon: GitCommitHorizontal },
  image_hotspot: { label: "blockHotspot", Icon: MousePointerClick },
  add_next_layer: { label: "blockBuildUp", Icon: SquareStack },
  checklist: { label: "blockChecklist", Icon: ListTodo },
  free_response: { label: "blockFreeResponse", Icon: PenLine },
  wheel_diagram: { label: "blockWheel", Icon: ChartPie },
  nested_layers: { label: "blockLayers", Icon: Layers2 },
  format_switcher: { label: "blockFormats", Icon: ArrowLeftRight },
  image_switcher: { label: "blockImages", Icon: Images },
  vertical_roadmap: { label: "blockRoadmap", Icon: Milestone },
  context_window_slider: { label: "blockContextWindow", Icon: MessageSquare },
  cliche_highlighter: { label: "blockCliche", Icon: Highlighter },
  tokenizer_playground: { label: "blockTokenizer", Icon: Scissors },
  be_the_model: { label: "blockBeTheModel", Icon: Sparkles },
  workflow_simulator: { label: "blockWorkflow", Icon: Workflow },
  agent_simulator: { label: "blockAgent", Icon: Bot },
  dual_chatbot: { label: "blockDualChat", Icon: MessagesSquare },
  data_sandbox: { label: "blockDataSandbox", Icon: Table2 },
  quick_question: { label: "blockQuickQuestion", Icon: MessageCircleQuestion },
  tile_reveal: { label: "blockTiles", Icon: LayoutGrid },
  color_sort: { label: "blockColorSort", Icon: Palette },
  slider_judge: { label: "blockSliderJudge", Icon: SlidersHorizontal },
  slider_rate: { label: "blockSliderRate", Icon: Gauge },
  scenario_sort: { label: "blockScenarioSort", Icon: Briefcase },
  spot_the_errors: { label: "blockSpotErrors", Icon: SearchCheck },
  decision_tree: { label: "blockDecisionTree", Icon: GitFork },
  prompt_builder: { label: "blockPromptBuilder", Icon: Puzzle },
  filter_compare: { label: "blockFilterCompare", Icon: ShieldCheck },
  train_model: { label: "blockTrainModel", Icon: BrainCircuit },
  meaning_map: { label: "blockMeaningMap", Icon: MapIcon },
  python_repl: { label: "blockPython", Icon: TerminalSquare },
  python_exercise: { label: "blockPythonExercise", Icon: TerminalSquare },
};

/**
 * The frame every interactive block sits in: a header strip naming the activity and its
 * points (swapped for a done badge once complete), an optional one-line instruction, then
 * the activity itself.
 *
 * `[&_p]:!m-0` cancels the lesson-wide paragraph margin (`.learning-content p`), which left
 * every card with large empty gaps.
 */
export function BlockCard({
  kind,
  points,
  help,
  hint,
  complete,
  doneLabel,
  keepHint = false,
  className = "",
  children,
}: {
  kind: BlockKind;
  /** Pill text while unfinished, e.g. "10 pts". */
  points?: string;
  /** The block's HelpButton, shown beside the points until the block is done. */
  help?: ReactNode;
  hint?: string;
  complete?: boolean;
  /** Badge text once complete; defaults to "Completed". */
  doneLabel?: string;
  /**
   * Keep the hint after the block is done. For an activity whose hint is the only "how it
   * works" (the context window slider), a learner revisiting the lesson otherwise met a finished
   * activity with no word on what to do with it.
   */
  keepHint?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const { label, Icon } = KIND[kind];

  return (
    <section
      aria-label={t(label)}
      className={`ile-block ile-card rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_rgba(15,23,42,0.05)] [&_p]:!m-0 ${className}`}
    >
      {/* Wraps instead of cutting the name short: on a phone "Step through" beside Help and the
          points read "STEP THRO…", so the Help and points drop to their own line when the name
          needs the room. `relative` anchors the Help popover to the header's edge. */}
      <header className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-t-2xl border-b border-slate-100 bg-slate-50/70 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Icon className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 break-words text-ile-small font-bold uppercase tracking-[0.12em] text-slate-700 rtl:tracking-normal">
            {t(label)}
          </span>
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-2">
          {complete ? null : help}
          {complete ? (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-ile-small font-bold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              {doneLabel ?? t("completed")}
            </span>
          ) : points ? (
            <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-ile-small font-bold text-amber-800">
              {points}
            </span>
          ) : null}
        </div>
      </header>
      {/* What the learner has to do, in its own yellow strip under the header so it is not
          read as part of the content. It goes once the block is done, and never prints:
          "Tap each tile" means nothing on paper. */}
      {hint && (!complete || keepHint) && !printMode ? (
        <div className="flex items-start gap-2.5 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-ile-small font-medium text-amber-900">
          <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <span>{hint}</span>
        </div>
      ) : null}
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        {children}
      </div>
    </section>
  );
}

/** The one primary action in a block (Submit / Check answers / Check order). */
export function BlockButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="rounded-xl bg-indigo-600 px-5 py-2.5 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
      >
        {children}
      </button>
    </div>
  );
}

/**
 * The Help chip in a graded activity's top bar (lib/ile/hints.ts). Tapping it says what the next
 * help does and what it costs, and asks before using it, so a stray tap never costs points. It
 * sits beside the points it lowers rather than under the activity, where a full button crowded
 * the Check button. Once every help is used it stays, greyed out. Never printed.
 */
export function HelpButton({
  used,
  total,
  cost,
  next,
  offered = true,
  onHelp,
}: {
  used: number;
  total: number;
  /** Points the next help takes off. */
  cost: number;
  /** What the next help does, e.g. "Remove a wrong option". */
  next: string;
  /**
   * False when helps remain but none fits the activity as it stands now (in sort into groups,
   * when what is left to sort is too little to give away). The chip greys out as when used up.
   */
  offered?: boolean;
  onHelp: () => void;
}) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const left = used < total && offered;

  useEffect(() => {
    if (!open) return;
    confirm.current?.focus({ preventScroll: true });
    // pointerdown, not mousedown: iOS Safari sends no mouse events for a tap on plain text.
    const close = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      chip.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (total === 0 || printMode) return null;
  return (
    // No `relative` here: the popover anchors to the card header (BlockCard), not to the chip.
    // The chip sits left of the points pill, so a popover lined up with the chip's edge ran
    // off the left of a phone screen.
    <span ref={wrap}>
      <button
        ref={chip}
        type="button"
        disabled={!left}
        title={left ? undefined : t("helpNone")}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-ile-small font-bold text-slate-600 transition-colors hover:border-amber-300 hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:cursor-default disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
      >
        <LifeBuoy className="h-3.5 w-3.5" aria-hidden />
        {t("help")}
      </button>
      {open && left ? (
        <span
          role="dialog"
          aria-label={next}
          className="absolute end-3 top-full z-30 mt-1 flex w-60 max-w-[calc(100%-1.5rem)] flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start shadow-lg"
        >
          <span className="text-ile-small font-semibold text-slate-800">{next}</span>
          <span className="text-ile-small text-slate-500">{t("helpCost", { cost })}</span>
          <span className="flex gap-2">
            <button
              ref={confirm}
              type="button"
              onClick={() => {
                onHelp();
                setOpen(false);
              }}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-ile-small font-bold text-white transition-colors hover:bg-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
            >
              {t("helpUse")}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                chip.current?.focus();
              }}
              className="rounded-lg px-3 py-1.5 text-ile-small font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              {t("helpCancel")}
            </button>
          </span>
        </span>
      ) : null}
    </span>
  );
}

/** What each help used gave away, in order, for the ones that don't show for themselves. */
export function HelpNotes({ notes }: { notes: string[] }) {
  const printMode = useLessonPrintMode();
  // Each line once: three hints of the same kind said "An item is placed in its group for you."
  // three times over.
  const lines = [...new Set(notes)];
  if (lines.length === 0 || printMode) return null;
  return (
    <ul className="!m-0 flex list-none flex-col gap-1 !p-0" aria-live="polite">
      {lines.map((note) => (
        <li key={note} className="flex items-start gap-2 text-ile-text text-amber-900">
          <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden />
          <span>{note}</span>
        </li>
      ))}
    </ul>
  );
}

/** Result message under an activity. Amber (not red) for a miss: it is a nudge, not an error. */
export function BlockFeedback({
  tone,
  children,
}: {
  tone: "good" | "warn" | "neutral";
  children: ReactNode;
}) {
  const style =
    tone === "good"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : tone === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-slate-200 bg-slate-50 text-slate-700";
  return <div className={`rounded-xl border px-4 py-3 text-ile-text ${style}`}>{children}</div>;
}

/**
 * Lesson-sized markdown inside a block's detail panel: 16px body, no trailing margin.
 * Shared so every explore block's panel reads the same.
 */
export const BLOCK_BODY_TEXT =
  "[&_.break-words>*:first-child]:!mt-0 [&_.break-words>*:last-child]:!mb-0 [&_.break-words>.md-paragraph:last-child]:!mb-0 [&_.break-words>.md-paragraph]:!mb-4 [&_.md-paragraph]:!text-ile-text [&_li]:!text-ile-text";
