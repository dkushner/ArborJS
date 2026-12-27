import { dispose } from "arborjs/three";
import {
  Box3,
  Color,
  DirectionalLight,
  type Group,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Spherical,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { fitPoints, samplePoints } from "./fit.ts";
import type { Bounds } from "./scene-data.ts";

const MARGIN = 1.15;
/** Flat plants are seen from the front. */
const FLAT_DEPTH = 0.15;
const FRONT = new Vector3(0, 0, 1);
const ANGLED = new Vector3(0.5, 0.22, 0.84).normalize();
const TURN = Math.PI / 24;

/** Throws when the browser has no WebGL. */
export class View {
  readonly #container: HTMLElement;
  readonly #renderer = new WebGLRenderer({ antialias: true });
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(32);
  readonly #controls: OrbitControls;
  #plant: Group | undefined;
  #bounds: Box3 | undefined;
  #points: readonly Vector3[] = [];
  #isFitted = true;
  #frame = 0;

  constructor(container: HTMLElement) {
    this.#container = container;
    const canvas = this.#renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "The plant in 3D. Drag or use the arrow keys to turn it, plus and minus to zoom, 0 to fit.",
    );
    container.prepend(canvas);

    const key = new DirectionalLight(0xffffff, 2.4);
    key.position.set(-0.6, 0.9, 1);
    const back = new DirectionalLight(0xdfeaff, 0.8);
    back.position.set(0.8, 0.3, -1);
    this.#camera.add(key, key.target, back, back.target);
    this.#scene.add(this.#camera, new HemisphereLight(0xffffff, 0xb9c4b4, 1.7));

    this.#controls = new OrbitControls(this.#camera, canvas);
    this.#controls.addEventListener("start", () => {
      this.#isFitted = false;
    });
    this.#controls.addEventListener("change", () => this.#requestFrame());
    canvas.addEventListener("keydown", (event) => this.#handleKey(event));
    canvas.addEventListener("webglcontextrestored", () => this.#requestFrame());
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.#readTheme());
    new ResizeObserver(() => this.#resize()).observe(container);
    this.#readTheme();
    this.#resize();
  }

  get plant(): Group | undefined {
    return this.#plant;
  }

  /** Shows up with the next `render`. */
  show(plant: Group, bounds: Bounds | undefined): void {
    if (this.#plant) {
      this.#scene.remove(this.#plant);
      dispose(this.#plant);
    }
    this.#plant = plant;
    this.#bounds = bounds && new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max));
    this.#points = samplePoints(plant);
    this.#scene.add(plant);
  }

  /** Picks a good side for a new plant, or keeps the current one. */
  fit(side: "best" | "current"): void {
    if (!this.#bounds) return;
    const size = this.#bounds.getSize(new Vector3());
    const isFlat = size.z < FLAT_DEPTH * Math.max(size.x, size.y);
    const toCamera =
      side === "best"
        ? (isFlat ? FRONT : ANGLED).clone()
        : this.#camera.position.clone().sub(this.#controls.target).normalize();
    this.#lookFrom(toCamera);
    this.#isFitted = true;
    this.#requestFrame();
  }

  async createImage(): Promise<Blob> {
    const { width, height } = this.#container.getBoundingClientRect();
    this.#renderer.setPixelRatio(2);
    this.#renderer.setSize(width, height, false);
    this.render();
    const image = new Promise<Blob>((resolve, reject) => {
      this.#renderer.domElement.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("The browser could not create the image."));
      });
    });
    this.#resize();
    return image;
  }

  #lookFrom(toCamera: Vector3): void {
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), toCamera).normalize();
    const up = new Vector3().crossVectors(toCamera, right);
    const halfHeight = Math.tan((this.#camera.fov * Math.PI) / 360) / MARGIN;
    const halfWidth = halfHeight * this.#camera.aspect;
    const lens = { right, up, toCamera, halfWidth, halfHeight };
    const { target, distance } = fitPoints(this.#points, lens);
    const visible = Math.max(distance, 0.01);
    this.#controls.minDistance = visible / 50;
    this.#controls.maxDistance = visible * 8;
    this.#controls.target.copy(target);
    this.#camera.position.copy(target).addScaledVector(toCamera, visible);
    this.#controls.update();
  }

  #handleKey(event: KeyboardEvent): void {
    const turns: Readonly<Record<string, readonly [theta: number, phi: number]>> = {
      ArrowLeft: [-TURN, 0],
      ArrowRight: [TURN, 0],
      ArrowUp: [0, -TURN],
      ArrowDown: [0, TURN],
    };
    const zooms: Readonly<Record<string, number>> = { "+": 0.88, "=": 0.88, "-": 1 / 0.88 };
    const turn = turns[event.key];
    const zoom = zooms[event.key];
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "0") this.fit("best");
    else if (turn || zoom) {
      const { target } = this.#controls;
      const offset = new Spherical().setFromVector3(this.#camera.position.clone().sub(target));
      offset.theta += turn?.[0] ?? 0;
      offset.phi += turn?.[1] ?? 0;
      offset.radius *= zoom ?? 1;
      offset.makeSafe();
      this.#camera.position.setFromSpherical(offset).add(target);
      this.#controls.update();
      this.#isFitted = false;
    } else return;
    event.preventDefault();
  }

  #readTheme(): void {
    this.#scene.background = new Color(getComputedStyle(this.#container).backgroundColor);
    this.#requestFrame();
  }

  #resize(): void {
    const { width, height } = this.#container.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.#renderer.setSize(width, height, false);
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    if (this.#isFitted) this.fit("current");
    // Resizing clears the canvas, so waiting for the next frame would flicker.
    this.render();
  }

  #requestFrame(): void {
    this.#frame ||= requestAnimationFrame(() => this.render());
  }

  render(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    const distance = this.#camera.position.distanceTo(this.#controls.target);
    const reach = this.#bounds?.getSize(new Vector3()).length() ?? 1;
    this.#camera.near = Math.max(distance / 200, distance - reach * 2);
    this.#camera.far = distance + reach * 2;
    this.#camera.updateProjectionMatrix();
    this.#renderer.render(this.#scene, this.#camera);
  }
}
