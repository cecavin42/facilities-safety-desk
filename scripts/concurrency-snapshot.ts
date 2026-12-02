// How many of the records written during a snapshot the snapshot saw.
// It shows a backup was taken during writes only when it saw some, not none or all.
export function snapshotOverlap(snapshotIds: Iterable<string>, newIds: string[]) {
  const inSnapshot = new Set(snapshotIds);
  const seen = newIds.filter((id) => inSnapshot.has(id)).length;
  return { seen, total: newIds.length, overlapped: seen > 0 && seen < newIds.length };
}
