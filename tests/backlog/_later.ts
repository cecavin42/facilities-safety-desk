// Round 2 of the overhaul (Claude, Nov 29, 2026). Some backlog tests call what
// a repair adds: a new argument, a new field in a result, a new export or a
// new property of a page part. On a code state without that repair the call
// does not type-check, and `next build` type-checks the tests too, so a
// branch with these tests did not build for production. These helpers keep
// each call exactly as written while the types do not have it yet. Nothing
// changes at run time: an extra argument is ignored, a missing field or
// export reads as undefined, so the test fails there for the same reason as
// before and passes once the repair is in.

/** A result that a repair gives more fields. */
export type Later<T, K extends string> = T & { [P in K]?: unknown };

/** A function that a repair gives more arguments, at the end. */
export function laterArgs<A extends unknown[], R>(fn: (...args: A) => R): (...args: [...A, ...unknown[]]) => R {
  return fn as unknown as (...args: [...A, ...unknown[]]) => R;
}

/** An export that a repair adds (undefined until then). */
export function laterExport<T>(mod: object, name: string): T {
  return (mod as Record<string, unknown>)[name] as T;
}

/** Properties that a repair adds to a page part. */
export function laterProps<P>(props: Record<string, unknown>): P {
  return props as P;
}
