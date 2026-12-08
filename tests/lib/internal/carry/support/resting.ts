/**
 * A quest resting on a machine, as `pi-carry` finds one once its
 * steered sessions have carried their own, and its carry run through
 * real git, saying what it said.
 */

import { join } from "node:path";
import type { Exec } from "../../../../../lib/core/exec/index.ts";
import type { QuestHere } from "../../../../../lib/internal/carry/quest-here.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../../lib/internal/carry/rest.ts";
import { bareOrigin, cloneAt, exec, folder } from "./machines.ts";

/** The quest every resting carry here is of. */
export const QUEST = "QEST-20261107-CARRY1";

/**
 * A home with clones of one origin at `~/src/<name>` for each name, and
 * the handover its quest's carry goes into; `made` keeps its folders
 * for removal.
 */
export async function restingHome(made: string[], ...names: string[]) {
	const origin = await bareOrigin(made);
	const home = folder(made, "home");
	const trees: Record<string, string> = {};
	for (const name of names) {
		trees[name] = await cloneAt(origin, join(home, "src", name));
	}
	const into = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	return { home, trees, into };
}

/** The quest as it rests here: nothing of it, but for `over`. */
export function questHere(over: Partial<QuestHere>): QuestHere {
	return {
		quest: QUEST,
		resting: [],
		sessions: new Set(),
		held: [],
		trees: [],
		above: [],
		...over,
	};
}

/**
 * What is left of the quest `here` carried into `into`: whether the
 * carry was whole, each line it said, and what each carry that was
 * timed failed at, by whose it was. A file past `largestFile` is
 * refused, and `ran` stands in for git.
 */
export async function carryResting(
	home: string,
	into: string,
	here: QuestHere,
	largestFile?: number,
	ran: Exec = exec,
) {
	const said: RestLine[] = [];
	const failed: Array<{ subject: string; failed: string | undefined }> = [];
	const whole = await carryRest({
		exec: ran,
		into,
		home,
		here,
		say: (line) => said.push(line),
		clock: { now: () => 0 },
		timed: (subject, timed) => {
			failed.push({ subject, failed: timed.failed });
			return undefined;
		},
		...(largestFile === undefined ? {} : { largestFile }),
	});
	return { whole, said, failed };
}
