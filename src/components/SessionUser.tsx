"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { CurrentUser } from "@/lib/access";
const Context = createContext<CurrentUser | null>(null);
export function SessionUser({
  user,
  children,
}: {
  user: CurrentUser;
  children: ReactNode;
}) {
  return <Context.Provider value={user}>{children}</Context.Provider>;
}
export function useCurrentUser() {
  const user = useContext(Context);
  if (!user) throw new Error("Sign-in context is missing");
  return user;
}
const LEGACY_BROWSER_KEYS = [
  "fsa.records.v1",
  "fsa.statuses.v1",
  "fsa.questions.v1",
  "fsa.seed-date.v1",
];
const SIGN_OUT_RETRY = "Sign-out was not confirmed. Please retry.";
export async function signOut() {
  let response: Response;
  try {
    response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  } catch {
    // A dropped connection: show the app's message, not the browser's text.
    throw new Error(SIGN_OUT_RETRY);
  }
  if (!response.ok) throw new Error(SIGN_OUT_RETRY);
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith("fsa.report-draft.")) sessionStorage.removeItem(key);
    // Reports kept by the earlier browser-only version (names, emails); the app no longer reads them.
    for (const key of LEGACY_BROWSER_KEYS) localStorage.removeItem(key);
    localStorage.setItem("fsa.session-event", crypto.randomUUID());
  } catch {
    /* Server revocation succeeded even when browser storage is unavailable. */
  }
  window.location.replace("/sign-in");
}
