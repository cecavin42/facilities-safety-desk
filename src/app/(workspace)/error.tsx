"use client";
import { LoadError } from "@/components/LoadError";
// Shown inside the workspace's main area (AppShell), so the menu stays on screen.
export default function WorkspaceError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <LoadError digest={error.digest} retry={retry} />;
}
