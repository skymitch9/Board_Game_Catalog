-- 2026-12-15 — owner: "download all of my kickstarter digital stuff and also update the catalog".
-- Adds ONE digital copy (owned) to each existing item whose PDF now sits in the books library
-- (docker1 /mnt/library/books/<Author>/). Main instance only — the owner's own copies.
-- Idempotent: skips any item that already has a digital copy. No copy_event row: creation
-- writes no birth event in the app either (packages/db/src/copy-events.ts:112).
-- Run:  cd apps/worker && npx wrangler d1 execute board-game-catalog --remote --file ../../scripts/add-crowdfunding-digital-copies-2026-12-15.sql

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 570, 'owned', 'digital', 1, 'PDF (Renegade, BackerKit code): Carl RPG Core Rulebook Hi-Res. File in books library: Matt Dinniman/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 570)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 570 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 571, 'owned', 'digital', 1, 'PDF (Renegade, BackerKit code): Starter Set — Rules for Survival, Crawlers, Gamemasters Toolkit, Atlas-Tutorial Floors, Par for the Course + pre-gens (Hi-Res). File in books library: Matt Dinniman/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 571)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 571 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 518, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL001 Stormlight Handbook. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 518)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 518 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 519, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL002 Stormlight World Guide. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 519)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 519 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 520, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL003 Stonewalkers adventure, maps, handouts, GM tools, print-and-play. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 520)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 520 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 521, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL009 The First Step (+ SL010 solo edition). File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 521)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 521 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 522, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL004 Welcome to Roshar. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 522)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 522 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 523, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL007 Bridge Nine, maps/tokens, pregens. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 523)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 523 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 526, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): SL021 Stormlight GM Screen (landscape/portrait). File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 526)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 526 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 533, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB001 Mistborn Handbook. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 533)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 533 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 534, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB002 Mistborn World Guide. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 534)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 534 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 535, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB003 Mistborn Legacy + GM tools, handouts, maps. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 535)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 535 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 536, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB004 Welcome to Scadrial. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 536)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 536 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 537, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB009 Mistborn GM Screen. File in books library: Brandon Sanderson/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 537)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 537 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 511, 'owned', 'digital', 1, 'PDF (BackerKit): Ryoko''s Guide to the Yokai Realms v1.00 + cards, handouts, tokens. File in books library: DnD Shorts/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 511)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 511 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 512, 'owned', 'digital', 1, 'PDF (BackerKit): Bombuku''s Notebook of Knowhow v1.00. File in books library: DnD Shorts/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 512)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 512 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 513, 'owned', 'digital', 1, 'PDF (BackerKit): Wrath of the Kaiju v1.00. File in books library: DnD Shorts/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 513)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 513 AND format = 'digital');
INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT 539, 'owned', 'digital', 1, 'PDF (BackerKit): Kelfecil''s Tales — Starlight Arcana v1.3 + bonus modules. File in books library: Constantine Christakis/.'
WHERE EXISTS (SELECT 1 FROM item WHERE id = 539)
  AND NOT EXISTS (SELECT 1 FROM copy WHERE item_id = 539 AND format = 'digital');
