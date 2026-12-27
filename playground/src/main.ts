import type { Diagnostic } from "arborjs";
import { Controls } from "./controls.ts";
import { create, find } from "./dom.ts";
import { Editor } from "./editor.ts";
import { type ConstantInfo, type GrowMessage, MAX_MODULES } from "./grow.ts";
import { GrowClient } from "./grow-client.ts";
import { decodeLink, encodeLink, LinkError } from "./link.ts";
import { PRESETS, type Preset } from "./presets.ts";
import { type Bounds, unpackScene } from "./scene-data.ts";
import { MAX_GRAMMAR_LENGTH, type Project, writeProject } from "./settings.ts";
import { View } from "./view.ts";

const TYPING_DELAY = 250;
const LINK_DELAY = 400;
const PLAY_DELAY = 500;
const TOAST_TIME = 6000;
/** Smaller changes in size leave the camera where it is. */
const REFIT_FACTOR = 1.8;

const page = {
  view: find("view", HTMLElement),
  stage: find("stage", HTMLDivElement),
  note: find("note", HTMLParagraphElement),
  progress: find("progress-text", HTMLSpanElement),
  play: find("play", HTMLButtonElement),
  scrubber: find("scrubber", HTMLInputElement),
  readout: find("readout", HTMLOutputElement),
  preset: find("preset", HTMLSelectElement),
  problems: find("problems", HTMLUListElement),
  toast: find("toast", HTMLDivElement),
};

const [firstPreset] = PRESETS as readonly [Preset, ...Preset[]];
let project = firstPreset.project;
let shownIteration = project.iterations;
let requestId = 0;
let growTimer: ReturnType<typeof setTimeout> | undefined;
let linkTimer: ReturnType<typeof setTimeout> | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let playTimer: ReturnType<typeof setTimeout> | undefined;
let isPlaying = false;
let isNewPlant = true;
let fittedSize = 0;
let linkCount = 0;
let grammarConstants = new Map<string, number>();

const view = createView();
const editor = new Editor(find("editor", HTMLDivElement), {
  onEdit: (grammar) => change({ grammar }, TYPING_DELAY),
  onFull: () => showToast(`A grammar can have up to ${format(MAX_GRAMMAR_LENGTH)} characters.`),
});
const controls = new Controls(project, change);
const client = new GrowClient(
  () => new Worker(new URL("./grow.worker.ts", import.meta.url), { type: "module" }),
  receive,
);

function createView(): View | undefined {
  try {
    return new View(page.stage);
  } catch {
    page.stage.classList.add("is-missing");
    page.stage.prepend(
      create("p", {
        className: "missing",
        textContent:
          "The 3D view needs WebGL, which this browser does not offer or has turned off.",
      }),
    );
    return undefined;
  }
}

function change(changes: Partial<Project>, delay = 0): void {
  stopPlaying();
  project = { ...project, ...changes };
  if (changes.iterations !== undefined || shownIteration > project.iterations) {
    shownIteration = project.iterations;
  }
  showPreset();
  scheduleLink();
  scheduleGrowth(delay);
}

function load(next: Project): void {
  stopPlaying();
  editor.load(next.grammar);
  // The editor turns every kind of line break into the same one.
  project = { ...next, grammar: editor.text };
  shownIteration = project.iterations;
  isNewPlant = true;
  grammarConstants = new Map();
  controls.load(project);
  showPreset();
  scheduleGrowth(0);
}

function scheduleGrowth(delay: number): void {
  page.view.ariaBusy = "true";
  page.scrubber.max = String(project.iterations);
  page.scrubber.value = String(shownIteration);
  clearTimeout(growTimer);
  growTimer = setTimeout(() => {
    page.progress.textContent = "Growing";
    client.request({ id: ++requestId, project, iteration: shownIteration });
  }, delay);
}

function receive(message: GrowMessage): void {
  if (message.id !== requestId) return;
  if (message.type === "parsed") {
    showProblems(message.diagnostics);
    if (message.constants.length > 0 || message.diagnostics.length === 0) {
      dropOutdatedConstants(message.constants);
      controls.describe(message.constants, message.modules, project);
    }
    return;
  }
  if (message.type === "progress") {
    page.progress.textContent = `Growing iteration ${message.iteration}`;
    return;
  }
  if (message.type === "failed") {
    const isWorthReading = message.reason !== "grammar";
    showNote(`${isWorthReading ? `${message.message} ` : ""}This is the last plant that worked.`);
    page.stage.classList.add("is-stale");
    stopPlaying();
  } else {
    showPlant(message);
  }
  page.view.ariaBusy = "false";
}

/** A slider would otherwise hide a new value that is typed into the grammar. */
function dropOutdatedConstants(infos: readonly ConstantInfo[]): void {
  const constants = new Map(project.constants);
  for (const { name, value } of infos) {
    const before = grammarConstants.get(name);
    if (before !== undefined && before !== value) constants.delete(name);
  }
  grammarConstants = new Map(infos.map(({ name, value }) => [name, value]));
  if (constants.size < project.constants.size) change({ constants });
}

function showPlant(message: Extract<GrowMessage, { type: "grown" }>): void {
  const { iteration, isLimited, symbols, bounds, parts } = message;
  page.stage.classList.remove("is-stale");
  view?.show(unpackScene(parts), bounds);
  if (bounds) fitIfNeeded(bounds);
  view?.render();
  page.readout.textContent = `Iteration ${iteration}, ${format(symbols)} symbols`;
  if (isLimited) {
    const limit = `${format(MAX_MODULES)} symbols`;
    showNote(`Stopped at iteration ${iteration}. The next one has more than ${limit}.`);
  } else {
    showNote(bounds ? "" : "Nothing to draw yet. F draws a line.");
  }
  if (isPlaying) scheduleNextStep(isLimited);
}

function fitIfNeeded({ min, max }: Bounds): void {
  if (isPlaying || shownIteration < project.iterations) return;
  const size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const factor = size / fittedSize;
  if (!isNewPlant && factor < REFIT_FACTOR && factor > 1 / REFIT_FACTOR) return;
  view?.fit(isNewPlant ? "best" : "current");
  isNewPlant = false;
  fittedSize = size;
}

function showProblems(diagnostics: readonly Diagnostic[]): void {
  editor.mark(diagnostics);
  page.problems.replaceChildren(
    ...diagnostics.map((diagnostic) => {
      const { severity, line, message } = diagnostic;
      const button = create(
        "button",
        { type: "button", className: `problem ${severity}` },
        create("strong", { textContent: `Line ${line}` }),
        message,
      );
      button.addEventListener("click", () => editor.goTo(diagnostic));
      return create("li", {}, button);
    }),
  );
}

function showNote(text: string): void {
  page.note.textContent = text;
}

function showToast(text: string): void {
  page.toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    page.toast.textContent = "";
  }, TOAST_TIME);
}

function showPreset(): void {
  const text = JSON.stringify(writeProject(project));
  const index = PRESETS.findIndex(
    (preset) => JSON.stringify(writeProject(preset.project)) === text,
  );
  page.preset.value = String(index);
}

function play(): void {
  isPlaying = true;
  page.play.textContent = "Pause";
  shownIteration = shownIteration >= project.iterations ? 0 : shownIteration + 1;
  scheduleGrowth(0);
}

function scheduleNextStep(isLimited: boolean): void {
  if (isLimited || shownIteration >= project.iterations) {
    stopPlaying();
    return;
  }
  playTimer = setTimeout(() => {
    shownIteration++;
    scheduleGrowth(0);
  }, PLAY_DELAY);
}

function stopPlaying(): void {
  isPlaying = false;
  clearTimeout(playTimer);
  page.play.textContent = "Play";
}

function scheduleLink(): void {
  clearTimeout(linkTimer);
  linkTimer = setTimeout(updateLink, LINK_DELAY);
}

async function updateLink(): Promise<void> {
  clearTimeout(linkTimer);
  const count = ++linkCount;
  const link = await encodeLink(project);
  if (count === linkCount) history.replaceState(null, "", `#${link}`);
}

async function openLink(): Promise<boolean> {
  const fragment = location.hash.slice(1);
  if (fragment === "") return false;
  try {
    load(await decodeLink(fragment));
    return true;
  } catch (error) {
    if (!(error instanceof LinkError)) throw error;
    showToast(error.message);
    return false;
  }
}

async function copyLink(): Promise<void> {
  await updateLink();
  try {
    await navigator.clipboard.writeText(location.href);
    showToast("Link copied. It holds the grammar and all settings.");
  } catch {
    showToast("The browser did not allow copying. The link is in the address bar.");
  }
}

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  create("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function saveImage(): Promise<void> {
  if (!view) return;
  save(await view.createImage(), "arborjs.png");
}

async function saveModel(): Promise<void> {
  if (!view?.plant) return;
  const { createModel, ExportError } = await import("./export-model.ts");
  try {
    save(await createModel(view.plant), "arborjs.glb");
  } catch (error) {
    if (!(error instanceof ExportError)) throw error;
    showToast(error.message);
  }
}

function onClick(id: string, action: () => void | Promise<void>): void {
  find(id, HTMLButtonElement).addEventListener("click", async () => {
    try {
      await action();
    } catch (error) {
      console.error(error);
      showToast("Something went wrong. Please try again.");
    }
  });
}

const format = (value: number): string => value.toLocaleString("en-US");

page.preset.append(
  create("option", { value: "-1", textContent: "Your own", hidden: true }),
  ...PRESETS.map(({ name }, i) => create("option", { value: String(i), textContent: name })),
);
page.preset.addEventListener("change", () => {
  const preset = PRESETS[Number(page.preset.value)];
  if (!preset) return;
  load(preset.project);
  scheduleLink();
});
page.scrubber.addEventListener("input", () => {
  stopPlaying();
  shownIteration = page.scrubber.valueAsNumber;
  scheduleGrowth(0);
});
addEventListener("hashchange", openLink);
onClick("play", () => (isPlaying ? stopPlaying() : play()));
onClick("fit", () => view?.fit("best"));
onClick("cancel", () => client.cancel());
onClick("copy-link", copyLink);
onClick("save-image", saveImage);
onClick("save-model", saveModel);

if (!(await openLink())) load(firstPreset.project);
