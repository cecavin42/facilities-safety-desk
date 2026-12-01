"use client";
import { LoadError } from "@/components/LoadError";
// Shown when the workspace itself cannot load (for example the session check
// fails because the database is down), so it is the page's main content.
export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return (
    <main id="main-content" tabIndex={-1} className="p-6 sm:p-10">
      <LoadError digest={error.digest} retry={retry} />
    </main>
  );
}
