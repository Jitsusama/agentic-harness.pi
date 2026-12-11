/**
 * The lanes a session sprouted, ended by their starter once their own
 * work is over.
 *
 * A lane a session sprouts makes a quest of its own, so the session
 * ending itself once its quest has ended (quest-workflow's
 * ends-with-quest.ts) never fires for it when its starter concludes,
 * retires or quits. Until 11 December the harness ended no lane it
 * started: a room's node swept a lane once its starter's hold was
 * gone. The node now ends a family only at an act that means it, so
 * the starter says that act itself.
 *
 * At a quest's conclude or retire a session on a room asks its node
 * which lanes it sprouted (`SproutedOwn`, a worker socket's read that
 * takes nothing and writes nothing) and ends, as their starter
 * (`EndStarted`), each whose cell has no quest loaded or whose quest
 * is ended. A lane whose quest is open is a cell of its own with live
 * work: it is left, and named with its quest. Where the node refuses
 * the read, says nothing or answers out of shape, nothing is ended on
 * a guess and the answer says so, once.
 */

/** A lane a session sprouted, as its node's book names it. */
export interface SproutedLane {
	/** The machine it landed on. */
	readonly machine: string;
	/** Its hold there. */
	readonly held: string;
	/** Its cell's address, where the node's book keeps one. */
	readonly address?: string;
}

/** How a sprouted lane's cell stands when its starter's quest ends. */
export type LaneStands =
	| { readonly as: "spent" }
	| { readonly as: "working"; readonly quest: string }
	| { readonly as: "untold"; readonly why: string };

/** What came of the lanes a session sprouted, at its quest's end. */
export interface LanesOutcome {
	/** Why the node could not say the lanes, where it could not. */
	readonly cantTell?: string;
	readonly ended: readonly SproutedLane[];
	readonly refused: readonly { lane: SproutedLane; why: string }[];
	readonly working: readonly { lane: SproutedLane; quest: string }[];
	readonly untold: readonly { lane: SproutedLane; why: string }[];
}

/** A cell as a presence says it, as far as a lane's standing reads it. */
export interface LanesCell {
	readonly addresses: readonly string[];
	readonly quest?: string;
}

/** What ending a session's sprouted lanes asks and reads. */
export interface LanesAsking {
	/** Ask the node one request, for its one line or nothing. */
	readonly ask: (request: unknown) => Promise<string | undefined>;
	/** The cells this machine knows to be present. */
	readonly present: () => readonly LanesCell[];
	/** Whether a quest is ended, or nothing where it can't be read here. */
	readonly questEnded: (quest: string) => boolean | undefined;
}

/** The lanes in what a node answered `SproutedOwn`, or nothing where it says none whole. */
export function sproutedLanesIn(
	_answer: unknown,
): readonly SproutedLane[] | undefined {
	return undefined;
}

/** How `lane`'s cell stands, by who is present and what their quests say. */
export function laneStands(
	_lane: SproutedLane,
	_present: readonly LanesCell[],
	_questEnded: (quest: string) => boolean | undefined,
): LaneStands {
	return { as: "untold", why: "" };
}

/** End, as their starter, each lane this session sprouted whose work is over. */
export async function endSpentLanes(
	_asking: LanesAsking,
): Promise<LanesOutcome> {
	return { ended: [], refused: [], working: [], untold: [] };
}

/** What a quest's end says of the lanes its session sprouted, or nothing where it sprouted none. */
export function lanesSaid(_outcome: LanesOutcome): string | undefined {
	return undefined;
}
