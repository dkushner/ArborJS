import type { GrowMessage, GrowRequest } from "./grow.ts";

export interface WorkerLike {
  onmessage: ((event: MessageEvent<GrowMessage>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(request: GrowRequest): void;
  terminate(): void;
}

export const TIME_LIMIT = 10_000;
/** A short job can finish, which keeps the iterations that the worker remembers. */
export const PATIENCE = 120;

/** Runs one request at a time. A newer request replaces the one that is running. */
export class GrowClient {
  readonly #createWorker: () => WorkerLike;
  readonly #receive: (message: GrowMessage) => void;
  #worker: WorkerLike | undefined;
  #running: GrowRequest | undefined;
  #waiting: GrowRequest | undefined;
  #timeLimit: ReturnType<typeof setTimeout> | undefined;
  #patience: ReturnType<typeof setTimeout> | undefined;

  constructor(createWorker: () => WorkerLike, receive: (message: GrowMessage) => void) {
    this.#createWorker = createWorker;
    this.#receive = receive;
  }

  request(request: GrowRequest): void {
    if (!this.#running) {
      this.#start(request);
      return;
    }
    this.#waiting = request;
    this.#patience ??= setTimeout(() => {
      this.#stopWorker();
      this.#startWaiting();
    }, PATIENCE);
  }

  cancel(message = "Growing was canceled."): void {
    const stopped = this.#waiting ?? this.#running;
    this.#waiting = undefined;
    if (!stopped) return;
    this.#stopWorker();
    this.#receive({ id: stopped.id, type: "failed", reason: "stopped", message });
  }

  #start(request: GrowRequest): void {
    this.#running = request;
    this.#timeLimit = setTimeout(() => {
      this.cancel("This took more than 10 seconds, so it was stopped. Try fewer iterations.");
    }, TIME_LIMIT);
    this.#worker ??= this.#connect();
    this.#worker.postMessage(request);
  }

  #startWaiting(): void {
    const request = this.#waiting;
    this.#waiting = undefined;
    if (request) this.#start(request);
  }

  #connect(): WorkerLike {
    const worker = this.#createWorker();
    worker.onmessage = ({ data }) => {
      if (worker !== this.#worker || data.id !== this.#running?.id) return;
      const isLast = data.type === "grown" || data.type === "failed";
      if (isLast) this.#finish();
      if (!this.#waiting) this.#receive(data);
      if (isLast) this.#startWaiting();
    };
    worker.onerror = () => {
      if (worker === this.#worker) this.cancel("Something went wrong while growing this grammar.");
    };
    return worker;
  }

  #finish(): void {
    this.#running = undefined;
    clearTimeout(this.#timeLimit);
    clearTimeout(this.#patience);
    this.#patience = undefined;
  }

  #stopWorker(): void {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#finish();
  }
}
