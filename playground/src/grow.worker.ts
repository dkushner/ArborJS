import { Grower, type GrowMessage, type GrowRequest } from "./grow.ts";

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<GrowRequest>) => void;
  postMessage: (message: GrowMessage, transfer: ArrayBuffer[]) => void;
};

const grower = new Grower((message, transfer) => scope.postMessage(message, transfer));
scope.onmessage = ({ data }) => grower.handle(data);
