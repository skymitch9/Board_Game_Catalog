import { CAPABILITY_MATRIX, ROLE_LADDER, type Capability, type Role } from '@bgc/core';

/**
 * Turns a failed request's body into a sentence a person can act on.
 *
 * `bookbuddy/audiobook_catalog/docs/info/ROLES.md` §1e (the canonical copy of
 * this standard) sets the bar: **nobody sees a bare HTTP status.** Every
 * refusal says what happened, what it needs (naming the role), and how to get
 * it; a network/server failure must never read as a permission problem.
 *
 * Called from `ApiError.detail` in `../api.ts`, which is the one place every
 * screen already reads through (`ErrorBox`, and the three call sites that
 * read `.detail` directly) — so fixing the getter fixes the whole app rather
 * than adding a second, competing helper.
 */

/**
 * The paid features the spending switch can turn off, keyed by the `feature` id
 * `billingRefusalBody` sends (apps/worker/src/lib/billing-gate.ts).
 */
const PAID_FEATURE_LABEL: Record<string, string> = {
  'scan.photo': 'Photo scanning',
  'barcode.paid': 'Web search for barcodes',
  'research.tier': 'Research',
  'research.details': 'Web lookup',
};

/** Form fields, in the words the forms use, for zod's own unworded refusals. */
const FIELD_LABEL: Record<string, string> = {
  name: 'name',
  yearPublished: 'year',
  minPlayers: 'player count',
  maxPlayers: 'player count',
  playtimeMin: 'play time',
  weight: 'weight',
  bggId: 'BGG ID',
  publisher: 'publisher',
  publisherUrl: 'publisher link',
  sourceUrl: 'campaign link',
  thumbnailUrl: 'cover link',
  gameSystem: 'game system',
  series: 'series',
  designers: 'designers',
  description: 'description',
  quantity: 'quantity',
  lentTo: 'name',
  notes: 'notes',
  completenessNotes: 'notes',
  disposalDetails: 'details',
  rating: 'rating',
};

/** zod's built-in messages: written for a developer, never shown to a person. */
const ZOD_DEFAULT = /^(Required|Invalid|Expected|String must|Number must|Array must|Unrecognized)/;

/** The lowest rung on the ladder that already holds this capability. */
export function minRoleFor(capability: Capability): Role {
  const allowed = CAPABILITY_MATRIX[capability] as readonly Role[];
  for (const role of ROLE_LADDER) {
    if (allowed.includes(role)) return role;
  }
  return 'owner';
}

/** One wording for every "your role is too low", wherever it is said. */
export function needsRole(capability: Capability): string {
  return `Needs the ${minRoleFor(capability)} role. Ask an owner.`;
}

interface ErrorBody {
  error?: string;
  capability?: string;
  role?: string;
  /** Which paid feature is switched off, on a `billing_denied`. */
  feature?: string;
  detail?: unknown;
}

/**
 * The human sentence for a failed API response, given its status and parsed
 * JSON body (or `null` when the body was not JSON — the bare-`HTTP 500` case
 * this exists to remove).
 */
export function describeApiError(status: number, body: unknown): string {
  const b = (body ?? null) as ErrorBody | null;

  // Not signed in — or a token that expired mid-session; `req()` already
  // retried once with a fresh token before this could surface here (a
  // top-level 401 on `/api/me` is caught earlier, in App.tsx, and shows the
  // sign-in screen instead of this sentence).
  if (status === 401) {
    return 'Session expired. Sign in again.';
  }

  if (status === 403) {
    // `requireCapability` in the Worker's auth middleware is the one shape
    // every role refusal takes — see apps/worker/src/middleware/auth.ts.
    if (b?.error === 'forbidden') {
      if (b.role === 'pending') {
        return 'Waiting for an owner to approve you.';
      }
      const capability = b.capability as Capability | undefined;
      if (capability && capability in CAPABILITY_MATRIX) return needsRole(capability);
      return "Your role can't do that. Ask an owner.";
    }
    // estate_revoked — computed, never stored (middleware/estate.ts). Quiet
    // and non-accusatory on purpose: never explain the enforcement to the
    // person it just applied to.
    if (b?.error === 'estate_revoked') {
      return 'Access removed. Ask an owner to restore it.';
    }
    // A paid feature the owner switched off. Not a permission: no role helps.
    if (b?.error === 'billing_denied') {
      const what = PAID_FEATURE_LABEL[b.feature ?? ''] ?? 'This paid feature';
      return `${what} is switched off. The owner can turn it on.`;
    }
    return "You can't do that. Ask an owner.";
  }

  if (status === 503) {
    // estate_unreachable: the directory could not be asked, which is an
    // outage, not a verdict. Must not read as "you are not allowed".
    if (b?.error === 'estate_unreachable') {
      return "Couldn't check your access. Try again shortly.";
    }
    // Everything else that answers 503 is a missing or rejected key — nothing
    // to do with access, and nothing the reader can fix by trying again.
    return 'Not available right now. Tell the owner.';
  }

  if (status === 404) {
    return 'Not found. It may have been deleted.';
  }

  if (status >= 500) {
    return 'Server problem. Try again shortly.';
  }

  // Ordinary validation / business refusals (400/409/…) — the route usually
  // already wrote a sentence into `detail`. Never the error code, never the
  // status: neither tells anyone what to do.
  if (typeof b?.detail === 'string' && b.detail) return b.detail;
  if (Array.isArray(b?.detail)) {
    const issues = b.detail as { path?: unknown[]; message?: string }[];
    const said = issues
      .map((i) => {
        if (i.message && !ZOD_DEFAULT.test(i.message)) return i.message;
        const field = FIELD_LABEL[String(i.path?.[0] ?? '')];
        return field ? `Check the ${field}.` : 'Check what you entered.';
      })
      .filter((line, n, all) => all.indexOf(line) === n);
    if (said.length === 1) return said[0]!;
    if (said.length > 1) return said.map((s) => (/[.?!]$/.test(s) ? s : `${s}.`)).join(' ');
  }
  return 'Something went wrong. Try again.';
}
