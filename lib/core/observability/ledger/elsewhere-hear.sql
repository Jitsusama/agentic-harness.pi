-- A session's day elsewhere, as it was just said. A day's counts only
-- grow, so one said smaller than held (a session counting afresh after
-- it lost its log) keeps the greater; the quest and model stay as last
-- said where the session now names none. The times its count covers
-- only narrow at their start and widen at their end, as its last turn
-- moves on.
INSERT INTO days_said_elsewhere (
	session_id, day, machine, quest, model, turns, cost,
	counted_from, counted_to, first_heard, last_heard
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (session_id, day) DO UPDATE SET
	machine = excluded.machine,
	quest = COALESCE(excluded.quest, quest),
	model = COALESCE(excluded.model, model),
	turns = MAX(turns, excluded.turns),
	cost = MAX(cost, excluded.cost),
	counted_from = MAX(counted_from, excluded.counted_from),
	counted_to = MAX(counted_to, excluded.counted_to),
	last_heard = excluded.last_heard;
