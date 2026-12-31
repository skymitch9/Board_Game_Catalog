/**
 * `lib/on-the-way.ts` — the shut "On the way" header on the wishlist.
 *
 * NOT proved here: that the section renders, starts shut, or that its buttons
 * work. There is no component-rendering harness in this repo — same caveat as
 * `row-family.test.ts` beside it.
 */
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { WishlistEntry } from '@bgc/core';
import { onTheWayHeading } from '../src/lib/on-the-way';

function row(copyId: number, rootGameId: number, quantity = 1): WishlistEntry {
  return {
    copyId,
    itemId: 1000 + copyId,
    status: 'preordered',
    name: `Thing ${copyId}`,
    kind: 'expansion',
    parentItemId: rootGameId,
    parentName: `Game ${rootGameId}`,
    rootGameId,
    rootGameName: `Game ${rootGameId}`,
    thumbnailUrl: null,
    publisherUrl: null,
    sourceUrl: null,
    publisher: null,
    yearPublished: null,
    minPlayers: null,
    maxPlayers: null,
    bggId: null,
    quantity,
    notes: null,
    addedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('onTheWayHeading', () => {
  it('counts every row behind the shut header, whatever pledge it belongs to', () => {
    assert.equal(onTheWayHeading([row(1, 7), row(2, 7), row(3, 8)]), 'On the way · 3');
    assert.equal(onTheWayHeading([row(1, 7)]), 'On the way · 1');
  });

  it('counts rows, not units, so the pledge headers inside add up to it', () => {
    assert.equal(onTheWayHeading([row(1, 7, 3), row(2, 8)]), 'On the way · 2');
  });
});
