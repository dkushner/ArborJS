import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching, syntaxHighlighting } from "@codemirror/language";
import { lintGutter, lintKeymap, setDiagnostics } from "@codemirror/lint";
import { EditorState } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import type { Diagnostic } from "arborjs";
import { grammarColors, grammarLanguage } from "./language.ts";
import { MAX_GRAMMAR_LENGTH } from "./settings.ts";

export interface EditorEvents {
  readonly onEdit: (grammar: string) => void;
  readonly onFull: () => void;
}

export class Editor {
  readonly #view: EditorView;
  #isLoading = false;

  constructor(parent: HTMLElement, { onEdit, onFull }: EditorEvents) {
    this.#view = new EditorView({
      parent,
      extensions: [
        lineNumbers(),
        lintGutter(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        bracketMatching(),
        grammarLanguage,
        syntaxHighlighting(grammarColors),
        EditorView.lineWrapping,
        EditorView.theme({
          [`&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground,
            .cm-selectionBackground`]: {
            background: "color-mix(in srgb, var(--accent) 28%, transparent)",
          },
        }),
        EditorView.contentAttributes.of({ "aria-label": "Grammar" }),
        // Tab keeps moving the focus, so the keyboard cannot get stuck here.
        keymap.of([...defaultKeymap, ...historyKeymap, ...lintKeymap]),
        EditorState.changeFilter.of(({ newDoc, startState }) => {
          const fits = newDoc.length <= MAX_GRAMMAR_LENGTH || newDoc.length < startState.doc.length;
          if (!fits) onFull();
          return fits;
        }),
        EditorView.updateListener.of(({ docChanged }) => {
          if (docChanged && !this.#isLoading) onEdit(this.text);
        }),
      ],
    });
  }

  get text(): string {
    return this.#view.state.doc.toString();
  }

  /** Can be undone like any other edit. */
  load(text: string): void {
    this.#isLoading = true;
    this.#view.dispatch({
      changes: { from: 0, to: this.#view.state.doc.length, insert: text },
      selection: { anchor: 0 },
      scrollIntoView: true,
    });
    this.#isLoading = false;
  }

  mark(diagnostics: readonly Diagnostic[]): void {
    const end = this.#view.state.doc.length;
    const marks = diagnostics.map(({ severity, message, offset, length }) => ({
      severity,
      message,
      from: Math.min(offset, end),
      to: Math.min(offset + length, end),
    }));
    this.#view.dispatch(setDiagnostics(this.#view.state, marks));
  }

  goTo({ offset, length }: Diagnostic): void {
    const end = this.#view.state.doc.length;
    this.#view.dispatch({
      selection: { anchor: Math.min(offset, end), head: Math.min(offset + length, end) },
      scrollIntoView: true,
    });
    this.#view.focus();
  }
}
