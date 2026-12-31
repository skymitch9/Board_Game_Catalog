import { useEffect, useState } from 'react';
import type { MeResponse } from '@bgc/core';
import { api } from '../api';
import { useAsync } from '../hooks';
import { Badge, ErrorBox, Spinner } from '../components/ui';

/**
 * The guest list — READ-ONLY. Cloudflare Access lets anyone authenticate;
 * this used to be where somebody decided who actually gets in.
 *
 * ⚠️ **Made read-only 2026-08-16.** Owner: *"remove all people stuff from the
 * individual sites and have it all redirect back to the admin page on
 * heygabi,"* refined to **read-only rather than a hard redirect** — heygabi.ai
 * /admin is itself gated on being an *estate approver*, and an app `admin`
 * (this repo's own delegated `manageUsers` role) is not guaranteed to be one.
 * A redirect would bounce exactly the person `admin` was created to delegate
 * to. Read-only keeps this screen useful for everyone who could always see
 * it, while mutation lives in exactly one place now.
 *
 * Removed entirely: `RoleControls` (every `Make <role>` / `Revoke` button)
 * and `api.setRole`'s only caller. `canGrantRole` and `ROLES` are no longer
 * imported here for the same reason — nothing left derives a button list
 * from them.
 *
 * ⚠️ **The server-side routes are unchanged and still load-bearing.**
 * `GET /api/users` (still called, for the read) and `PATCH /api/users/:id/role`
 * (no longer called from here, but still gated by `requireCapability
 * ('manageUsers')` in `apps/worker/src/routes/users.ts`) are exactly how
 * heygabi.ai/admin's federation edits this app's roles — removing or
 * weakening either would break the estate admin page, not just this one.
 *
 * The cache panel below is unrelated and untouched: it clears lookup caches,
 * never a person, so it was never in scope for this change.
 */
export function PeoplePage({
  me,
  onPendingChange,
}: {
  me: MeResponse;
  onPendingChange?: (n: number) => void;
}) {
  const [users] = useAsync(() => api.users(), []);

  const list = users.state === 'ok' ? users.data.users : null;
  const pendingCount = list?.filter((u) => u.role === 'pending').length ?? null;

  // Tell the nav what this page can see. The badge it draws comes from
  // `/api/me`, which is fetched once at startup and cannot notice an approval
  // made elsewhere (heygabi.ai/admin, now the only place one happens) — this
  // is the one screen with a fresher count, from its own read of the roster.
  useEffect(() => {
    if (pendingCount != null) onPendingChange?.(pendingCount);
  }, [pendingCount, onPendingChange]);

  if (users.state === 'loading') return <Spinner />;
  if (users.state === 'error') {
    return <ErrorBox error={users.error} what="Could not load the people list" />;
  }

  const pending = users.data.users.filter((u) => u.role === 'pending');

  return (
    <>
      <header className="page-head">
        <div>
          <h1>People</h1>
          {/* Subtitle cut 2026-09-07 (audit item 143): "anyone can sign in, but
              only people you approve here can see the collection" is
              demonstrated by the Pending section immediately below it. */}
        </div>
      </header>

      {/* The one write path left, right where the buttons used to be. */}
      <div className="card pending-callout">
        <strong>
          <a href="https://heygabi.ai/admin" target="_blank" rel="noreferrer">
            Manage people →
          </a>
        </strong>
      </div>

      {pending.length > 0 && (
        <div className="card pending-callout">
          <strong>
            {pending.length} waiting for approval
          </strong>
        </div>
      )}

      <ul className="person-list">
        {users.data.users.map((u) => (
          <li key={u.id} className="card person">
            <div className="person-id">
              <span className="person-email">{u.displayName || u.email}</span>
              {u.displayName && <span className="muted small">{u.email}</span>}
              <span className="muted small">
                first seen {u.firstSeenAt.replace('T', ' ').slice(0, 16)}
              </span>
              {/* Entry point only, never a control: estate-wide grants live
                  solely on heygabi.ai/admin, which is its own gate. This page
                  is already behind manageUsers (App.tsx), so exactly the
                  people who could act on what they see get the link. */}
              <a
                className="muted small"
                href={`https://heygabi.ai/admin#member=${encodeURIComponent(u.email)}`}
                target="_blank"
                rel="noreferrer"
              >
                Manage →
              </a>
            </div>
            {/* `guest` (née `viewer`) gets its own tone rather than falling
                through to the `pending` one — a guest who is in and a guest
                who is waiting are the two states this page exists to tell
                apart.

                `owner`, `admin`, `moderator` and `contributor` share the
                "owned" tone deliberately: all four can touch the catalog
                (`editCatalog` is contributor+). */}
            <Badge
              tone={
                u.role === 'owner' ||
                u.role === 'admin' ||
                u.role === 'moderator' ||
                u.role === 'contributor'
                  ? 'owned'
                  : u.role === 'member'
                    ? 'lent'
                    : u.role === 'guest'
                      ? 'preordered'
                      : 'wanted'
              }
            >
              {u.role}
            </Badge>
            {u.email === me.email && <span className="muted small">that&apos;s you</span>}
          </li>
        ))}
      </ul>

      <CachePanel />
    </>
  );
}

/**
 * Cache maintenance.
 *
 * Lives on the People screen because that is already the owner-only page, and
 * because a cache you cannot see or empty is a debugging trap: when a scan
 * returns something odd, the first question is "is that a fresh answer or a
 * remembered one?" and there was no way to tell or to reset it.
 *
 * None of this is catalog data: clearing it costs a repeat lookup and nothing
 * else. The names on the buttons say "lookups" so nobody has to wonder.
 */
function CachePanel() {
  const [stats, refresh] = useAsync(() => api.cache(), []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function clear(target: 'all' | 'lookups') {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.clearCache(target);
      setMessage(`Cleared ${res.removed}.`);
      refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="section-head">
        <h2>Past lookups</h2>
      </div>

      {stats.state === 'loading' && <Spinner />}
      {stats.state === 'error' && <ErrorBox error={stats.error} what="Couldn't load" />}

      {stats.state === 'ok' && (
        <>
          <ul className="cache-stats">
            <li>
              <strong>{stats.data.stats.titles}</strong> titles
            </li>
            <li>
              <strong>{stats.data.stats.barcodes}</strong> barcodes
            </li>
          </ul>
          <div className="cache-actions">
            <button type="button" disabled={busy} onClick={() => clear('lookups')}>
              Clear lookups
            </button>
            <button type="button" disabled={busy} onClick={() => clear('all')}>
              Clear all lookups
            </button>
          </div>
        </>
      )}

      {message && <p className="muted">{message}</p>}
      {error != null && <ErrorBox error={error} what="Couldn't clear" />}
    </section>
  );
}
