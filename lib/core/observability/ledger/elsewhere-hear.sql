-- A session's day elsewhere, as it was just said. A day's counts only
-- grow, so one said smaller than held (a session counting afresh after
-- it lost its log) keeps the greater; the quest and model stay as last
-- said where the session now names none. The times its count covers
-- widen at their end as its last turn moves on. Their start, while it
-- is a guess from that last turn, only narrows; once the session says
-- when its day began it is the earliest it has said, or the earlier
-- guess where that is earlier still, since the count kept is the
-- greatest and may be one begun on another clock.
INSERT INTO days_said_elsewhere (
	session_id, day, machine, quest, model, turns, cost,
	counted_from, counted_to, began, first_heard, last_heard
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (session_id, day) DO UPDATE SET
	machine = excluded.machine,
	quest = COALESCE(excluded.quest, quest),
	model = COALESCE(excluded.model, model),
	turns = MAX(turns, excluded.turns),
	cost = MAX(cost, excluded.cost),
	counted_from = CASE
		WHEN began IS NULL AND excluded.began IS NULL
			THEN MAX(counted_from, excluded.counted_from)
		ELSE MIN(counted_from, excluded.counted_from)
	END,
	counted_to = MAX(counted_to, excluded.counted_to),
	began = COALESCE(MIN(began, excluded.began), began, excluded.began),
	last_heard = excluded.last_heard;
