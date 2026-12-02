"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Status } from "./options";
import type { AppData, NewIncident } from "./data-types";
import { api, SessionEndedError } from "./client-api";
import { importRequestBody } from "./import-limits";
export type { QuestionLogEntry } from "./data-types";
type Events = Pick<Window, "addEventListener" | "removeEventListener">;
/** The background poll: every 15 seconds and on window focus, skipped while
 *  the tab is hidden; coming back to the tab loads at once. An explicit
 *  refresh (after a save, or Retry) always loads. Returns a stop function. */
export function startBackgroundRefresh(
  refresh: () => void,
  win: Events = window,
  doc: Events & { visibilityState: string } = document,
) {
  const tick = () => {
    if (doc.visibilityState !== "hidden") refresh();
  };
  const interval = setInterval(tick, 15000);
  win.addEventListener("focus", tick);
  doc.addEventListener("visibilitychange", tick);
  return () => {
    clearInterval(interval);
    win.removeEventListener("focus", tick);
    doc.removeEventListener("visibilitychange", tick);
  };
}
/** database-401: a background load starts only when the one before has
 *  answered (or failed). Before, each 15-second tick started a new load whose
 *  newer ticket threw the older reply away, so on a server slower than 15
 *  seconds the register never refreshed and the requests piled up. An
 *  explicit refresh (after a save, or Retry) does not go through this. */
export function oneAtATime(load: () => Promise<unknown>) {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    void load()
      .catch(() => undefined)
      .finally(() => {
        running = false;
      });
  };
}
// A failed background refresh keeps the last good data on screen; only a
// failed first load or an ended session clears it.
export function refreshFailure(
  lastLoadedAt: Date | null,
  e: unknown,
): { keepData: boolean; error: string } {
  const message = e instanceof Error ? e.message : "Could not load records.";
  if (!lastLoadedAt || e instanceof SessionEndedError)
    return { keepData: false, error: message };
  const time = lastLoadedAt.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return {
    keepData: true,
    error: `Showing records from ${time}; the latest refresh failed. ${message}`,
  };
}
export function useAppData() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AppData>({ records: [], questions: [] });
  // When records last came from the server (null: not yet). A failed try
  // keeps the time of the last good load.
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const generation = useRef(0);
  // The last good load (null: none yet, or the data was cleared).
  const lastLoadedAt = useRef<Date | null>(null);
  const pendingImport = useRef<{ payload: string; id: string } | null>(null);
  const clearData = useCallback(() => {
    lastLoadedAt.current = null;
    setData({ records: [], questions: [] });
    setReady(false);
  }, []);
  const refresh = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const next = await api<AppData>("/api/data");
      if (ticket === generation.current) {
        lastLoadedAt.current = new Date();
        setData(next);
        setReady(true);
        setError(null);
        setLoadedAt(new Date());
      }
    } catch (e) {
      if (ticket === generation.current) {
        // A failed refresh after a good one keeps the last good records on
        // screen (and Save on) and says so; before Nov 30, 2026 one failed
        // 15-second poll emptied every page. A failure before the first good
        // load, or an ended session (401), clears the data, so the page shows
        // its error, not data.
        const failure = refreshFailure(lastLoadedAt.current, e);
        if (!failure.keepData) clearData();
        setError(
          failure.keepData
            ? `${failure.error} The reports on screen were loaded earlier.`
            : failure.error,
        );
      }
    }
  }, [clearData]);
  useEffect(() => {
    const stateGuard = generation;
    const poll = oneAtATime(refresh);
    void Promise.resolve().then(poll);
    const stopPolling = startBackgroundRefresh(poll);
    const logout = (e: StorageEvent) => {
      if (e.key === "fsa.session-event") {
        clearData();
        window.location.replace("/sign-in");
      }
    };
    window.addEventListener("storage", logout);
    return () => {
      stateGuard.current++;
      stopPolling();
      window.removeEventListener("storage", logout);
    };
  }, [refresh, clearData]);
  const addRecords = useCallback(
    async (items: NewIncident[], requestId = crypto.randomUUID()) => {
      const result = await api<{ ids: string[] }>("/api/records", {
        method: "POST",
        body: JSON.stringify({ records: items, requestId }),
      });
      await refresh();
      return result.ids;
    },
    [refresh],
  );
  const setStatus = useCallback(
    async (id: string, status: Status) => {
      const record = data.records.find((r) => r.id === id);
      try {
        await api(`/api/records/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify({ status, expectedUpdatedAt: record?.updatedAt }),
        });
      } finally {
        // Also after a failure (a 409 when someone else changed the report first):
        // load the newest version, so the next try does not resend a stale one.
        await refresh();
      }
    },
    [data.records, refresh],
  );
  const importRecords = useCallback(
    async (items: NewIncident[], allowDuplicates = false) => {
      const payload = JSON.stringify({ records: items, allowDuplicates });
      if (pendingImport.current?.payload !== payload)
        pendingImport.current = { payload, id: crypto.randomUUID() };
      const result = await api<{ ids: string[]; duplicateCount: number }>(
        "/api/import",
        {
          method: "POST",
          body: importRequestBody(
            items,
            allowDuplicates,
            pendingImport.current.id,
          ),
        },
      );
      pendingImport.current = null;
      await refresh();
      return result;
    },
    [refresh],
  );
  return {
    ready,
    error,
    loadedAt,
    records: data.records,
    questions: data.questions,
    refresh,
    addRecords,
    setStatus,
    importRecords,
  };
}
