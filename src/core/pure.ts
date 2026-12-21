/**
 * Runs a schema builder in a way bundlers may drop when the result is unused.
 * Zod's factories are marked side-effect free, but `.check(...)` is a method call,
 * which bundlers must assume has side effects, so every schema using it would
 * otherwise be kept in every bundle (the content script has a 40 KB budget).
 */
/* @__NO_SIDE_EFFECTS__ */
export function pure<T>(build: () => T): T {
  return build();
}
