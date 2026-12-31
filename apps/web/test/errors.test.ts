/**
 * `lib/errors.ts` — every failed request, as one short line.
 *
 * What is guarded is the CAUSE, not the wording for its own sake: an outage, a
 * switched-off paid feature and a role that is too low have three different
 * answers, and each used to be shown as "you don't have access".
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeApiError, minRoleFor, needsRole } from '../src/lib/errors';

describe('the four ways in are told apart', () => {
  it('not signed in, waiting, role too low and removed each say their own thing', () => {
    const said = [
      describeApiError(401, null),
      describeApiError(403, { error: 'forbidden', role: 'pending' }),
      describeApiError(403, { error: 'forbidden', capability: 'editCatalog', role: 'member' }),
      describeApiError(403, { error: 'estate_revoked' }),
    ];
    assert.equal(new Set(said).size, 4);
    assert.match(said[0]!, /Sign in/);
    assert.match(said[1]!, /approve/);
    assert.match(said[2]!, /contributor/);
    assert.match(said[3]!, /removed/);
  });

  it('names the lowest role that can do it, not "editor" and not "owner"', () => {
    assert.equal(minRoleFor('editCatalog'), 'contributor');
    assert.equal(minRoleFor('runResearch'), 'moderator');
    assert.equal(needsRole('runResearch'), 'Needs the moderator role. Ask an owner.');
  });
});

describe('an outage never reads as a permission problem', () => {
  const ABOUT_ACCESS = /role|allowed|permission|owner can/i;

  it('the member directory being down says so', () => {
    const line = describeApiError(503, { error: 'estate_unreachable' });
    assert.match(line, /Couldn't check your access\. Try again/);
    assert.doesNotMatch(line, ABOUT_ACCESS);
  });

  it('a missing key is "not available", with nothing about access', () => {
    const line = describeApiError(503, { error: 'not_configured', detail: 'No ANTHROPIC_API_KEY' });
    assert.doesNotMatch(line, /access|KEY/);
    assert.doesNotMatch(line, ABOUT_ACCESS);
  });

  it('a server failure is a server failure', () => {
    assert.match(describeApiError(500, null), /Server problem/);
  });
});

describe('a paid feature that is switched off is not a role problem', () => {
  it('names the feature and who can turn it on', () => {
    assert.equal(
      describeApiError(403, { error: 'billing_denied', feature: 'scan.photo' }),
      'Photo scanning is switched off. The owner can turn it on.',
    );
  });
});

describe('nobody sees a status number, a code or a field name', () => {
  it('for a body it cannot read', () => {
    for (const status of [400, 402, 409, 418, 422, 500, 502, 503]) {
      for (const body of [null, {}, { error: 'bad_request' }, { error: 'weird_code' }]) {
        assert.doesNotMatch(describeApiError(status, body), /\d|_|bad request|weird/);
      }
    }
  });

  it('passes our own sentences through without the field name in front', () => {
    assert.equal(
      describeApiError(400, {
        error: 'bad_request',
        detail: [{ path: ['parentItemId'], message: "Choose which game it's for" }],
      }),
      "Choose which game it's for",
    );
  });

  it("turns zod's own wording into the form's words, and ends each line", () => {
    assert.equal(
      describeApiError(400, {
        detail: [
          { path: ['name'], message: 'Enter a name' },
          { path: ['yearPublished'], message: 'Expected number, received nan' },
        ],
      }),
      'Enter a name. Check the year.',
    );
  });
});
