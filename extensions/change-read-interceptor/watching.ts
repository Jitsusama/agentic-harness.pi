/**
 * A session's reads of each change's state, counted as
 * `lib/mesh/read-watching.ts` counts any unit's: a second look within
 * ten minutes starts the watch `word.ts` keeps.
 */

import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import {
	countUnitRead,
	type ReadDeps,
	type ReadWatching,
	takeUpUnitRead,
} from "../../lib/mesh/read-watching.ts";
import type { WordDeps } from "../../lib/mesh/unit-word.ts";
import type { ChangeRead } from "./reads.ts";
import { takeUpWord, watchWord } from "./word.ts";

/**
 * Count one read of a change, starting a watch on the second within
 * ten minutes. Answers what to say beside the read's result, where
 * word of the change can be promised.
 */
export function countRead(
	state: ReadWatching,
	read: ChangeRead,
	deps: ReadDeps,
): Promise<string | undefined> {
	return countUnitRead(state, read.unit, deps, (ended) =>
		watchWord(read, deps, ended),
	);
}

/** Take up, in this session, a watch a move carried in. */
export function takeUpRead(
	state: ReadWatching,
	work: CarriedWork,
	deps: WordDeps,
): Taking | undefined {
	return takeUpUnitRead(state, deps, (held, ended) =>
		takeUpWord(work, deps, held, ended),
	);
}
