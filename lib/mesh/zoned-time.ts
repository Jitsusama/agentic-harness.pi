/**
 * A time as a presence may say it: one two machines put at the same
 * instant, written the one way so two compare as text.
 */

/**
 * `value` as an ISO time in UTC, or nothing where it says none. Only a
 * date and time with its zone is one: `Date.parse` alone reads "0" as
 * the year 2000, and a time with no zone as local, which two machines
 * would put at different instants.
 */
export function zonedTimeOf(value: unknown): string | undefined {
	if (
		typeof value !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)
	)
		return undefined;
	const at = Date.parse(value);
	if (!Number.isFinite(at)) return undefined;
	// A year past 9999, as "9999-12-31T23:00:00-05:00" gives, is written
	// "+010000-01-01T...", which sorts first as text.
	const time = new Date(at).toISOString();
	return /^\d{4}-/.test(time) ? time : undefined;
}
