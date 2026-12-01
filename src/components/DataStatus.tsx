"use client";
import { useRef, useState } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { useCurrentUser } from "./SessionUser";

type Retry = () => void | Promise<unknown>;
export type RetryState = { busy: boolean; triedAt: Date | null };
const IDLE: RetryState = { busy: false, triedAt: null };

function clock(at: Date) {
  return `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
}

// robustness-208: show that Retry ran. Busy while the load runs (a second click
// is ignored), then the time of the try, so a repeat failure changes the alert.
export async function runRetry(
  retry: Retry,
  set: (state: RetryState) => void,
  now: () => Date = () => new Date(),
  running: { current: boolean } = { current: false },
) {
  if (running.current) return;
  running.current = true;
  set({ busy: true, triedAt: null });
  try {
    await retry();
  } catch {
    // The store reports load errors through its own error message.
  } finally {
    running.current = false;
    set({ busy: false, triedAt: now() });
  }
}

export function DataStatusView({
  error,
  retry,
  state,
}: {
  error: string | null;
  retry: () => void;
  state: RetryState;
}) {
  const user = useCurrentUser();
  return (
    <div className={`connection-strip ${error ? "connection-error" : ""}`}>
      <LockKeyhole size={13} />
      <span>
        {user.role === "admin" ? "Shared register" : "Your reports only"}
        <b>·</b>Server-saved records
      </span>
      {error && (
        <div role="alert">
          {error}
          {state.triedAt && !state.busy && ` Still not loading (tried at ${clock(state.triedAt)}).`}
          <button
            className="btn-secondary"
            onClick={retry}
            disabled={state.busy}
            aria-busy={state.busy}
          >
            <RefreshCw size={13} />
            {state.busy ? "Retrying…" : "Retry loading"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function DataStatus({ error, retry }: { error: string | null; retry: Retry }) {
  const [state, setState] = useState<RetryState>(IDLE);
  const running = useRef(false);
  if (!error && state.triedAt && !state.busy) setState(IDLE);
  return (
    <DataStatusView
      error={error}
      state={state}
      retry={() => void runRetry(retry, setState, undefined, running)}
    />
  );
}
