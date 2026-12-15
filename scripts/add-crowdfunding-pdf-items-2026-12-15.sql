-- 2026-12-15 — owner: "Yes, create them". Five PDF-only crowdfunding rewards that had no item.
-- Each gets an item (shaped like its siblings: Cosmere add-ons are kind 'expansion' under their
-- handbook, like items 520/535) and ONE digital copy. Main instance only (the owner's own copies).
-- Idempotent on name. year_published left NULL where nothing read states it.
-- Run:  cd apps/worker && npx wrangler d1 execute board-game-catalog --remote --file ../../scripts/add-crowdfunding-pdf-items-2026-12-15.sql

INSERT INTO item (kind, parent_item_id, root_game_id, name, sort_name, publisher, publisher_url, source_url, game_system)
SELECT 'expansion', 518, 518, 'Cosmere RPG: Stormlight Scenarios', 'cosmere rpg: stormlight scenarios', 'Brotherwise Games', 'https://www.cosmererpg.com/', 'https://the-stormlight-archive-rpg.backerkit.com/', 'Cosmere RPG'
WHERE NOT EXISTS (SELECT 1 FROM item WHERE name = 'Cosmere RPG: Stormlight Scenarios');

INSERT INTO item (kind, parent_item_id, root_game_id, name, sort_name, publisher, publisher_url, source_url, game_system)
SELECT 'expansion', 518, 518, 'Cosmere RPG: Advanced Adversaries', 'cosmere rpg: advanced adversaries', 'Brotherwise Games', 'https://www.cosmererpg.com/', 'https://the-stormlight-archive-rpg.backerkit.com/', 'Cosmere RPG'
WHERE NOT EXISTS (SELECT 1 FROM item WHERE name = 'Cosmere RPG: Advanced Adversaries');

INSERT INTO item (kind, parent_item_id, root_game_id, name, sort_name, publisher, publisher_url, source_url, game_system)
SELECT 'expansion', 518, 518, 'Cosmere RPG: Stormlight Starter Rules', 'cosmere rpg: stormlight starter rules', 'Brotherwise Games', 'https://www.cosmererpg.com/', 'https://the-stormlight-archive-rpg.backerkit.com/', 'Cosmere RPG'
WHERE NOT EXISTS (SELECT 1 FROM item WHERE name = 'Cosmere RPG: Stormlight Starter Rules');

INSERT INTO item (kind, parent_item_id, root_game_id, name, sort_name, publisher, publisher_url, source_url, game_system)
SELECT 'expansion', 533, 533, 'Cosmere RPG: Mistborn Scenarios', 'cosmere rpg: mistborn scenarios', 'Brotherwise Games', 'https://www.cosmererpg.com/mistborn', 'https://the-stormlight-archive-rpg.backerkit.com/', 'Cosmere RPG'
WHERE NOT EXISTS (SELECT 1 FROM item WHERE name = 'Cosmere RPG: Mistborn Scenarios');

INSERT INTO item (kind, name, sort_name, publisher, source_url, game_system, series, min_players, max_players)
SELECT 'base', 'The Curse of King Culainn', 'curse of king culainn', 'One Dollar One Shots', 'https://www.kickstarter.com/', 'D&D 5e (2014)', 'D&D', 4, 5
WHERE NOT EXISTS (SELECT 1 FROM item WHERE name = 'The Curse of King Culainn');

-- A base game is its own root (as item 539).
UPDATE item SET root_game_id = id WHERE name = 'The Curse of King Culainn' AND root_game_id IS NULL;

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT id, 'owned', 'digital', 1, 'PDF (BackerKit SL005 v1.02 zip: book, handouts, tokens & art). File in books library: Brandon Sanderson/.'
FROM item WHERE name = 'Cosmere RPG: Stormlight Scenarios' AND NOT EXISTS (SELECT 1 FROM copy c WHERE c.item_id = item.id AND c.format = 'digital');

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT id, 'owned', 'digital', 1, 'PDF (BackerKit SL008 v1.02 zip: book, tokens & art). File in books library: Brandon Sanderson/.'
FROM item WHERE name = 'Cosmere RPG: Advanced Adversaries' AND NOT EXISTS (SELECT 1 FROM copy c WHERE c.item_id = item.id AND c.format = 'digital');

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT id, 'owned', 'digital', 1, 'PDF (BackerKit): SL015 Stormlight Starter Rules. File in books library: Brandon Sanderson/.'
FROM item WHERE name = 'Cosmere RPG: Stormlight Starter Rules' AND NOT EXISTS (SELECT 1 FROM copy c WHERE c.item_id = item.id AND c.format = 'digital');

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT id, 'owned', 'digital', 1, 'PDF (BackerKit + DriveThruRPG): MB005 Mistborn Scenarios + handouts. File in books library: Brandon Sanderson/.'
FROM item WHERE name = 'Cosmere RPG: Mistborn Scenarios' AND NOT EXISTS (SELECT 1 FROM copy c WHERE c.item_id = item.id AND c.format = 'digital');

INSERT INTO copy (item_id, status, format, quantity, notes)
SELECT id, 'owned', 'digital', 1, 'PDF (BackerKit, $1 One Shot Kickstarter): adventure for 4-5 players, levels 7-8; magic item cards, maps, character sheets, STL. System inferred 5e from the OGL 1.0a licence + 5e-format stat blocks (the PDF does not name it). File in books library: One Dollar One Shots/.'
FROM item WHERE name = 'The Curse of King Culainn' AND NOT EXISTS (SELECT 1 FROM copy c WHERE c.item_id = item.id AND c.format = 'digital');
