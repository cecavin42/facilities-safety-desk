"use client";
import Link from "next/link";

// What a person sees when a page fails on the server, for example while the
// database cannot be reached. "Try again" asks the server for the page again
// (retry); the reference is the digest the server wrote to its log.
export function LoadError({
  digest,
  retry,
}: {
  digest?: string;
  retry: () => void;
}) {
  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8">
      <h1 className="text-2xl font-bold">This page could not finish loading</h1>
      <p className="mt-3 text-sm leading-7 text-slate-600">
        Something went wrong on the server. Your saved reports are kept on the
        server and are not affected, and a report you had started stays in
        this tab. Try again in a minute. If it keeps happening, tell the
        site&apos;s administrator{digest ? " and give them the reference below" : ""}.
      </p>
      {digest && (
        <p className="mt-3 text-xs text-slate-600">{`Reference: ${digest}`}</p>
      )}
      <div className="mt-5 flex gap-3">
        <button className="btn-primary" onClick={retry}>
          Try again
        </button>
        <Link className="btn-secondary" href="/">
          Go to overview
        </Link>
      </div>
    </section>
  );
}
