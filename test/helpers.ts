import { type DeriveOptions, formatModules, type LSystem, parse } from "arborjs";

export function load(source: string): LSystem {
  const { system, diagnostics } = parse(source);
  if (!system) throw new Error(diagnostics.map(({ message }) => message).join("\n"));
  return system;
}

export function history(system: LSystem, options: DeriveOptions): string[] {
  return [...system.steps(options)].map(({ modules }) => formatModules(modules));
}

export function grow(source: string, iterations: number): string[] {
  return history(load(source), { iterations });
}
