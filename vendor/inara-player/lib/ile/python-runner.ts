// Copied from inara-next lib/ile/python-runner.ts @ 00692ca5e78b by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
/**
 * Runs learners' Python in their own browser for the `python_repl` block, with Pyodide (CPython
 * compiled to WebAssembly) inside a Web Worker so a long or endless loop never freezes the lesson.
 *
 * Nothing is downloaded until `load()` or the first `run()`. Pyodide itself (about 10 MB) comes
 * from jsDelivr and is cached by the browser after the first visit; packages a learner imports
 * (numpy, pandas, …) are fetched the first time they appear in an `import`.
 *
 * "Stop" can't interrupt Python without cross-origin isolation, which the site doesn't have, so it
 * ends the worker instead: the next run starts a fresh Python, and anything defined earlier is gone.
 */
export const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";

/** Output beyond this many characters in one run is dropped (an endless print loop would otherwise eat memory). */
export const MAX_OUTPUT_CHARS = 100_000;

/** An exercise check still running after this long (once Python and its packages are loaded) is ended. */
export const CHECK_TIMEOUT_MS = 10_000;

export type OutputStream = "stdout" | "stderr";

export type RunResult =
  /** The code ran. `failed` when Python raised (the traceback came through stderr). `value` is the
   * repr of a final expression, only for the notebook's shared session. */
  | { status: "done"; failed: boolean; value: string | null; truncated: boolean }
  /** `stop()` was called, or the worker died, before the code finished. */
  | { status: "stopped" }
  /** Python could not be downloaded or started (offline, blocked CDN, very old browser). */
  | { status: "load-failed" };

/** One test's outcome; `message` is the assert's message or the error the test raised. */
export type TestResult = { passed: boolean; message: string | null };

export type CheckResult =
  /** The learner's code ran: each test's result, in order. */
  | { status: "done"; tests: TestResult[] }
  /** The learner's code raised before any test could run; `error` is the trimmed traceback. */
  | { status: "error"; error: string }
  /** It ran past CHECK_TIMEOUT_MS (an endless loop, most likely) and was ended. */
  | { status: "timeout" }
  | { status: "stopped" }
  | { status: "load-failed" };

// Python side: one shared namespace for a notebook's cells, a fresh one for each editor run, and
// tracebacks trimmed to the learner's own lines (Pyodide's internal frames mean nothing to them).
export const PYTHON_HELPER = `
import builtins, contextlib, io, json, linecache, sys, traceback
from pyodide.code import eval_code_async

_inara_shared = {"__name__": "__main__"}

def _inara_no_input(*args, **kwargs):
    raise RuntimeError(_inara_input_message)

builtins.input = _inara_no_input

def _inara_traceback(error):
    frames = [f for f in traceback.extract_tb(error.__traceback__) if f.filename == "<code>"]
    lines = ["Traceback (most recent call last):\\n", *traceback.format_list(frames)] if frames else []
    lines += traceback.format_exception_only(type(error), error)
    return "".join(lines)

async def _inara_run(src, shared):
    ns = _inara_shared if shared else {"__name__": "__main__"}
    # So an error can quote the line it happened on.
    linecache.cache["<code>"] = (len(src), None, src.splitlines(True), "<code>")
    try:
        result = await eval_code_async(src, ns, filename="<code>")
    except BaseException as error:
        sys.stdout.flush()
        sys.stderr.write(_inara_traceback(error))
        sys.stderr.flush()
        return json.dumps([True, None])
    sys.stdout.flush()
    return json.dumps([False, None if result is None or not shared else repr(result)])

async def _inara_check(cells_json, tests_json):
    # The learner's code from the top, in a fresh session (not the notebook's own), with what it
    # prints kept for the tests as "printed" rather than shown.
    ns = {"__name__": "__main__"}
    printed = io.StringIO()
    for src in json.loads(cells_json):
        linecache.cache["<code>"] = (len(src), None, src.splitlines(True), "<code>")
        try:
            with contextlib.redirect_stdout(printed):
                await eval_code_async(src, ns, filename="<code>")
        except BaseException as error:
            return json.dumps({"error": _inara_traceback(error)})
    results = []
    for src in json.loads(tests_json):
        # Each test gets its own copy of the names, so one test can't change what the next sees.
        test_ns = dict(ns)
        test_ns["printed"] = printed.getvalue()
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                await eval_code_async(src, test_ns, filename="<test>")
            results.append({"passed": True, "message": None})
        except AssertionError as error:
            results.append({"passed": False, "message": str(error) or None})
        except BaseException as error:
            results.append({"passed": False, "message": "".join(traceback.format_exception_only(type(error), error)).strip()})
    return json.dumps({"tests": results})

def _inara_reset():
    _inara_shared.clear()
    _inara_shared["__name__"] = "__main__"
`;

// Plain JS (not bundled), run from a blob: URL as a module worker that imports Pyodide's ES module from the CDN
// (Pyodide 314's classic pyodide.js won't load through importScripts).
const WORKER_SOURCE = `
const INDEX = ${JSON.stringify(PYODIDE_INDEX_URL)};
const HELPER = ${JSON.stringify(PYTHON_HELPER)};
const MAX = ${MAX_OUTPUT_CHARS};
let current = null;
let sent = 0;
let truncated = false;
const decoders = {};
function writer(stream) {
  return { write(buf) {
    if (current === null) return buf.length;
    const text = decoders[stream].decode(buf, { stream: true });
    if (sent >= MAX) { truncated = true; return buf.length; }
    const room = MAX - sent;
    const part = text.length > room ? text.slice(0, room) : text;
    if (part.length < text.length) truncated = true;
    sent += part.length;
    if (part) postMessage({ type: "output", id: current, stream, text: part });
    return buf.length;
  } };
}
let pyodide;
let runFn;
let checkFn;
const ready = (async () => {
  const { loadPyodide } = await import(INDEX + "pyodide.mjs");
  const py = await loadPyodide({ indexURL: INDEX });
  py.setStdout(writer("stdout"));
  py.setStderr(writer("stderr"));
  py.setStdin({ error: true });
  return py;
})();
let queue = Promise.resolve();
self.onmessage = (event) => { queue = queue.then(() => handle(event.data)); };
async function handle(msg) {
  try { pyodide = await ready; } catch (error) {
    if (msg.id !== undefined) postMessage({ type: "load-failed", id: msg.id, message: String(error) });
    return;
  }
  if (msg.type === "init") {
    try {
      pyodide.globals.set("_inara_input_message", msg.inputMessage);
      await pyodide.runPythonAsync(HELPER);
      runFn = pyodide.globals.get("_inara_run");
      checkFn = pyodide.globals.get("_inara_check");
    } catch (error) {
      postMessage({ type: "load-failed", id: msg.id, message: String(error) });
      return;
    }
    postMessage({ type: "ready" });
    return;
  }
  if (msg.type === "reset") { pyodide.globals.get("_inara_reset")(); return; }
  if (msg.type === "check") {
    try { await pyodide.loadPackagesFromImports(msg.cells.concat(msg.tests).join("\\n"), { messageCallback() {}, errorCallback() {} }); } catch (e) {}
    postMessage({ type: "checking", id: msg.id });
    let result;
    try { result = JSON.parse(await checkFn(JSON.stringify(msg.cells), JSON.stringify(msg.tests))); }
    catch (error) { result = { error: String(error) }; }
    postMessage({ type: "checked", id: msg.id, result });
    return;
  }
  if (msg.type !== "run") return;
  current = msg.id; sent = 0; truncated = false;
  decoders.stdout = new TextDecoder(); decoders.stderr = new TextDecoder();
  try { await pyodide.loadPackagesFromImports(msg.code, { messageCallback() {}, errorCallback() {} }); } catch (e) {}
  let failed = true, value = null;
  try {
    const [f, v] = JSON.parse(await runFn(msg.code, msg.shared));
    failed = f; value = v;
  } catch (error) {
    postMessage({ type: "output", id: current, stream: "stderr", text: String(error) });
  }
  postMessage({ type: "done", id: current, failed, value, truncated });
  current = null;
}
`;

type Pending = {
  resolve: (result: RunResult) => void;
  onOutput: (stream: OutputStream, text: string) => void;
};

type PendingCheck = { resolve: (result: CheckResult) => void; timer: ReturnType<typeof setTimeout> | null };

type WorkerMessage =
  | { type: "ready" }
  | { type: "load-failed"; id?: number; message: string }
  | { type: "output"; id: number; stream: OutputStream; text: string }
  | { type: "done"; id: number; failed: boolean; value: string | null; truncated: boolean }
  | { type: "checking"; id: number }
  | { type: "checked"; id: number; result: { tests?: TestResult[]; error?: string } };

/** One Python per block. Create it on the client only; call `dispose()` on unmount. */
export class PythonRunner {
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private loading: Promise<boolean> | null = null;
  private resolveLoading: ((ok: boolean) => void) | null = null;
  /** Bumped by every stop, so a run still waiting for Python to load knows it was stopped. */
  private generation = 0;
  private pending = new Map<number, Pending>();
  private checks = new Map<number, PendingCheck>();
  private nextId = 1;

  /** `inputMessage` is the error a learner sees if their code calls input(), which can't work here. */
  constructor(private readonly inputMessage: string) {}

  /** Starts downloading Python; resolves true once it can run code, false if it can't load. Safe to call repeatedly. */
  load(): Promise<boolean> {
    if (this.loading) return this.loading;
    const source = new Blob([WORKER_SOURCE], { type: "text/javascript" });
    this.workerUrl = URL.createObjectURL(source);
    const worker = new Worker(this.workerUrl, { type: "module" });
    this.worker = worker;
    this.loading = new Promise<boolean>((resolve) => {
      this.resolveLoading = resolve;
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const msg = event.data;
        if (msg.type === "ready") return resolve(true);
        if (msg.type === "load-failed") {
          resolve(false);
          this.settle(msg.id, { status: "load-failed" });
          if (msg.id !== undefined) this.settleCheck(msg.id, { status: "load-failed" });
          return;
        }
        if (msg.type === "output") return this.pending.get(msg.id)?.onOutput(msg.stream, msg.text);
        if (msg.type === "done") {
          this.settle(msg.id, { status: "done", failed: msg.failed, value: msg.value, truncated: msg.truncated });
        }
        if (msg.type === "checking") return this.startCheckTimer(msg.id);
        if (msg.type === "checked") {
          const { tests, error } = msg.result;
          this.settleCheck(msg.id, error !== undefined || !tests ? { status: "error", error: error ?? "" } : { status: "done", tests });
        }
      };
      worker.onerror = () => {
        resolve(false);
        this.failAll({ status: "load-failed" });
        this.failChecks({ status: "load-failed" });
      };
    });
    // A failed load is ended, so the next call tries again from scratch.
    this.loading = this.loading.then((ok) => {
      if (!ok && this.worker === worker) this.teardown();
      return ok;
    });
    worker.postMessage({ type: "init", id: 0, inputMessage: this.inputMessage });
    return this.loading;
  }

  /**
   * Runs `code`. With `shared`, it runs in the session every notebook cell shares (variables carry
   * over, and a final expression's value comes back); otherwise in a fresh namespace each time.
   */
  async run(code: string, { shared, onOutput }: { shared: boolean; onOutput: Pending["onOutput"] }): Promise<RunResult> {
    const generation = this.generation;
    if (!(await this.load())) return generation === this.generation ? { status: "load-failed" } : { status: "stopped" };
    const id = this.nextId++;
    return new Promise<RunResult>((resolve) => {
      this.pending.set(id, { resolve, onOutput });
      this.worker?.postMessage({ type: "run", id, code, shared });
    });
  }

  /**
   * Runs `cells` from the top in a fresh session, then each of `tests` (see the exercise's schema).
   * A check that runs longer than CHECK_TIMEOUT_MS ends the worker, so the notebook's own session
   * starts again from nothing too.
   */
  async check(cells: string[], tests: string[]): Promise<CheckResult> {
    const generation = this.generation;
    if (!(await this.load())) return generation === this.generation ? { status: "load-failed" } : { status: "stopped" };
    const id = this.nextId++;
    return new Promise<CheckResult>((resolve) => {
      this.checks.set(id, { resolve, timer: null });
      this.worker?.postMessage({ type: "check", id, cells, tests });
    });
  }

  /** The clock starts once packages are loaded: a first numpy download is not an endless loop. */
  private startCheckTimer(id: number) {
    const entry = this.checks.get(id);
    if (!entry) return;
    entry.timer = setTimeout(() => {
      this.settleCheck(id, { status: "timeout" });
      this.dispose();
    }, CHECK_TIMEOUT_MS);
  }

  private settleCheck(id: number, result: CheckResult) {
    const entry = this.checks.get(id);
    if (!entry) return;
    this.checks.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    entry.resolve(result);
  }

  /** Forgets every variable in the notebook's shared session. */
  reset(): void {
    this.worker?.postMessage({ type: "reset" });
  }

  /** Ends whatever is running by ending the worker; the next run starts a fresh Python. */
  stop(): void {
    this.dispose();
  }

  dispose(): void {
    this.generation++;
    // Release anyone still waiting for Python to finish loading.
    this.resolveLoading?.(false);
    this.teardown();
    this.failAll({ status: "stopped" });
    this.failChecks({ status: "stopped" });
  }

  private teardown() {
    this.worker?.terminate();
    if (this.workerUrl) URL.revokeObjectURL(this.workerUrl);
    this.worker = null;
    this.workerUrl = null;
    this.loading = null;
    this.resolveLoading = null;
  }

  private settle(id: number | undefined, result: RunResult) {
    if (id === undefined) return;
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    entry.resolve(result);
  }

  private failChecks(result: CheckResult) {
    for (const id of [...this.checks.keys()]) this.settleCheck(id, result);
  }

  private failAll(result: RunResult) {
    const entries = [...this.pending.values()];
    this.pending.clear();
    for (const entry of entries) entry.resolve(result);
  }
}
