/** A problem in a grammar and where it is. */
export interface Diagnostic {
  readonly severity: "error" | "warning";
  readonly message: string;
  /** Counted from 0. */
  readonly offset: number;
  readonly length: number;
  /** Counted from 1. */
  readonly line: number;
  /** Counted from 1. */
  readonly column: number;
}

export class ArborError extends Error {
  override name = "ArborError";
}

/** Raised when a derivation grows past `maxModules`. */
export class LimitError extends ArborError {
  override name = "LimitError";
  readonly iteration: number;
  readonly maxModules: number;

  constructor(iteration: number, maxModules: number) {
    super(`Iteration ${iteration} grows past the limit of ${maxModules} modules.`);
    this.iteration = iteration;
    this.maxModules = maxModules;
  }
}

export class SyntaxProblem extends Error {
  readonly start: number;
  readonly end: number;

  constructor(message: string, start: number, end: number) {
    super(message);
    this.start = start;
    this.end = end;
  }
}
