import { type Project, readProject, writeProject } from "./settings.ts";

const VERSION = 1;
const MAX_LINK_LENGTH = 60_000;
const MAX_JSON_BYTES = 200_000;

/** Its message is written for the person who opened the link. */
export class LinkError extends Error {
  override name = "LinkError";
}

/** Returns the part after the `#`. */
export async function encodeLink(project: Project): Promise<string> {
  const json = new Blob([JSON.stringify(writeProject(project))]);
  const packed = json.stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
  return `v${VERSION}.${toBase64Url(bytes)}`;
}

/** Anyone can write a link, so every step has a limit. */
export async function decodeLink(fragment: string): Promise<Project> {
  if (fragment.length > MAX_LINK_LENGTH) throw new LinkError("This link is too long to open.");
  const [, version, data] = /^v(\d{1,4})\.([\w-]+)$/.exec(fragment) ?? [];
  if (version === undefined || data === undefined) {
    throw new LinkError("This link is broken. Part of it may be missing.");
  }
  if (Number(version) !== VERSION) {
    throw new LinkError("This link was made with a different version of the playground.");
  }
  try {
    const json = await inflate(fromBase64Url(data));
    return readProject(JSON.parse(json));
  } catch (error) {
    throw new LinkError("This link is broken. Part of it may be missing.", { cause: error });
  }
}

/** Stops early so that a small link cannot unpack into a huge text. */
async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = unpacked.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new RangeError("The link unpacks into too much text.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

function toBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
