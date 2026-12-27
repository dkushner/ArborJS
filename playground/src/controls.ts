import { create, find } from "./dom.ts";
import type { ConstantInfo } from "./grow.ts";
import { type SliderRange, sliderRange, tidy } from "./ranges.ts";
import {
  BRANCH_BRUSHES,
  type BranchBrush,
  clamp,
  guessLook,
  LIMITS,
  MAX_COLORS,
  MODULE_BRUSHES,
  type ModuleBrush,
  type ModuleLook,
  type Project,
} from "./settings.ts";

type Change = (changes: Partial<Project>) => void;

const BRANCH_NAMES: Readonly<Record<BranchBrush, string>> = {
  tube: "Tubes",
  ribbon: "Ribbons",
  line: "Lines",
};

const MODULE_NAMES: Readonly<Record<ModuleBrush, string>> = {
  none: "Not drawn",
  branch: "Branch",
  leaf: "Leaf",
  sphere: "Sphere",
  box: "Box",
};

const NUMBERS = [
  { name: "iterations", label: "Iterations", range: { min: 0, max: 15, step: 1 } },
  { name: "angle", label: "Angle", range: { min: 0, max: 180, step: 0.5 } },
  { name: "step", label: "Step", range: { min: 0.1, max: 5, step: 0.1 } },
  { name: "width", label: "Width", range: { min: 0, max: 2, step: 0.01 } },
] as const;

/** The three settings tabs. */
export class Controls {
  readonly #change: Change;
  readonly #growth = find("panel-growth", HTMLDivElement);
  readonly #constants = find("panel-constants", HTMLDivElement);
  readonly #look = find("panel-look", HTMLDivElement);
  #project: Project;
  #infos: readonly ConstantInfo[] = [];
  #modules: readonly string[] = [];

  constructor(project: Project, change: Change) {
    this.#project = project;
    this.#change = (changes) => {
      this.#project = { ...this.#project, ...changes };
      change(changes);
    };
    setUpTabs(["growth", "constants", "look"]);
    this.load(project);
  }

  load(project: Project): void {
    this.#project = project;
    this.#showGrowth();
    this.#showConstants();
    this.#showLook();
  }

  /** Keeps the fields, and so the focus, when nothing changed. */
  describe(infos: readonly ConstantInfo[], modules: readonly string[], project: Project): void {
    this.#project = project;
    if (JSON.stringify(infos) !== JSON.stringify(this.#infos)) {
      this.#infos = infos;
      this.#showConstants();
    }
    if (modules.join() !== this.#modules.join()) {
      this.#modules = modules;
      this.#showLook();
    }
  }

  #showGrowth(): void {
    const fields = NUMBERS.map(({ name, label, range }) =>
      numberField({
        label,
        range,
        limits: LIMITS[name],
        isWhole: name === "iterations",
        value: this.#project[name],
        onChange: (value) => this.#change({ [name]: value }),
      }),
    );
    this.#growth.replaceChildren(...fields, this.#seedField());
  }

  #seedField(): HTMLElement {
    const { max } = LIMITS.seed;
    const input = numberInput({
      label: "Seed",
      limits: LIMITS.seed,
      isWhole: true,
      value: this.#project.seed,
      onChange: (seed) => this.#change({ seed }),
    });
    const button = create("button", {
      type: "button",
      className: "new-seed",
      textContent: "New seed",
    });
    button.addEventListener("click", () => {
      const seed = Math.floor(Math.random() * (max + 1));
      input.value = String(seed);
      this.#change({ seed });
    });
    return create("div", { className: "field" }, caption("Seed"), button, input);
  }

  #showConstants(): void {
    const fields = this.#infos.map((info) => this.#constantField(info));
    const hint = "Add a line such as const size = 2 to the grammar to get a slider here.";
    if (fields.length === 0) fields.push(create("p", { className: "hint", textContent: hint }));
    this.#constants.replaceChildren(...fields);
  }

  #constantField({ name, value, isDerived }: ConstantInfo): HTMLElement {
    if (isDerived) {
      const text = "Follows the other constants";
      const note = create("span", { className: "hint", textContent: text });
      return create("div", { className: "field" }, caption(name), note);
    }
    return numberField({
      label: name,
      range: sliderRange(value),
      limits: LIMITS.constant,
      value: this.#project.constants.get(name) ?? value,
      onChange: (next) => {
        const constants = new Map(this.#project.constants);
        if (next === value) constants.delete(name);
        else constants.set(name, next);
        this.#change({ constants });
      },
    });
  }

  #showLook(): void {
    const brush = select("Branches", BRANCH_BRUSHES, BRANCH_NAMES, this.#project.brush);
    brush.addEventListener("change", () => this.#change({ brush: brush.value as BranchBrush }));
    this.#look.replaceChildren(
      create("div", { className: "field" }, caption("Branches"), brush),
      this.#paletteField(),
      ...this.#modules.map((name) => this.#moduleField(name)),
    );
  }

  #paletteField(): HTMLElement {
    const { palette } = this.#project;
    const setPalette = (colors: readonly string[]): void => {
      this.#change({ palette: colors });
      this.#showLook();
    };
    const colors = palette.map((color, i) =>
      colorInput(`Color ${i}`, color, (value) => {
        this.#change({ palette: this.#project.palette.with(i, value) });
      }),
    );
    const add = create("button", {
      type: "button",
      textContent: "Add",
      ariaLabel: "Add a color",
      disabled: palette.length >= MAX_COLORS,
    });
    add.addEventListener("click", () => {
      setPalette([...palette, palette.at(-1) as string]);
      this.#look.querySelector<HTMLElement>(".swatches input:last-of-type")?.focus();
    });
    const remove = create("button", {
      type: "button",
      textContent: "Remove",
      ariaLabel: "Remove the last color",
      disabled: palette.length <= 1,
    });
    remove.addEventListener("click", () => {
      setPalette(this.#project.palette.slice(0, -1));
      this.#look.querySelector<HTMLElement>(".swatches input:last-of-type")?.focus();
    });
    return create(
      "div",
      { className: "field" },
      caption("Palette"),
      create("div", { className: "swatches" }, ...colors, add, remove),
    );
  }

  #moduleField(name: string): HTMLElement {
    const look = this.#project.modules.get(name) ?? guessLook(name);
    const hasColor = ({ brush }: ModuleLook): boolean => brush !== "none" && brush !== "branch";
    const setLook = (changes: Partial<ModuleLook>): void => {
      const current = this.#project.modules.get(name) ?? look;
      const next = { ...current, ...changes };
      color.hidden = !hasColor(next);
      this.#change({ modules: new Map(this.#project.modules).set(name, next) });
    };
    const color = colorInput(`Color of ${name}`, look.color, (value) => setLook({ color: value }));
    color.hidden = !hasColor(look);
    const brush = select(`Brush of ${name}`, MODULE_BRUSHES, MODULE_NAMES, look.brush);
    brush.addEventListener("change", () => setLook({ brush: brush.value as ModuleBrush }));
    return create("div", { className: "field" }, caption(name), brush, color);
  }
}

function setUpTabs(names: readonly string[]): void {
  const tabs = names.map((name) => find(`tab-${name}`, HTMLButtonElement));
  const panels = names.map((name) => find(`panel-${name}`, HTMLDivElement));
  const choose = (chosen: number): void => {
    for (const [i, tab] of tabs.entries()) {
      tab.ariaSelected = String(i === chosen);
      tab.tabIndex = i === chosen ? 0 : -1;
      (panels[i] as HTMLElement).hidden = i !== chosen;
    }
  };
  for (const [i, tab] of tabs.entries()) {
    tab.addEventListener("click", () => choose(i));
    tab.addEventListener("keydown", ({ key }) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[key];
      if (!move) return;
      const next = (i + move + tabs.length) % tabs.length;
      choose(next);
      tabs[next]?.focus();
    });
  }
  choose(0);
}

interface NumberOptions {
  readonly label: string;
  readonly limits: { readonly min: number; readonly max: number };
  readonly isWhole?: boolean;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

function numberInput({ label, limits, isWhole, value, onChange }: NumberOptions): HTMLInputElement {
  const input = create("input", {
    type: "number",
    ariaLabel: label,
    min: String(limits.min),
    max: String(limits.max),
    step: isWhole ? "1" : "any",
    value: String(tidy(value)),
  });
  let last = value;
  input.addEventListener("input", () => {
    if (!Number.isFinite(input.valueAsNumber)) return;
    const next = clamp(input.valueAsNumber, limits);
    last = isWhole ? Math.round(next) : next;
    onChange(last);
  });
  input.addEventListener("change", () => {
    input.value = String(tidy(last));
  });
  return input;
}

function numberField(options: NumberOptions & { readonly range: SliderRange }): HTMLElement {
  const { label, range, value, onChange } = options;
  const slider = create("input", {
    type: "range",
    ariaLabel: `${label} slider`,
    min: String(range.min),
    max: String(range.max),
    step: String(range.step),
    value: String(value),
  });
  const input = numberInput({
    ...options,
    onChange: (next) => {
      slider.value = String(next);
      onChange(next);
    },
  });
  slider.addEventListener("input", () => {
    const next = tidy(slider.valueAsNumber);
    input.value = String(next);
    onChange(next);
  });
  return create("div", { className: "field" }, caption(label), slider, input);
}

function caption(text: string): HTMLElement {
  return create("span", { className: "caption", textContent: text, title: text });
}

function select<Name extends string>(
  label: string,
  names: readonly Name[],
  texts: Readonly<Record<Name, string>>,
  value: Name,
): HTMLSelectElement {
  const options = names.map((name) => create("option", { value: name, textContent: texts[name] }));
  const element = create("select", { ariaLabel: label }, ...options);
  element.value = value;
  return element;
}

function colorInput(
  label: string,
  value: string,
  onChange: (value: string) => void,
): HTMLInputElement {
  const input = create("input", { type: "color", ariaLabel: label, title: label, value });
  input.addEventListener("input", () => onChange(input.value));
  return input;
}
