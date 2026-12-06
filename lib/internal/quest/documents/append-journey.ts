/**
 * Add a Journey entry to a quest at a known path. Pure file
 * operation, no extension state involved. The extension's
 * `appendJourneyEntry` wraps this for the loaded-quest case; a
 * caller holding a path uses this directly so it can write to any
 * quest the alias index points it at.
 *
 * The entry goes to the head of this machine's Journey file for the
 * day, newest first, stamped to the minute; the README keeps one line
 * pointing at the Journey's folder and is not written for an entry. See
 * `journey.ts`.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { withQuestLock } from "../io.ts";
import { entryStamp } from "./journey.ts";
import { type SweepInto, sweepJourneyUnlocked } from "./journey-sweep.ts";

/**
 * Add a stamped entry to the head of a quest's Journey, in this
 * machine's file for the day. Anything still in the README's Journey
 * section is swept into the file first, so the new entry lands above
 * it and the README is left holding its pointer. `now` and `machine`
 * are injected so tests can pin the stamp and the file.
 *
 * Returns `true` on success, `false` when the README is missing so
 * callers can log instead of silently dropping the entry.
 */
export function appendJourneyByPath(
	questDir: string,
	prose: string,
	opts: SweepInto = {},
): boolean {
	if (!existsSync(join(questDir, "README.md"))) return false;
	const now = opts.now ?? (() => new Date());
	const bullet = `- **${entryStamp(now())}**: ${prose.trim()}`;
	return withQuestLock(
		questDir,
		() => sweepJourneyUnlocked(questDir, [bullet], opts) !== undefined,
	);
}
