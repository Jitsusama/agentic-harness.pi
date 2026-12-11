/**
 * A quest's end, of the lanes its session sprouted.
 *
 * Where a session on a room concludes or retires the quest it has
 * loaded, the lanes it sprouted whose own work is over are ended by
 * it, as their starter, and the rest are named in the answer
 * (lib/mesh/sprouted-own.ts). Only a session's own end asks: the node
 * answers which lanes the asker sprouted and no other's, so a sweep
 * of quests loaded nowhere, or the end of another session, has
 * nothing it may ask.
 */

import { discoverQuests } from "../../../lib/internal/quest/discovery/discovery.ts";
import { isSealedStatus } from "../../../lib/internal/quest/status.ts";
import { askAt } from "../../../lib/mesh/node.ts";
import {
	endSpentLanes,
	type LanesAsking,
	type LanesCell,
	lanesSaid,
} from "../../../lib/mesh/sprouted-own.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
import { presencesHere } from "../window-place.ts";

/** How long the node has to say which lanes a session sprouted. */
const SAYS_WITHIN_MS = 5_000;

/** How long the node has to end one lane, which it answers once ended. */
const ENDS_WITHIN_MS = 20_000;

/** How long the ends may take together before no further one is asked. */
const ALL_WITHIN_MS = 60_000;

/** What ending a session's lanes reads, each stood in for by a case. */
export interface LanesAtEnd {
	/** The environment that names the worker's socket. */
	readonly env?: NodeJS.ProcessEnv;
	/** The cells this machine knows to be present. */
	readonly present?: () => readonly LanesCell[];
	/** The call's own signal: once it stops, no further end is asked. */
	readonly signal?: AbortSignal;
}

/** The cells present on this machine, as a lane's standing reads each. */
function cellsHere(): LanesCell[] {
	return presencesHere().map((one) => ({
		addresses: one.addresses,
		...(one.quest === undefined ? {} : { quest: one.quest }),
		busy: one.busy,
		relayed: one.relayedFrom !== undefined,
	}));
}

/**
 * End the spent lanes this session sprouted and say what came of each,
 * or nothing where this machine names no worker socket or the session
 * sprouted none.
 */
export async function sproutedLanesAtEnd(
	questsRoot: string,
	reading: LanesAtEnd = {},
): Promise<string | undefined> {
	const socket = workerSocket(reading.env);
	if (socket === undefined) return undefined;
	const began = Date.now();
	const asking: LanesAsking = {
		ask: (request) =>
			askAt(
				socket,
				request,
				typeof request === "object" &&
					request !== null &&
					"EndStarted" in request
					? ENDS_WITHIN_MS
					: SAYS_WITHIN_MS,
			),
		present: reading.present ?? cellsHere,
		questEnded: (quest) => {
			const found = discoverQuests(questsRoot).index.quests.get(quest);
			return found ? isSealedStatus(found.doc.frontMatter.status) : undefined;
		},
		goOn: () => !reading.signal?.aborted && Date.now() - began < ALL_WITHIN_MS,
	};
	return lanesSaid(await endSpentLanes(asking));
}
