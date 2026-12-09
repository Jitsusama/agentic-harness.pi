/**
 * Where a start made again begins a session a carry brought.
 *
 * A carry lays a session's record in the folder pi keeps for where it
 * arrived, beneath pi's sessions folder, and a room's launcher names
 * that folder only at the arrival. A start made again is
 * `pi --session ID` and nothing more, so its launcher asks here which
 * folder the record of that id says it runs in, begins there and names
 * the folder pi keeps for it, as the arrival did.
 */

/**
 * The folder the record of `session` says it runs in, where a start
 * made again would have to begin there to read it: exactly one record
 * of that id lies beneath `sessions`, in the folder pi keeps for the
 * folder it names, and none lies directly in `sessions`, which a start
 * reads as it is. The folder is there and named by its own whole path,
 * on one line, so a launcher takes it as it is printed.
 */
export function beginsIn(
	_sessions: string,
	_session: string,
): string | undefined {
	return undefined;
}
