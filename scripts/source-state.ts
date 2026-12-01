// Switch a source version on or off for the local check scripts, and read the
// answer (robustness-401): a refused PATCH must never pass silently.
type Admin = {
  request(
    path: string,
    method?: string,
    body?: unknown,
  ): Promise<{ status: number; data: unknown }>;
};
export async function setSourceState(
  admin: Admin,
  id: string,
  state: "active" | "retired",
) {
  const r = await admin.request(`/api/sources/${id}`, "PATCH", {
    state,
    reviewed: true,
  });
  if (r.status !== 200)
    throw new Error(
      `Could not set source ${id} to ${state}: the server answered ${r.status}`,
    );
  return r;
}
// Retire the test's own sources and switch a bundled one back on. Returns one
// line per step that failed; an empty list means the library is as it was.
export async function cleanUpSources(
  admin: Admin,
  retire: string[],
  reactivate?: string,
) {
  const problems: string[] = [];
  for (const id of retire)
    await setSourceState(admin, id, "retired").catch((e: Error) =>
      problems.push(`WARNING: test source not retired. ${e.message}`),
    );
  if (reactivate)
    await setSourceState(admin, reactivate, "active").catch((e: Error) =>
      problems.push(
        `WARNING: bundled source ${reactivate} was NOT switched back on; switch it back on in the admin sources page. ${e.message}`,
      ),
    );
  return problems;
}
