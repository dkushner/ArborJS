import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GrowMessage, GrowRequest } from "../src/grow.ts";
import { GrowClient, PATIENCE, TIME_LIMIT, type WorkerLike } from "../src/grow-client.ts";
import { createProject } from "../src/settings.ts";

const request = (id: number): GrowRequest => ({
  id,
  project: createProject({ grammar: "axiom F" }),
  iteration: 0,
});

const failed = (id: number): GrowMessage => ({
  id,
  type: "failed",
  reason: "grammar",
  message: "",
});

function setUp() {
  const workers: (WorkerLike & { requests: number[]; isStopped: boolean })[] = [];
  const received: GrowMessage[] = [];
  const client = new GrowClient(
    () => {
      const worker = {
        requests: [] as number[],
        isStopped: false,
        onmessage: null,
        onerror: null,
        postMessage: ({ id }: GrowRequest) => worker.requests.push(id),
        terminate: () => {
          worker.isStopped = true;
        },
      };
      workers.push(worker);
      return worker;
    },
    (message) => received.push(message),
  );
  const reply = (worker: number, message: GrowMessage) =>
    workers[worker]?.onmessage?.({ data: message } as MessageEvent<GrowMessage>);
  return { client, workers, received, reply };
}

describe("GrowClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the worker when a job is short", () => {
    const { client, workers, received, reply } = setUp();
    client.request(request(1));
    client.request(request(2));
    client.request(request(3));
    reply(0, failed(1));
    expect(received).toEqual([]);
    expect(workers).toHaveLength(1);
    expect(workers[0]?.requests).toEqual([1, 3]);
    reply(0, failed(3));
    expect(received.map(({ id }) => id)).toEqual([3]);
  });

  it("restarts the worker when a job holds up a newer one", () => {
    const { client, workers, received, reply } = setUp();
    client.request(request(1));
    client.request(request(2));
    vi.advanceTimersByTime(PATIENCE);
    expect(workers[0]?.isStopped).toBe(true);
    expect(workers[1]?.requests).toEqual([2]);
    reply(0, failed(1));
    expect(received).toEqual([]);
    reply(1, failed(2));
    expect(received).toHaveLength(1);
  });

  it("stops at the time limit and works again afterwards", () => {
    const { client, workers, received } = setUp();
    client.request(request(1));
    vi.advanceTimersByTime(TIME_LIMIT);
    expect(workers[0]?.isStopped).toBe(true);
    expect(received).toMatchObject([{ id: 1, type: "failed", reason: "stopped" }]);
    client.request(request(2));
    expect(workers[1]?.requests).toEqual([2]);
  });

  it("can be canceled", () => {
    const { client, workers, received } = setUp();
    client.cancel();
    expect(received).toEqual([]);
    client.request(request(1));
    client.request(request(2));
    client.cancel();
    vi.runAllTimers();
    expect(workers).toHaveLength(1);
    expect(received).toMatchObject([{ id: 2, message: "Growing was canceled." }]);
  });

  it("recovers when the worker breaks", () => {
    const { client, workers, received } = setUp();
    client.request(request(1));
    workers[0]?.onerror?.({} as ErrorEvent);
    expect(received).toMatchObject([{ id: 1, reason: "stopped" }]);
    client.request(request(2));
    expect(workers).toHaveLength(2);
  });
});
