export interface SliderRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Picks a range around the value that the grammar gives to a constant. */
export function sliderRange(value: number): SliderRange {
  if (value === 0) return { min: -1, max: 1, step: 0.01 };
  const size = Math.abs(value);
  const end = size < 1 && size * 2 > 1 ? 1 : tidy(size * 2);
  const decimals = Math.min(6, String(size).split(".")[1]?.length ?? 0);
  const step = Math.min(10 ** (Math.floor(Math.log10(end)) - 2), 10 ** -decimals);
  return { min: value < 0 ? -end : 0, max: value < 0 ? 0 : end, step: tidy(step) };
}

/** Hides rounding errors such as 0.30000000000000004. */
export function tidy(value: number): number {
  return Number(value.toPrecision(6));
}
