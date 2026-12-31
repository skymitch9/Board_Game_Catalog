/**
 * Quick add can record every type it offers.
 *
 * Found 2026-12-31: the Type list offered expansions, accessories and the rest,
 * but nothing asked which game they belong to, so the server refused them all.
 * A source check because this app has no DOM renderer.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { ITEM_KINDS, createItemSchema } from '@bgc/core';

const source = readFileSync(
  fileURLToPath(new URL('../src/components/QuickAdd.tsx', import.meta.url)),
  'utf8',
);

describe('quick add', () => {
  it('asks which game, for every type but a base game', () => {
    assert.match(source, /kind !== 'base' && !parentId && \(/);
    assert.match(source, /<ItemPicker value=\{parent\} onPick=\{setParent\}/);
  });

  it('sends the game that was picked', () => {
    assert.match(source, /parentItemId: kind === 'base' \? null : \(parentId \?\? parent\?\.id \?\? null\)/);
  });

  it('the server takes every type once a game is named, and says why when none is', () => {
    for (const kind of ITEM_KINDS) {
      assert.equal(createItemSchema.safeParse({ name: 'X', kind, parentItemId: 7 }).success, true, kind);
      if (kind === 'base') continue;
      const refused = createItemSchema.safeParse({ name: 'X', kind, parentItemId: null });
      assert.equal(refused.success, false, kind);
      if (!refused.success) {
        assert.equal(refused.error.issues[0]?.message, "Choose which game it's for");
      }
    }
  });
});
