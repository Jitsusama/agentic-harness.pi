-- The ledger's tables, made when missing.
--
-- digest is the primary key of turns rather than the session and entry
-- pair, which is what makes recording idempotent: a turn several logs
-- hold is billed once, to the session whose log gave it first. Code
-- before 11 December 2026 also made a sightings table and gave it a row
-- for each session's log that held a turn, which nothing ever read.
-- This code neither makes, writes nor reads it: a ledger holds one
-- where older code opened it, and a session still on that code writes
-- to it until it ends. The ledger's keeper drops it once its top row
-- has stood still a day (dropUnread() in store.ts).
--
-- Columns added after a table's first shape are not here: migrate() in
-- store.ts adds them to a ledger made before them.
CREATE TABLE IF NOT EXISTS turns (
	digest TEXT PRIMARY KEY,
	entry_id TEXT NOT NULL,
	session_id TEXT NOT NULL,
	timestamp TEXT NOT NULL,
	kind TEXT NOT NULL,
	model TEXT NOT NULL,
	tokens_input INTEGER NOT NULL,
	tokens_output INTEGER NOT NULL,
	tokens_cache_read INTEGER NOT NULL,
	tokens_cache_write INTEGER NOT NULL,
	tokens_total INTEGER NOT NULL,
	cache_write_1h INTEGER NOT NULL,
	cost_input REAL,
	cost_output REAL,
	cost_cache_read REAL,
	cost_cache_write REAL,
	cost_total REAL,
	dropped_before INTEGER,
	first_kept_entry_id TEXT
);
CREATE INDEX IF NOT EXISTS turns_timestamp ON turns (timestamp);
CREATE INDEX IF NOT EXISTS turns_session ON turns (session_id);
CREATE INDEX IF NOT EXISTS turns_session_time ON turns (session_id, timestamp);
CREATE TABLE IF NOT EXISTS tool_calls (
	digest TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	call_id TEXT NOT NULL,
	timestamp TEXT NOT NULL,
	name TEXT NOT NULL,
	args_digest TEXT NOT NULL,
	path TEXT,
	result_chars INTEGER,
	result_digest TEXT,
	is_error INTEGER,
	verifier_kind TEXT
);
CREATE INDEX IF NOT EXISTS tool_calls_verifier ON tool_calls (verifier_kind);
CREATE INDEX IF NOT EXISTS tool_calls_args ON tool_calls (session_id, args_digest);
CREATE INDEX IF NOT EXISTS tool_calls_path ON tool_calls (path);
CREATE INDEX IF NOT EXISTS tool_calls_session_verifier
	ON tool_calls (session_id, timestamp) WHERE verifier_kind IS NOT NULL;
CREATE TABLE IF NOT EXISTS inner_calls (
	digest TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	outer_call_id TEXT NOT NULL,
	timestamp TEXT NOT NULL,
	name TEXT NOT NULL,
	via TEXT NOT NULL,
	status TEXT NOT NULL,
	duration_ms INTEGER
);
CREATE INDEX IF NOT EXISTS inner_calls_session ON inner_calls (session_id, name);
CREATE TABLE IF NOT EXISTS declarations (
	session_id TEXT NOT NULL,
	entry_id TEXT NOT NULL,
	seq INTEGER NOT NULL,
	timestamp TEXT NOT NULL,
	tool TEXT NOT NULL,
	change TEXT NOT NULL,
	chars INTEGER NOT NULL,
	PRIMARY KEY (session_id, entry_id, tool)
);
CREATE TABLE IF NOT EXISTS dropped_calls (
	digest TEXT PRIMARY KEY,
	session_id TEXT NOT NULL,
	dropped_at_entry_id TEXT NOT NULL,
	dropped_at_timestamp TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
	session_id TEXT PRIMARY KEY,
	cwd TEXT,
	repo TEXT,
	quest TEXT,
	first_seen TEXT,
	last_seen TEXT
);
-- What a session on another machine said it took on one of its days,
-- as its presence on the mesh said it. The one table no log on this
-- machine can give again: its turns were made, and logged, elsewhere.
-- counted_from and counted_to are the times between which the day's
-- turns were made, as far as what it said can tell, so the turns this
-- machine's own logs hold of it can be taken off as it is read. The
-- migration adds `began`: when the day began on the session's own
-- clock, where it said, so that counted_from is no guess.
CREATE TABLE IF NOT EXISTS days_said_elsewhere (
	session_id TEXT NOT NULL,
	day TEXT NOT NULL,
	machine TEXT NOT NULL,
	quest TEXT,
	model TEXT,
	turns INTEGER NOT NULL,
	cost REAL NOT NULL,
	counted_from TEXT NOT NULL,
	counted_to TEXT NOT NULL,
	first_heard TEXT NOT NULL,
	last_heard TEXT NOT NULL,
	PRIMARY KEY (session_id, day)
);
