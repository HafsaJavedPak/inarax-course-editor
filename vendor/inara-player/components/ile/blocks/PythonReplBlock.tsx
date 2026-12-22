"use client";

// Copied from inara-next components/ile/blocks/PythonReplBlock.tsx @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { Check, Loader2, Lock, Play, Plus, RotateCcw, Square, Trash2, X } from "lucide-react";
import Markdown from "@/vendor/inara-player/components/Markdown";
import type { LessonBlock } from "@/vendor/inara-player/lib/lesson-content/schema";
import { useLessonText } from "@/vendor/inara-player/components/ile/LessonLanguageProvider";
import { useLessonPrintMode } from "@/vendor/inara-player/components/ile/LessonPrintMode";
import { useLessonProgress } from "@/vendor/inara-player/components/ile/LessonProgressProvider";
import { useActivityAnswer } from "@/vendor/inara-player/components/ile/useActivityAnswer";
import { BLOCK_BODY_TEXT, BlockCard } from "@/vendor/inara-player/components/ile/blocks/BlockCard";
import PythonCodeEditor, { type CodeEditorHandle } from "@/vendor/inara-player/components/ile/blocks/PythonCodeEditor";
import { PYODIDE_INDEX_URL, PythonRunner, type CheckResult, type OutputStream } from "@/vendor/inara-player/lib/ile/python-runner";
import { isPythonExercise, type ExerciseAnswer } from "@/vendor/inara-player/lib/ile/python-exercise";
import { authorCells, learnerCell, restoreCells, saveCells, type WorkCell } from "@/vendor/inara-player/lib/ile/python-cells";

type PythonRepl = Extract<LessonBlock, { type: "python_repl" }>;
type Text = ReturnType<typeof useLessonText>;
type LoadState = "idle" | "loading" | "ready" | "failed";
type SetCells = (update: WorkCell[] | ((prev: WorkCell[]) => WorkCell[])) => void;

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

type Status = "passed" | "skipped" | null;

/**
 * Python that runs in the learner's own browser (lib/ile/python-runner.ts): a code editor, or a
 * notebook of text and code cells sharing one session. Python downloads the first time the
 * learner clicks into the code or presses Run. Without tests it is optional practice (no points
 * or done badge, see isRequiredBlock and scoring.ts); with tests it is an exercise: "Check my
 * code" runs the tests, and the block is done once they all pass, or once the learner skips after
 * enough failed checks. The learner's code is kept on the server (useActivityAnswer).
 */
export default function PythonReplBlock({ block }: { block: PythonRepl }) {
  const t = useLessonText();
  const printMode = useLessonPrintMode();
  const { markBlockComplete, isBlockComplete, getBlockResult } = useLessonProgress();
  const { prompt, mode } = block.data;
  const exercise = isPythonExercise(block);
  const complete = exercise && isBlockComplete(block.id);
  const python = usePython(t("pythonNoInput"));

  const author = useMemo(() => authorCells(block), [block]);
  const [cells, setCells] = useState<WorkCell[]>(author);
  const [checks, setChecks] = useState(0);
  const [status, setStatus] = useState<Status>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);

  const finish = useCallback(
    (passed: boolean, attempts: number) => {
      const answer: ExerciseAnswer = passed ? { passed: true } : { passed: false, skipped: true };
      markBlockComplete(block.id, { correct: passed, attempts, answer });
    },
    [block.id, markBlockComplete],
  );

  useActivityAnswer(block.id, { cells: saveCells(cells), checks, status }, (saved) => {
    const restored = restoreCells(author, saved.cells);
    if (restored) setCells(restored);
    if (!exercise) return;
    const n = typeof saved.checks === "number" && Number.isInteger(saved.checks) && saved.checks >= 0 ? saved.checks : 0;
    setChecks(n);
    if (saved.status === "passed" || saved.status === "skipped") {
      setStatus(saved.status);
      if (!isBlockComplete(block.id)) finish(saved.status === "passed", Math.max(1, n));
    }
  });

  // Cheap: opens the connection to the CDN early, without downloading anything.
  preconnect(new URL(PYODIDE_INDEX_URL).origin);

  const check = async () => {
    if (checking) return;
    setChecking(true);
    const codes = cells.flatMap((c) => (c.kind === "code" ? [c.code] : []));
    const r = await python.check(
      codes,
      block.data.tests.map((test) => test.code),
    );
    setChecking(false);
    setResult(r);
    // Only a check whose code actually ran counts; a failed download or a Stop doesn't.
    if (r.status === "stopped" || r.status === "load-failed") return;
    const n = checks + 1;
    setChecks(n);
    const passed = r.status === "done" && r.tests.every((x) => x.passed);
    if (passed && status === null && !complete) {
      setStatus("passed");
      finish(true, n);
    }
  };

  const skip = () => {
    if (complete || status !== null) return;
    setStatus("skipped");
    finish(false, checks);
  };

  const hasSolution = Boolean(block.data.solution?.trim());
  // Shown once done without a pass of its own (skipped, or the solved replay of a finished
  // lesson), and on paper, where the answers are always shown.
  const showSolution = hasSolution && (status === "skipped" || (complete && status === null) || printMode);
  const storedPassed = (getBlockResult(block.id)?.answer as Partial<ExerciseAnswer> | undefined)?.passed === true;

  return (
    <BlockCard
      kind={exercise ? "python_exercise" : "python_repl"}
      points={exercise && !complete ? t("ptsTotal", { points: block.data.points }) : undefined}
      complete={complete}
      hint={printMode ? undefined : t(exercise ? "pythonExerciseHint" : mode === "notebook" ? "pythonNotebookHint" : "pythonHint")}
      keepHint
    >
      {prompt ? (
        <div className={BLOCK_BODY_TEXT}>
          <Markdown content={prompt} variant="lesson" />
        </div>
      ) : null}
      {mode === "notebook" ? (
        <Notebook author={author} cells={cells} setCells={setCells} python={python} printMode={printMode} t={t} />
      ) : (
        <Editor cells={cells} setCells={setCells} python={python} printMode={printMode} t={t} />
      )}
      {exercise && !printMode ? (
        <ExercisePanel
          tests={block.data.tests}
          result={result}
          checking={checking}
          passed={status === "passed" || (complete && status === null && storedPassed)}
          done={complete || status !== null}
          canSkip={!complete && status === null && checks >= block.data.checks_before_skip}
          onCheck={() => void check()}
          onStop={python.stop}
          onSkip={skip}
          t={t}
        />
      ) : null}
      {exercise && printMode ? <TestList names={block.data.tests.map((x) => x.name)} /> : null}
      {exercise && showSolution ? (
        <div className="space-y-2">
          <p className={BLOCK_BODY_TEXT}>{t("pythonSolution")}</p>
          <CodePrint code={block.data.solution ?? ""} />
        </div>
      ) : null}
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

  /** An exercise check (see PythonRunner.check). A timeout ends the worker, like Stop. */
  const check = useCallback(
    async (cells: string[], tests: string[]) => {
      warm();
      const result = await get().check(cells, tests);
      if (result.status === "timeout" || result.status === "stopped") setLoad("idle");
      return result;
    },
    [get, warm],
  );

  const stop = useCallback(() => {
    runner.current?.stop();
    setLoad("idle");
  }, []);

  const reset = useCallback(() => runner.current?.reset(), []);

  return { load, warm, run, check, stop, reset };
}

function Editor({
  cells,
  setCells,
  python,
  printMode,
  t,
}: {
  cells: WorkCell[];
  setCells: SetCells;
  python: Python;
  printMode: boolean;
  t: Text;
}) {
  const [output, setOutput] = useState<Output | null>(null);
  const running = output?.state === "running";
  const cell = cells[0];
  if (cell?.kind !== "code") return null;
  const { code, starter } = cell;
  const setCode = (v: string) =>
    setCells((prev) => prev.map((c, i) => (i === 0 && c.kind === "code" ? { ...c, code: v } : c)));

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

/** Most cells a notebook holds, the author's and the learner's together. */
const MAX_NOTEBOOK_CELLS = 40;

function Notebook({
  author,
  cells,
  setCells,
  python,
  printMode,
  t,
}: {
  author: WorkCell[];
  cells: WorkCell[];
  setCells: SetCells;
  python: Python;
  printMode: boolean;
  t: Text;
}) {
  const [outputs, setOutputs] = useState<Record<string, Output | null>>({});
  // Jupyter's In [n]: which run of the session each cell last had.
  const [counts, setCounts] = useState<Record<string, number>>({});
  const runCount = useRef(0);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const editors = useRef(new Map<string, CodeEditorHandle>());
  // The latest cells, for a run started from a keypress inside an editor.
  const cellsRef = useRef(cells);
  useEffect(() => {
    cellsRef.current = cells;
  });

  if (printMode) {
    return (
      <div className="space-y-3">
        {author.map((cell) =>
          cell.kind === "text" ? (
            <div key={cell.key} className={BLOCK_BODY_TEXT}>
              <Markdown content={cell.text} variant="lesson" />
            </div>
          ) : (
            <CodePrint key={cell.key} code={cell.starter} />
          ),
        )}
      </div>
    );
  }

  const setOutputFor = (key: string) => (o: Output) => setOutputs((prev) => ({ ...prev, [key]: o }));

  const runCells = async (keys: string[]) => {
    if (busy) return;
    setBusy(true);
    cancelled.current = false;
    for (const key of keys) {
      if (cancelled.current) break;
      const cell = cellsRef.current.find((c) => c.key === key);
      if (!cell || cell.kind !== "code") continue;
      setCounts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      const result = await python.run(cell.code, true, setOutputFor(key));
      if (result.status === "done") {
        const n = ++runCount.current;
        setCounts((prev) => ({ ...prev, [key]: n }));
      }
      if (result.status !== "done" || result.failed) break;
    }
    setBusy(false);
  };

  const codeKeys = (list: WorkCell[]) => list.flatMap((c) => (c.kind === "code" ? [c.key] : []));

  /** Shift+Enter: run this cell, then go to the next code cell, as in Jupyter. */
  const runAndAdvance = (key: string) => {
    void runCells([key]);
    const keys = codeKeys(cellsRef.current);
    const next = keys[keys.indexOf(key) + 1];
    if (next) editors.current.get(next)?.focus();
  };

  const stop = () => {
    cancelled.current = true;
    python.stop();
  };

  const startOver = () => {
    if (busy) stop();
    python.reset();
    setCells(author);
    setOutputs({});
    setCounts({});
    runCount.current = 0;
  };

  const addCell = () => {
    const cell = learnerCell();
    setCells((prev) => [...prev, cell]);
    // Focus once the new editor has mounted.
    requestAnimationFrame(() => editors.current.get(cell.key)?.focus());
  };

  const removeCell = (key: string) => setCells((prev) => prev.filter((c) => c.key !== key));

  const setCode = (key: string, code: string) =>
    setCells((prev) => prev.map((c) => (c.key === key && c.kind === "code" ? { ...c, code } : c)));

  const touched =
    Object.keys(outputs).length > 0 ||
    cells.length !== author.length ||
    cells.some((c) => c.kind === "code" && c.code !== c.starter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <button type="button" onClick={stop} className={STOP_BUTTON}>
            <Square className="h-4 w-4" aria-hidden />
            {t("pythonStop")}
          </button>
        ) : (
          <button type="button" onClick={() => void runCells(codeKeys(cells))} className={RUN_BUTTON}>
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
      {cells.map((cell) =>
        cell.kind === "text" ? (
          <div key={cell.key} className={`${BLOCK_BODY_TEXT} ps-14`}>
            <Markdown content={cell.text} variant="lesson" />
          </div>
        ) : (
          <div key={cell.key} className="space-y-2">
            <div className="flex items-start gap-2">
              <div className="flex w-12 shrink-0 flex-col items-center gap-1 pt-1.5">
                <button
                  type="button"
                  onClick={() => void runCells([cell.key])}
                  disabled={busy}
                  aria-label={t("pythonRunCell")}
                  title={t("pythonRunCell")}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-40"
                >
                  {outputs[cell.key]?.state === "running" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden />
                  )}
                </button>
                <span dir="ltr" className="whitespace-pre font-mono text-xs text-slate-400" aria-hidden>
                  [{outputs[cell.key]?.state === "running" ? "*" : (counts[cell.key] ?? " ")}]
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                {cell.locked || cell.origin === null ? (
                  <div className="flex items-center justify-end gap-2 text-xs text-slate-500">
                    {cell.locked ? (
                      <span className="flex items-center gap-1">
                        <Lock className="h-3 w-3" aria-hidden />
                        {t("pythonLocked")}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => removeCell(cell.key)}
                        disabled={busy}
                        aria-label={t("pythonDeleteCell")}
                        title={t("pythonDeleteCell")}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                ) : null}
                <PythonCodeEditor
                  value={cell.code}
                  onChange={(v) => setCode(cell.key, v)}
                  onRun={() => void runCells([cell.key])}
                  onRunAndAdvance={() => runAndAdvance(cell.key)}
                  onFocus={python.warm}
                  label={t("pythonEditor")}
                  readOnly={cell.locked}
                  handle={(h) => {
                    if (h) editors.current.set(cell.key, h);
                    else editors.current.delete(cell.key);
                  }}
                />
              </div>
            </div>
            {outputs[cell.key] ? (
              <div className="ms-14">
                <OutputView
                  output={outputs[cell.key]!}
                  load={python.load}
                  t={t}
                  stoppedText={t("pythonStoppedNotebook")}
                />
              </div>
            ) : null}
          </div>
        ),
      )}
      {cells.length < MAX_NOTEBOOK_CELLS ? (
        <div className="ps-12">
          <button type="button" onClick={addCell} disabled={busy} className={QUIET_BUTTON}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("pythonAddCell")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ExercisePanel({
  tests,
  result,
  checking,
  passed,
  done,
  canSkip,
  onCheck,
  onStop,
  onSkip,
  t,
}: {
  tests: PythonRepl["data"]["tests"];
  result: CheckResult | null;
  checking: boolean;
  passed: boolean;
  done: boolean;
  canSkip: boolean;
  onCheck: () => void;
  onStop: () => void;
  onSkip: () => void;
  t: Text;
}) {
  const ran = result?.status === "done" ? result.tests : null;
  const passedCount = ran?.filter((x) => x.passed).length ?? 0;
  const allPassed = ran !== null && passedCount === ran.length;
  const offerSkip = canSkip && !checking;

  return (
    <div className="space-y-4 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center gap-3">
        {checking ? (
          <button type="button" onClick={onStop} className={STOP_BUTTON}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("pythonChecking")}
          </button>
        ) : (
          <button type="button" onClick={onCheck} className={CHECK_BUTTON}>
            <Check className="h-4 w-4" aria-hidden />
            {t("pythonCheck")}
          </button>
        )}
        {offerSkip ? (
          <button type="button" onClick={onSkip} className={QUIET_BUTTON}>
            {t("pythonSkip")}
          </button>
        ) : null}
      </div>

      <div aria-live="polite" className="space-y-3">
        {ran ? (
          <>
            <p className={`text-ile-small font-semibold ${allPassed ? "text-emerald-700" : "text-slate-800"}`}>
              {allPassed ? t("pythonAllPassed") : t("pythonSomePassed", { passed: passedCount, total: ran.length })}
            </p>
            <ul className="space-y-2">
              {tests.map((test, i) => {
                const r = ran[i];
                if (!r) return null;
                return (
                  <li key={i} className="flex items-start gap-2">
                    {r.passed ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="✓" />
                    ) : (
                      <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-label="✗" />
                    )}
                    <div className="min-w-0">
                      <p className="text-ile-small text-slate-800">{test.name}</p>
                      {!r.passed && r.message ? (
                        <p dir="auto" className="whitespace-pre-wrap break-words font-mono text-xs text-rose-700">
                          {r.message}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : result?.status === "error" ? (
          <div className="space-y-2">
            <p className="text-ile-small font-semibold text-slate-800">{t("pythonCheckError")}</p>
            {result.error ? (
              <pre dir="ltr" className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-left font-mono text-xs text-rose-700">
                {result.error}
              </pre>
            ) : null}
          </div>
        ) : result?.status === "timeout" ? (
          <p className="text-ile-small font-semibold text-slate-800">{t("pythonCheckTimeout")}</p>
        ) : result?.status === "load-failed" ? (
          <p className="text-ile-small text-slate-500">{t("pythonLoadFailed")}</p>
        ) : passed && !result ? (
          <p className="text-ile-small font-semibold text-emerald-700">{t("pythonAllPassed")}</p>
        ) : null}
      </div>

      {offerSkip ? (
        <p className="text-ile-small text-slate-500">{t("pythonSkipNote")}</p>
      ) : !done ? (
        <p className="text-ile-small text-slate-500">{t("pythonPassToContinue")}</p>
      ) : null}
    </div>
  );
}

/** The checks' names, for print: what the code has to do. */
function TestList({ names }: { names: string[] }) {
  return (
    <ul className="list-disc space-y-1 ps-5 text-ile-small text-slate-700">
      {names.map((name, i) => (
        <li key={i}>{name}</li>
      ))}
    </ul>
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
const CHECK_BUTTON =
  "flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2";
const STOP_BUTTON =
  "flex items-center gap-1.5 rounded-lg bg-slate-700 px-4 py-2 text-ile-small font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2";
const QUIET_BUTTON =
  "flex items-center gap-1.5 rounded-lg px-2 py-2 text-ile-small font-semibold text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40";
