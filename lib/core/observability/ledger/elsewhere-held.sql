-- The days held of sessions elsewhere, from one day on, so a hearing
-- writes only those that are new or have grown.
SELECT session_id, day, turns, cost
FROM days_said_elsewhere
WHERE day >= ?;
