/**
 * What the production cloud gate says of a call it couldn't read for
 * sure, to whoever is told the call is held: the room that asked for
 * it, or the session whose command it is. A call so unread is held
 * to the gravest it may be, which says nothing of what it is, so the
 * word it stopped at is said beside the judgement.
 */

import { curlUnreadSaid } from "./cloud-http.ts";
import { wgetUnreadSaid } from "./cloud-wget.ts";
import type { CloudCallFound } from "./production-cloud-gate.ts";

/** What each program read word by word says of a call it couldn't read. */
const SAID: Readonly<
	Record<string, (words: readonly string[]) => string | undefined>
> = { curl: curlUnreadSaid, wget: wgetUnreadSaid };

/**
 * What the first call of curl's or wget's among `calls` does that
 * the guard couldn't read for sure, as a clause that stands alone,
 * or nothing where it read each. It names an option and never an
 * address, which may hold a sign-in name (the round on #2917, F2).
 */
export function unreadSaid(
	calls: readonly CloudCallFound[],
): string | undefined {
	const [said] = calls.flatMap(
		(call) => SAID[call.program]?.(call.words) ?? [],
	);
	if (said === undefined) return undefined;
	return `its command ${said}, so what it would do can't be read`;
}
