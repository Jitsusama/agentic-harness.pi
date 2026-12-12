/**
 * A session's log on this machine, for whoever asks of a session that
 * isn't its own, and so has no log in hand: the looks clock, asking a
 * carry's records of a session it found gone (closed-here.ts).
 *
 * The harness keeps a record of each session that ran here, naming
 * the folder its log is kept for (session-folders.ts's `recordHere`),
 * and pi keeps that folder's logs in one folder of its own. So the
 * log is found by one record read and one folder listed, never by
 * listing every folder pi keeps logs in.
 *
 * What it doesn't find: the log of a session whose record is gone,
 * as the registry forgets a closed one in time, or whose record
 * names another folder than its log lies in, as until an arrival's
 * pi has started in the folder that arrival placed the log for. The
 * asker then asks with no log, as it did before this was here.
 */

import { logOf, sessionsFolder } from "../logs/recall-lines.ts";
import { sessionFolderOf } from "../quest/reopening/carried.ts";
import { sessionRegistryDir } from "../quest/sessions/loaded.ts";
import { recordHere } from "./session-folders.ts";

/**
 * The log of `session` here, in the folder pi keeps, as `env` says
 * where, for the folder its record in `registry` names; nothing where
 * no record names one, or no log of it lies there.
 */
export function logHere(
	session: string,
	env: Record<string, string | undefined> = process.env,
	registry: string = sessionRegistryDir(),
): string | undefined {
	const sessions = sessionsFolder(env);
	const cwd = recordHere(session, registry)?.cwd;
	if (sessions === undefined || cwd === undefined) return undefined;
	return logOf(sessionFolderOf(sessions, cwd), session);
}
