/**
 * The 2026-12-31 text cut: the owner's decisions, and one line per screen that
 * proves the short version is the one that shipped.
 *
 * These read source because this app has no component-rendering setup. They pin
 * decisions and cuts, never layout.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ENRICH_CENTS_EACH, disposalConflict } from '@bgc/core';
import { KEEP_PAGE_OPEN, priceRange, savedFailure } from '../src/lib/web-search';

/** Source without comments, whitespace folded, so a pin is about the screen. */
const read = (path: string): string =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '')
    .replace(/\s+/g, ' ');

describe('decision 18 — keep the page open, only while a search runs', () => {
  it('says exactly that', () => {
    assert.equal(KEEP_PAGE_OPEN, 'Keep this page open until it finishes.');
  });

  it('both screens show it behind a running check, and neither says the opposite', () => {
    for (const page of ['pages/ItemPage.tsx', 'pages/DetailsQueuePage.tsx']) {
      const src = read(page);
      assert.match(src, /\{(\w|\.|>|\|| |\()+\)? && \(? ?<p[^>]*>\{KEEP_PAGE_OPEN\}/, page);
      assert.doesNotMatch(src, /you can leave|carries on/i, page);
    }
  });
});

describe('decision 19 — the BoardGameGeek credit is on every page', () => {
  it('is a text link that opens in a new tab', () => {
    assert.match(
      read('components/ui.tsx'),
      /<a href="https:\/\/boardgamegeek\.com" target="_blank" rel="noreferrer noopener"> Powered by BGG <\/a>/,
    );
  });

  it('is drawn after every branch of the app, sign-in and refusals included', () => {
    assert.match(read('App.tsx'), /<SignedInApp \/> \)\} <PoweredByBgg \/> <\/>/);
  });
});

describe('decision 20 — the backup says what it leaves out', () => {
  const src = read('pages/ExportPage.tsx');

  it('beside the JSON file, and the spreadsheet says it is not a backup', () => {
    assert.match(src, /Not everything: links between games and other names are missing\./);
    assert.match(src, /Spreadsheet \(not a backup\)/);
    assert.doesNotMatch(src, /Every row of every table/);
  });
});

describe('decision 21 — a note on a copy that left is permanent', () => {
  it('says so where it is typed', () => {
    assert.match(
      read('components/CopyEditor.tsx'),
      /Permanent: can(&apos;|'|’)t be edited or deleted later\./,
    );
  });

  it('and the rule that makes the reason required still holds', () => {
    assert.equal(disposalConflict('sold', null), 'Choose sold, given away or lost');
    assert.equal(disposalConflict('sold', 'lost'), null);
  });
});

describe('decision 22 — nothing is added about the public barcode list', () => {
  it('no screen names it', () => {
    for (const f of ['pages/ScanJobsPage.tsx', 'components/BarcodeQueue.tsx', 'components/ScanPanel.tsx']) {
      assert.doesNotMatch(read(f), /GameUPC/, f);
    }
  });
});

describe('prices are only on buttons whose price is worked out', () => {
  it('builds the range from the one shared estimate', () => {
    assert.deepEqual(ENRICH_CENTS_EACH, { low: 2, high: 6 });
    assert.equal(priceRange(), '2–6¢');
    assert.equal(priceRange(10), '20–60¢');
    assert.equal(priceRange(40), '80¢–$2.40');
    assert.equal(priceRange(100), '$2.00–$6.00');
  });

  it('the barcode search claims none', () => {
    assert.doesNotMatch(read('components/ScanPanel.tsx'), /penny|¢|cents/);
  });
});

describe('a saved failure reads as English', () => {
  it('keeps our own words and replaces what an upstream service said', () => {
    assert.equal(savedFailure('Stopped.', 'x'), 'Stopped.');
    assert.equal(savedFailure(null, 'Try again.'), 'Try again.');
    assert.equal(savedFailure('500 {"type":"error"}', 'Try again.'), 'Try again.');
    assert.match(savedFailure('No ANTHROPIC_API_KEY configured', 'x'), /Switched off right now/);
  });
});

describe('one line per screen: the short version shipped', () => {
  const PINS: [string, RegExp, RegExp][] = [
    ['pages/WishlistPage.tsx', /\{entries\.length\} wanted/, /empty result is a real answer/],
    ['pages/ScanPage.tsx', />Add several<\/Link>/, /see whether it is already/],
    ['components/ScanPanel.tsx', /Search the web/, /Where we looked|Ask an owner/],
    ['pages/ScanJobsPage.tsx', /'Use this name'/, /Nobody has confirmed|Only editors/],
    ['pages/ScanHistoryPage.tsx', /Nothing read/, /Only editors/],
    ['pages/RetagPage.tsx', /Plays on its own/, /Only editors|open the game instead/],
    ['pages/PeoplePage.tsx', /waiting for approval/, /holding screen|None of this is your/],
    ['pages/DetailsQueuePage.tsx', /needsRole\('runResearch'\)/, /Only owners/],
    ['components/Arrivals.tsx', /Untick anything missing/, /paid for and still/],
    ['SignIn.tsx', /Sign-in failed\. Try again\./, /FIREBASE|wrangler/],
  ];

  for (const [file, has, hasNot] of PINS) {
    it(file, () => {
      const src = read(file);
      assert.match(src, has);
      assert.doesNotMatch(src, hasNot);
    });
  }
});
