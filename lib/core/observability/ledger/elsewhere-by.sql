-- Spend on other machines by one dimension, heaviest first. The
-- dimension is bound, not written in, so only the names below group;
-- any other groups by machine. A session naming no quest or model
-- stays a slice of its own, keyed by the empty string.
SELECT
	CASE ?
		WHEN 'quest' THEN COALESCE(quest, '')
		WHEN 'day' THEN day
		WHEN 'model' THEN COALESCE(model, '')
		WHEN 'session' THEN session_id
		ELSE machine
	END AS key,
	SUM(cost) AS cost,
	SUM(turns) AS turns
FROM spend_elsewhere
GROUP BY key
HAVING SUM(turns) > 0 OR SUM(cost) > 0
ORDER BY cost DESC;
