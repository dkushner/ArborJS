import { HighlightStyle, StreamLanguage, type StringStream } from "@codemirror/language";
import { tags } from "@lezer/highlight";

interface State {
  part: "symbols" | "expression" | "declaration";
  depth: number;
  modules: readonly string[];
}

const KEYWORD = /^(?:axiom|const|module|ignore)\b/;

function readToken(stream: StringStream, state: State): string | null {
  if (stream.sol() && !/\s/.test(stream.peek() ?? " ")) {
    state.part = "symbols";
    state.depth = 0;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    const keyword = stream.match(KEYWORD);
    if (keyword) {
      const [word] = keyword as RegExpMatchArray;
      if (word === "const") state.part = "expression";
      if (word === "module") state.part = "declaration";
      return "keyword";
    }
  }
  if (stream.eatSpace()) return null;
  if (stream.match("->")) {
    state.part = "symbols";
    return "definitionOperator";
  }
  if (state.part === "declaration" && state.depth === 0) {
    const name = stream.match(/^\w+/) as RegExpMatchArray | null;
    if (name) {
      state.modules = [...state.modules, name[0]].sort((a, b) => b.length - a.length);
      return "typeName";
    }
  }

  const character = stream.peek();
  if (character === "(" || character === ")") {
    stream.next();
    state.depth = Math.max(0, state.depth + (character === "(" ? 1 : -1));
    return "paren";
  }
  if (state.part === "symbols" && state.depth === 0) return readSymbol(stream, state);
  if (stream.match(/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i)) return "number";
  if (stream.match(/^[a-z_]\w*(?=\s*\()/i)) return "macroName";
  if (stream.match(/^[a-z_]\w*/i)) return "variableName";
  stream.next();
  return "operator";
}

function readSymbol(stream: StringStream, state: State): string | null {
  if (state.modules.some((name) => stream.match(name))) return "typeName";
  const character = stream.next() ?? "";
  if (character === ":") {
    state.part = "expression";
    return "definitionOperator";
  }
  if ("<>".includes(character)) return "definitionOperator";
  if ("[]{}".includes(character)) return "bracket";
  return /\w/.test(character) ? "propertyName" : "operator";
}

export const grammarLanguage = StreamLanguage.define<State>({
  name: "l-system",
  startState: () => ({ part: "symbols", depth: 0, modules: [] }),
  copyState: (state) => ({ ...state }),
  token: readToken,
  languageData: { commentTokens: { line: "//" } },
});

const color = (name: string): string => `var(--code-${name})`;

export const grammarColors = HighlightStyle.define([
  { tag: tags.comment, color: color("comment"), fontStyle: "italic" },
  { tag: tags.keyword, color: color("keyword"), fontWeight: "600" },
  { tag: tags.definitionOperator, color: color("keyword"), fontWeight: "600" },
  { tag: tags.typeName, color: color("module") },
  { tag: tags.number, color: color("number") },
  { tag: tags.macroName, color: color("module") },
  { tag: tags.variableName, color: color("variable") },
  { tag: tags.propertyName, color: color("symbol"), fontWeight: "600" },
  { tag: [tags.operator, tags.paren], color: color("operator") },
  { tag: tags.bracket, color: color("keyword") },
]);
