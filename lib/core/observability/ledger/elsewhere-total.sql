-- Everything heard of other machines' sessions that is counted, and
-- when the last of it was heard.
SELECT
	SUM(cost) AS cost,
	SUM(turns) AS turns,
	COUNT(DISTINCT session_id) AS sessions,
	COUNT(DISTINCT machine) AS machines,
	MIN(day) AS first_day,
	MAX(last_heard) AS last_heard
FROM spend_elsewhere
WHERE turns > 0 OR cost > 0;
