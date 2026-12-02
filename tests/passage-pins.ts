import { createHash } from "node:crypto";

// A pinned copy of each cited passage: its id and the sha256 of its exact
// text. The assistant shows cited passages word for word as the authority,
// so a passage edited in the bundle (a wrong number of hours or feet) must
// fail a test until the pin is updated on purpose, after the wording is
// checked against the published source again.
export type Pins = Record<string, string>;

export const fingerprint = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex");

export const pinsOf = (passages: { id: string; text: string }[]): Pins =>
  Object.fromEntries(passages.map((p) => [p.id, fingerprint(p.text)]));

// Ids whose bundled text no longer matches its pin, or that have no pin.
export function driftedPassages(
  passages: { id: string; text: string }[],
  pins: Pins,
): string[] {
  return passages
    .filter((p) => pins[p.id] !== fingerprint(p.text))
    .map((p) => p.id);
}
