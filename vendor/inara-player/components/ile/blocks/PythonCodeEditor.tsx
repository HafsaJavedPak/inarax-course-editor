"use client";

// Copied from inara-next components/ile/blocks/PythonCodeEditor.tsx @ b07634b4d27c by scripts/sync-inara-player.mjs.
// Don't edit: re-run the script to update.
// @ts-nocheck
import { useEffect, useLayoutEffect, useRef } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, drawSelection, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { bracketMatching, defaultHighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { python } from "@codemirror/lang-python";

const theme = EditorView.theme({
  "&": { fontSize: "14px", backgroundColor: "#f8fafc", borderRadius: "0.75rem", maxHeight: "28rem" },
  "&.cm-focused": { outline: "2px solid #c7d2fe" },
  ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { padding: "12px 0" },
  ".cm-gutters": { backgroundColor: "transparent", border: "none", color: "#94a3b8", borderRadius: "0.75rem 0 0 0.75rem" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 10px" },
});

/**
 * A small CodeMirror editor for Python. `value` is followed when it changes from outside (Reset),
 * otherwise the editor owns the text and reports edits through `onChange`. Shift+Enter or
 * Ctrl/Cmd+Enter calls `onRun`; the first focus calls `onFocus` (used to start loading Python).
 */
export default function PythonCodeEditor({
  value,
  onChange,
  onRun,
  onFocus,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  onFocus?: () => void;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // Latest callbacks, so the editor is built once and never goes stale.
  const callbacks = useRef({ onChange, onRun, onFocus });
  useLayoutEffect(() => {
    callbacks.current = { onChange, onRun, onFocus };
  });

  useEffect(() => {
    if (!host.current) return;
    const run = () => {
      callbacks.current.onRun();
      return true;
    };
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          python(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          EditorView.lineWrapping,
          keymap.of([{ key: "Shift-Enter", run }, { key: "Mod-Enter", run }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange(update.state.doc.toString());
          }),
          EditorView.domEventHandlers({ focus: () => void callbacks.current.onFocus?.() }),
          EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "false", autocapitalize: "off", autocorrect: "off" }),
          theme,
        ],
      }),
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
    // Built once per mount; later `value` changes are applied below.
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const current = editor.state.doc.toString();
    if (current !== value) editor.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }, [value]);

  return <div ref={host} dir="ltr" className="min-w-0 text-left" />;
}
