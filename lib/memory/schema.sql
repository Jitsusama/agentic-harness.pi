-- The memory store's tables, each made when missing.
CREATE TABLE IF NOT EXISTS facts (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	scope TEXT NOT NULL,
	text TEXT NOT NULL,
	tags TEXT NOT NULL DEFAULT '[]',
	source TEXT,
	status TEXT NOT NULL DEFAULT 'active',
	created_at INTEGER NOT NULL,
	recalled_count INTEGER NOT NULL DEFAULT 0,
	last_recalled_at INTEGER
);
CREATE INDEX IF NOT EXISTS facts_scope_status ON facts (scope, status);
-- The facts a look judged must not leave this machine, each with why,
-- so the judgement outlives the look that made it and whatever file
-- reported it.
CREATE TABLE IF NOT EXISTS held (
	fact_id INTEGER PRIMARY KEY,
	reason TEXT NOT NULL,
	held_at INTEGER NOT NULL
);
-- The holds the record of holds hasn't taken yet. A fact is marked held
-- once, so a hold whose line couldn't be written is found by nothing
-- again: it is owed here until a writer of the record says it took it,
-- in whichever session that is.
-- It keeps the fact's scope, so a hold is owed still where its fact's
-- scope was dropped.
CREATE TABLE IF NOT EXISTS held_owed (
	fact_id INTEGER PRIMARY KEY,
	scope TEXT NOT NULL
);
-- Owed in the one statement that makes the mark, so no failure between
-- the two leaves a fact marked and its hold never owed.
CREATE TRIGGER IF NOT EXISTS held_is_owed AFTER INSERT ON held
BEGIN
	INSERT OR IGNORE INTO held_owed (fact_id, scope)
	SELECT NEW.fact_id, scope FROM facts WHERE id = NEW.fact_id;
END;
