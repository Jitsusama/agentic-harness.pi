-- Whether this machine's logs hold a turn of a session from a time on:
-- one that could fall in a day a session elsewhere says it is counting.
SELECT 1 AS made
FROM turns
WHERE session_id = ? AND timestamp >= ?
LIMIT 1;
