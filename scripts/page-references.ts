// Written by Claude (robustness-403, Nov 30, 2026). test:sources says "Text
// PDFs extract with page references", so it has to read the page references.
// The parser fixture writes "fixture page N" on page N; every passage cut from
// it must carry the label "page N" for the page its text came from, and every
// page of the fixture must give at least one passage. Returns what is wrong,
// or an empty list when the page references are right.
export function pageReferenceProblems(
  passages: { label: string; text: string }[],
  pageCount: number,
): string[] {
  const problems: string[] = [];
  const seen = new Set<number>();
  for (const [i, passage] of passages.entries()) {
    const label = /^page (\d+)$/.exec(passage.label ?? "");
    if (!label) {
      problems.push(`passage ${i + 1} has no page label ("${passage.label}")`);
      continue;
    }
    const page = Number(label[1]);
    seen.add(page);
    const written = /fixture page (\d+)\b/.exec(passage.text ?? "");
    if (written && Number(written[1]) !== page)
      problems.push(
        `passage ${i + 1} is labelled page ${page} but its text is from page ${written[1]}`,
      );
  }
  for (let page = 1; page <= pageCount; page++)
    if (!seen.has(page)) problems.push(`no passage carries page ${page}`);
  for (const page of seen)
    if (page < 1 || page > pageCount)
      problems.push(`page ${page} is outside the document's ${pageCount} pages`);
  return problems;
}
