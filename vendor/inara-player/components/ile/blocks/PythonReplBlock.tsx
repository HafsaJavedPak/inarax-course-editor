"use client";

// Copied from inara-next components/ile/blocks/PythonReplBlock.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useCallback, useEffect, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { Loader2, Play, RotateCcw, Square } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import PythonCodeEditor from "@/vendor/inara-player/components/ile/blocks/PythonCodeEditor";
import {
  PYODIDE_INDEX_URL,
  PythonRunner,
  type OutputStream,
} from "@/vendor/inara-player/lib/ile/python-runner";

type PythonRepl = Extract<LessonBlock, { type: "python_repl" }>;
type Text = ReturnType<typeof useLessonText>;
type LoadState = "idle" | "loading" | "ready" | "failed";

/** What one run printed, and how it ended. */
type Output = {
  chunks: { stream: OutputStream; text: string }[];
  state: "running" | "done" | "stopped" | "load-failed";
  value: string | null;
  truncated: boolean;
};

const RUNNING: Output = {
  chunks: [],
  state: "running",
  value: null,
  truncated: false,
};

/**
 * Python practice that runs in the learner's own browser (lib/ile/python-runner.ts): a code
 * editor, or a notebook of text and code cells sharing one session. Python downloads the first
 * time the learner clicks into the code or presses Run. Optional practice: no points or done
 * badge (see isRequiredBlock and scoring.ts).
 */
export default function PythonReplBlock({ block }: { block: PythonRepl }) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const { prompt, mode } = block.data;
  const python = usePython(t("pythonNoInput"));

  // Cheap: opens the connection to the CDN early, without downloading anything.
  preconnect(new URL(PYODIDE_INDEX_URL).origin);

  return (
    <BlockCard
      kind="python_repl"
      hint={
        printMode
          ? undefined
          : t(mode === "notebook" ? "pythonNotebookHint" : "pythonHint")
      }
      keepHint
    >
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}
      {mode === "notebook" ? (
        <Notebook
          cells={block.data.cells}
          python={python}
          printMode={printMode}
          t={t}
        />
      ) : (
        <Editor
          starter={block.data.code}
          python={python}
          printMode={printMode}
          t={t}
        />
      )}
    </BlockCard>
  );
}

type Python = ReturnType<typeof usePython>;

/** The block's own Python, created on first use and ended when the block unmounts. */
function usePython(inputMessage: string) {
  const runner = useRef<PythonRunner | null>(null);
  const [load, setLoad] = useState<LoadState>("idle");
  const get = useCallback(
    () => (runner.current ??= new PythonRunner(inputMessage)),
    [inputMessage],
  );
  useEffect(() => () => runner.current?.dispose(), []);

  const warm = useCallback(() => {
    const r = get();
    setLoad((s) => (s === "ready" ? s : "loading"));
    void r.load().then((ok) => setLoad(ok ? "ready" : "failed"));
  }, [get]);

  /** Runs code, streaming what it prints into `setOutput` (batched per frame). */
  const run = useCallback(
    async (code: string, shared: boolean, setOutput: (o: Output) => void) => {
      warm();
      let current: Output = { ...RUNNING, chunks: [] };
      let frame = 0;
      const flush = () => {
        frame = 0;
        setOutput({ ...current, chunks: [...current.chunks] });
      };
      setOutput(current);
      const result = await get().run(code, {
        shared,
        onOutput: (stream, text) => {
          const last = current.chunks[current.chunks.length - 1];
          if (last?.stream === stream) last.text += text;
          else current.chunks.push({ stream, text });
          frame ||= requestAnimationFrame(flush);
        },
      });
      if (frame) cancelAnimationFrame(frame);
      if (result.status === "done") {
        current = {
          ...current,
          state: "done",
          value: result.value,
          truncated: result.truncated,
        };
      } else {
        current = {
          ...current,
          state: result.status === "stopped" ? "stopped" : "load-failed",
        };
      }
      setOutput({ ...current, chunks: [...current.chunks] });
      return result;
    },
    [get, warm],
  );

  const stop = useCallback(() => {
    runner.current?.stop();
    setLoad("idle");
  }, []);

  const reset = useCallback(() => runner.current?.reset(), []);

  return { load, warm, run, stop, reset };
}

function Editor({
  starter,
  python,
  printMode,
  t,
}: {
  starter: string;
  python: Python;
  printMode: boolean;
  t: Text;
}) {
  const [code, setCode] = useState(starter);
  const [output, setOutput] = useState<Output | null>(null);
  const running = output?.state === "running";

  if (printMode) return <CodePrint code={starter} />;

  const run = () => {
    if (running) return;
    void python.run(code, false, setOutput);
  };

  return (
    <div className="space-y-3">
      <PythonCodeEditor
        value={code}
        onChange={setCode}
        onRun={run}
        onFocus={python.warm}
        label={t("pythonEditor")}
      />
      <div className="flex flex-wrap items-center gap-3">
        <RunButton running={running} onRun={run} onStop={python.stop} t={t} />
        {code !== starter && !running ? (
          <button
            type="button"
            onClick={() => setCode(starter)}
            className={QUIET_BUTTON}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t("pythonResetCode")}
          </button>
        ) : null}
      </div>
      {output ? (
        <OutputView
          output={output}
          load={python.load}
          t={t}
          stoppedText={t("pythonStopped")}
        />
      ) : null}
    </div>
  );
}

type Cell = PythonRepl["data"]["cells"][number];

function Notebook({
  cells,
  python,
  printMode,
  t,
}: {
  cells: Cell[];
  python: Python;
  printMode: boolean;
  t: Text;
}) {
  const starters = cells.map((cell) => (cell.kind === "code" ? cell.code : ""));
  const [codes, setCodes] = useState(starters);
  const [outputs, setOutputs] = useState<(Output | null)[]>(() =>
    cells.map(() => null),
  );
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);

  if (printMode) {
    return (
      <div className="space-y-3">
        {cells.map((cell, i) =>
          cell.kind === "text" ? (
            <div key={i} className={BLOCK_BODY_TEXT}>
              <Markdown content={cell.text} variant="lesson" />
            </div>
          ) : (
            <CodePrint key={i} code={cell.code} />
          ),
        )}
      </div>
    );
  }

  const setOutputAt = (i: number) => (o: Output) =>
    setOutputs((prev) => prev.map((x, xi) => (xi === i ? o : x)));

  const runCells = async (indices: number[]) => {
    if (busy) return;
    setBusy(true);
    cancelled.current = false;
    for (const i of indices) {
      if (cancelled.current) break;
      const result = await python.run(codes[i], true, setOutputAt(i));
      if (result.status !== "done" || result.failed) break;
    }
    setBusy(false);
  };

  const stop = () => {
    cancelled.current = true;
    python.stop();
  };

  const startOver = () => {
    if (busy) stop();
    python.reset();
    setCodes(starters);
    setOutputs(cells.map(() => null));
  };

  const codeIndices = cells.flatMap((cell, i) =>
    cell.kind === "code" ? [i] : [],
  );
  const touched =
    outputs.some(Boolean) || codes.some((c, i) => c !== starters[i]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <button type="button" onClick={stop} className={STOP_BUTTON}>
            <Square className="h-4 w-4" aria-hidden />
            {t("pythonStop")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void runCells(codeIndices)}
            className={RUN_BUTTON}
          >
            <Play className="h-4 w-4" aria-hidden />
            {t("pythonRunAll")}
          </button>
        )}
        {touched ? (
          <button type="button" onClick={startOver} className={QUIET_BUTTON}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            {t("pythonStartOver")}
          </button>
        ) : null}
      </div>
      {cells.map((cell, i) =>
        cell.kind === "text" ? (
          <div key={i} className={BLOCK_BODY_TEXT}>
            <Markdown content={cell.text} variant="lesson" />
          </div>
        ) : (
          <div key={i} className="space-y-2">
            <div className="flex items-start gap-2">
              <button
                type="button"
                onClick={() => void runCells([i])}
                disabled={busy}
                aria-label={t("pythonRunCell")}
                title={t("pythonRunCell")}
                className="mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-40"
              >
                {outputs[i]?.state === "running" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Play className="h-4 w-4" aria-hidden />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <PythonCodeEditor
                  value={codes[i]}
                  onChange={(v) =>
                    setCodes((prev) => prev.map((c, ci) => (ci === i ? v : c)))
                  }
                  onRun={() => void runCells([i])}
                  onFocus={python.warm}
                  label={t("pythonEditor")}
                />
              </div>
            </div>
            {outputs[i] ? (
              <div className="ms-10">
                <OutputView
                  output={outputs[i]}
                  load={python.load}
                  t={t}
                  stoppedText={t("pythonStoppedNotebook")}
                />
              </div>
            ) : null}
          </div>
        ),
      )}
    </div>
  );
}

function RunButton({
  running,
  onRun,
  onStop,
  t,
}: {
  running: boolean;
  onRun: () => void;
  onStop: () => void;
  t: Text;
}) {
  return running ? (
    <button type="button" onClick={onStop} className={STOP_BUTTON}>
      <Square className="h-4 w-4" aria-hidden />
      {t("pythonStop")}
    </button>
  ) : (
    <button type="button" onClick={onRun} className={RUN_BUTTON}>
      <Play className="h-4 w-4" aria-hidden />
      {t("pythonRun")}
    </button>
  );
}

function OutputView({
  output,
  load,
  t,
  stoppedText,
}: {
  output: Output;
  load: LoadState;
  t: Text;
  stoppedText: string;
}) {
  const empty = output.chunks.length === 0 && output.value === null;
  // Code that ran and printed nothing shows nothing at all.
  if (output.state === "done" && empty && !output.truncated) return null;
  return (
    <div className="border-t border-slate-200 pt-2">
      <div
        dir="ltr"
        className="max-h-80 overflow-auto text-left font-mono text-sm leading-relaxed text-slate-900"
        aria-live="polite"
      >
        {output.chunks.map((chunk, i) => (
          <span
            key={i}
            className={`whitespace-pre-wrap break-words ${chunk.stream === "stderr" ? "text-rose-700" : ""}`}
          >
            {chunk.text}
          </span>
        ))}
        {output.value !== null ? (
          <div className="whitespace-pre-wrap break-words text-slate-600">
            {output.value}
          </div>
        ) : null}
        {output.state === "running" && empty ? (
          <div
            className="flex items-center gap-2 font-sans text-slate-500"
            role="status"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {load === "loading" ? (
              <span>
                {t("pythonLoading")} {t("pythonFirstLoad")}
              </span>
            ) : null}
          </div>
        ) : null}
        <Note show={output.truncated} text={t("pythonTruncated")} />
        <Note show={output.state === "stopped"} text={stoppedText} />
        <Note
          show={output.state === "load-failed"}
          text={t("pythonLoadFailed")}
        />
      </div>
    </div>
  );
}

function Note({ show, text }: { show: boolean; text: string }) {
  // Learner-facing notes follow the lesson's language, so they take its direction, not the code's.
  return show ? (
    <p dir="auto" className="font-sans text-slate-500">
      {text}
    </p>
  ) : null;
}

function CodePrint({ code }: { code: string }) {
  if (!code.trim()) return null;
  return (
    <pre
      dir="ltr"
      className="overflow-auto rounded-xl bg-slate-50 p-4 text-left font-mono text-sm leading-relaxed text-slate-800"
    >
      <code>{code}</code>
    </pre>
  );
}

const RUN_BUTTON =
  "flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2";
const STOP_BUTTON =
  "flex items-center gap-1.5 rounded-lg bg-slate-700 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2";
const QUIET_BUTTON =
  "flex items-center gap-1.5 rounded-lg px-2 py-2 text-ile-small font-semibold text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";
