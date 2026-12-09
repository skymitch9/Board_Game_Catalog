/**
 * Timing-safe string comparison for machine-route shared secrets.
 *
 * Workers has no `crypto.timingSafeEqual`, so this is the manual form: compare
 * every byte regardless of where the first difference falls, and fold the
 * length check into the same result rather than short-circuiting on it. A
 * `===` on a secret leaks its length and, over enough requests, its content.
 *
 * Copied from `bookbuddy/library_catalog/apps/worker/src/lib/secret-equals.ts`
 * (2026-12-08) for the donor route. ⚠️ The one implementation IN THIS REPO:
 * every token-gated machine route here should compare through this rather
 * than grow its own. The two repos have separate `node_modules` and separate
 * release cadences, so a cross-repo import is not worth it for twelve lines;
 * the copies are documented as twins rather than shared.
 */
export function secretEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
