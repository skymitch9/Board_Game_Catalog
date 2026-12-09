# Access — Index

> **Audience:** Claude sessions. **Status:** TRACKED (committed — no secret
> values here, only names and how to obtain them).
> Updated **2026-09-22** — the [`deploys.md`](deploys.md) row ALONE gained its
> gotcha-5 clause (the auto-mode deploy refusal). ⚠️ **Nothing else on this page
> was touched or re-checked, and the index's completeness was not re-run** — the
> last such pass is still 2026-09-05, below.
> Before that, updated **2026-09-07** — one row added for [`ci-tests.md`](ci-tests.md), the
> `tests.yml` lane built that day (estate testing audit §4.3). ⚠️ Nothing else
> on this page was re-checked; the header below still carries 2026-09-05.
> Before that, updated **2026-09-05** — one row added for
> [`provision-catalog.md`](provision-catalog.md) (phase 9). Nothing else on this
> page was re-checked that day.
> Last verified: **2026-09-05** — the docs audit checked one thing here: that
> **every `.md` in this folder has a row and every row's file exists**. All ten
> files resolve; `SETUP.md` had no row and now does. ⚠️ **The row descriptions
> and the secret-name table below were NOT re-checked** — the rows still carry
> **2026-08-05** and the pointer fixes below still carry **2026-08-31**
> (`HANDOFF.md` was retired to a signpost on 2026-08-21 and this index still
> sent readers there for "current state"; `SETUP.md` lives in this directory,
> not at `../SETUP.md`).

How to reach and operate everything this project depends on. Stable facts only —
current state and work in flight live in [`../TODO.md`](../TODO.md).

| File | Covers |
|---|---|
| [`SETUP.md`](SETUP.md) | Cloudflare, D1 and Access details — how the project is stood up locally and in production. ⚠️ **Added to this table 2026-09-05**: it was the one `.md` in this folder with no row, named only in prose at the foot of the page, so a reader scanning the index did not see it exists |
| [`RECOVERY.md`](RECOVERY.md) | 🔴 **REBUILD FROM NOTHING (new 2026-08-18)** — *from a git clone and the blob backups, how do I rebuild this app?* Full inventory, the rebuild order, every secret by NAME with custody and re-mint console, what a rebuild CANNOT recover, and a **drilled-vs-inference** table. ⚠️ **This app's D1 dump does NOT replay raw** — it dies at `no such table: main.app_user` after 2 of 18 tables and leaves a half-populated database that looks imported; reordering is mandatory. Restore *mechanics* live in `catalog-platform/docs/access/RECOVERY.md` |
| [`external-apis.md`](external-apis.md) | Every third-party service: endpoints, key names, quotas, what breaks without them |
| [`firebase-auth.md`](firebase-auth.md) | 🔶 **The auth model as of 2026-08-10** — Firebase ID tokens, the cutover off Cloudflare Access and why its order is a safety property, what edge protection is given up. **Read before `login.md`** |
| [`login.md`](login.md) | 🛑 **HISTORY, not current** — the Cloudflare Access application was **deleted 2026-08-10** and sign-in is Firebase; the file's own banner says so. Kept for how the Access setup was built and what its audiences were, i.e. what you would need to put it back. ⚠️ **Corrected 2026-09-05:** this row read *"how sign-in works **today**, until the cutover's step 4. Being replaced"*, which its own file has contradicted since 2026-08-10 |
| [`covers-r2.md`](covers-r2.md) | The `game-covers` R2 bucket, `gamecovers.heygabi.ai`, the migration script and its gotchas |
| [`deploys.md`](deploys.md) | 🆕 **How to ship (2026-09-02)** — the check-clean / deploy-guard / deploy-done chain, `docs/deploys.log` as the 3am rollback source of truth, every escape hatch, and the gotchas (a failed test leaves the lock; `version-unknown` is a failure, not a value). 🆕 **Gotcha 5 added 2026-09-22** — in a Claude Code auto-mode session `npm run deploy` is refused by the **command classifier before any guard runs**, and the fix is a global allow rule in the operator's `~/.claude/settings.json`, documented once in `catalog-platform/docs/access/RECOVERY.md` §11.5. ⚠️ Recorded from a sibling repo's measurement; **unexercised here** |
| [`ci-tests.md`](ci-tests.md) | 🆕 **CI — THE TEST LANE (2026-09-07)** — `.github/workflows/tests.yml`: push + PR + `workflow_call`, typecheck and the full suite, **no secrets**. Why the sibling `catalog-platform` checkout is not optional and 🔑 why it needs no token (that repo is **PUBLIC** — `deploy.yml`'s header still says PRIVATE and is stale), why `deploy.yml` was NOT wired to `needs:` it, and ⚠️ §4.1 — **four cases pass locally and SKIP on the runner** (`KI-12`) |
| [`provision-catalog.md`](provision-catalog.md) | 🆕 **STANDING ONE UP (2026-09-05)** — the runbook for `scripts/provision-catalog.mjs`, the owner-run games provisioner: flags and exit codes, the names it derives and the split behind them, the twelve steps, the four ways it differs from the books twin (⚠️ **it does not deploy** — step 11 prints the owner's command), the `ANTHROPIC_API_KEY` ladder, and 🔴 **why "no key" here means NO AI LOOKUPS AT ALL** — there is no donor. ⚠️ Nothing has ever run past `--dry` |
| [`second-instance.md`](second-instance.md) | 🆕 **A SECOND games instance (2026-09-05)** — 🔴 none exists; this is the machinery that landed and the runbook for using it. The `:games2` command twins, which secrets are per-instance and which are shared, the 12-step checklist (including the owner-only Firebase and auth-Worker steps), what a bulk secret push REFUSES and why, and the three ways it goes wrong silently. Why the model looks like this: [`../info/instance-model.md`](../info/instance-model.md) |

Cloudflare, D1 and Access details are in [`SETUP.md`](SETUP.md); commands,
repo layout and deploy levers are in
[`../info/system-reference.md`](../info/system-reference.md). Not duplicated here.

## Secret names (values live in `.dev.vars` locally / `wrangler secret` in prod)

| Name | Required? | Without it |
|---|---|---|
| `FIREBASE_PROJECT_ID` | yes | `/api/*` answers 500 `misconfigured`. Must equal `projectId` in `apps/web/src/lib/firebase.ts` |
| `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` | 🔶 no longer read | Nothing. Kept set until the Access application is deleted — [`firebase-auth.md`](firebase-auth.md) §3 step 6. ⚠️ A second instance must NOT restate these |
| `ESTATE_APP_TOKEN_GAMES` | for estate auth | The estate check logs `estate config unset` and behaves as `off`. ⚠️ Its NAME follows the `ESTATE_APP` var (`[vars]`, `"games"`); a second instance uses `ESTATE_APP_TOKEN_GAMES2` — [`second-instance.md`](second-instance.md) |
| `OWNER_EMAILS` | yes | Nobody is seeded as owner |
| `ANTHROPIC_API_KEY` | for research | `/api/barcode/identify` and phase 3 return 503 |
| `BGG_API_TOKEN` | for BGG | `/api/bgg/*` returns 502; barcode lookups still work, unhydrated |
| `GAMEUPC_API_KEY` | no | Falls back to GameUPC's public `test` stage + demo key |
| `DONOR_TOKEN` | no | No sibling-catalog ask before Claude, and this Worker's `/api/donor/*` answers 404. ⚠️ SHARED — same value on both instances ([`second-instance.md`](second-instance.md) § *Details donor*) |
| `DEV_EMAIL` | local only | No local auth bypass. Ignored unless `ENVIRONMENT=development` |

```bash
npm run secret <NAME>     # set in production
npm run secret:list       # what is set
```

⚠️ Never run `wrangler secret put` from the repo root — it fails with
"Required Worker name missing". The npm scripts point it at
`apps/worker/wrangler.toml`.
