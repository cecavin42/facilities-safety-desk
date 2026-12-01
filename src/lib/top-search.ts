// The top-bar search hands its words to the register in memory, so they never
// appear in the page address, the browser history or the host's request log.
let words = "";
let version = 0;
const listeners = new Set<() => void>();

export function setTopSearch(value: string) {
  words = value.trim().slice(0, 120);
  version += 1;
  listeners.forEach((listener) => listener());
}
export function peekTopSearch() {
  return words;
}
// Forgets the words once the register has used them; the register stays as it is.
export function clearTopSearch() {
  words = "";
}
export function topSearchVersion() {
  return version;
}
export function subscribeTopSearch(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
