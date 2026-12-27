import { SyntaxProblem } from "./errors.ts";

const SPACE = /\s/;
const IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]*/y;

export class Cursor {
  readonly text: string;
  readonly end: number;
  position: number;

  constructor(text: string, start = 0, end: number = text.length) {
    this.text = text;
    this.position = start;
    this.end = end;
  }

  skipSpace(): void {
    while (this.position < this.end && SPACE.test(this.text.charAt(this.position))) {
      this.position++;
    }
  }

  atEnd(): boolean {
    this.skipSpace();
    return this.position >= this.end;
  }

  sees(token: string): boolean {
    this.skipSpace();
    return this.position + token.length <= this.end && this.text.startsWith(token, this.position);
  }

  take(token: string): boolean {
    if (!this.sees(token)) return false;
    this.position += token.length;
    return true;
  }

  expect(token: string, context: string): void {
    if (!this.take(token)) this.fail(`Expected "${token}" ${context}, but found ${this.found()}.`);
  }

  /** Takes text that matches a sticky pattern. */
  match(pattern: RegExp): string | undefined {
    this.skipSpace();
    pattern.lastIndex = this.position;
    const matched = pattern.exec(this.text)?.[0];
    if (matched === undefined || this.position + matched.length > this.end) return undefined;
    this.position += matched.length;
    return matched;
  }

  identifier(what: string): string {
    return this.match(IDENTIFIER) ?? this.fail(`Expected ${what}, but found ${this.found()}.`);
  }

  found(): string {
    return this.atEnd() ? "the end" : `"${this.peek()}"`;
  }

  peek(): string {
    const code = this.text.codePointAt(this.position);
    return code === undefined ? "" : String.fromCodePoint(code);
  }

  fail(message: string, start: number = this.position): never {
    const end = Math.max(this.position, Math.min(start + 1, this.end));
    throw new SyntaxProblem(message, start, end);
  }
}
