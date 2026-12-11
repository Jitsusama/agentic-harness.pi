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

import { isRecord } from "../internal/record.ts";
import { isAddress } from "./address.ts";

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
	| { readonly as: "idle" }
	| { readonly as: "ending"; readonly quest: string }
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
	/** Lanes whose cell has no quest loaded: left, since nothing says their work is over. */
	readonly idle?: readonly SproutedLane[];
	/** Lanes mid-turn on an ended quest: left to end themselves. */
	readonly ending?: readonly { lane: SproutedLane; quest: string }[];
	/** Lanes whose end was asked and never answered: they may still end. */
	readonly unanswered?: readonly SproutedLane[];
	/** Lanes never asked of, since the end ran out of time or was stopped. */
	readonly unasked?: readonly SproutedLane[];
}

/** A cell as a presence says it, as far as a lane's standing reads it. */
export interface LanesCell {
	readonly addresses: readonly string[];
	readonly quest?: string;
	/** Whether it is mid-turn. */
	readonly busy?: boolean;
	/** Whether it is another node's word of a cell past it, which says nothing of its work. */
	readonly relayed?: boolean;
}

/** What ending a session's sprouted lanes asks and reads. */
export interface LanesAsking {
	/** Ask the node one request, for its one line or nothing. */
	readonly ask: (request: unknown) => Promise<string | undefined>;
	/** The cells this machine knows to be present. */
	readonly present: () => readonly LanesCell[];
	/** Whether a quest is ended, or nothing where it can't be read here. */
	readonly questEnded: (quest: string) => boolean | undefined;
	/** Whether to go on asking ends: false once out of time or stopped. */
	readonly goOn?: () => boolean;
}

/** A machine's name, as a node says one. */
const MACHINE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

/** A hold's id, as a node says one: no path, no space. */
const HELD = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u;

/** The most lanes read from one answer; a longer list is out of shape. */
const MOST_LANES = 256;

/** The most of a node's own words kept of why it refused. */
const MOST_WHY = 200;

/**
 * The lanes in what a node answered `SproutedOwn`, or nothing where it
 * says none whole: a refusal, a list missing, or any lane out of shape,
 * since a list read in part would end some lanes and name the rest
 * nowhere.
 */
export function sproutedLanesIn(
	answer: unknown,
): readonly SproutedLane[] | undefined {
	const done = isRecord(answer) ? answer.Ok : undefined;
	const sprouted = isRecord(done) ? done.SproutedOwn : undefined;
	const listed = isRecord(sprouted) ? sprouted.lanes : undefined;
	if (!Array.isArray(listed) || listed.length > MOST_LANES) return undefined;
	const lanes: SproutedLane[] = [];
	for (const one of listed) {
		const lane = laneIn(one);
		if (lane === undefined) return undefined;
		lanes.push(lane);
	}
	return lanes;
}

/** One lane of a node's list, or nothing where it is out of shape. */
function laneIn(one: unknown): SproutedLane | undefined {
	if (!isRecord(one)) return undefined;
	const { machine, held, address } = one;
	if (typeof machine !== "string" || !MACHINE.test(machine)) return undefined;
	if (typeof held !== "string" || !HELD.test(held)) return undefined;
	if (address === undefined || address === null) return { machine, held };
	if (typeof address !== "string" || !isAddress(address)) return undefined;
	return { machine, held, address };
}

/**
 * How `lane`'s cell stands, by who is present and what their quests
 * say. Only a cell seen here with no quest loaded, or with a quest
 * read here as ended, is spent; anything short of that is untold, so
 * a lane is never ended for want of news of it.
 */
export function laneStands(
	lane: SproutedLane,
	present: readonly LanesCell[],
	questEnded: (quest: string) => boolean | undefined,
): LaneStands {
	const { address } = lane;
	if (address === undefined) {
		return { as: "untold", why: "its node keeps no address for it" };
	}
	const cell = present.find((one) => one.addresses.includes(address));
	if (cell === undefined) {
		return { as: "untold", why: "no cell answering to it is seen here" };
	}
	if (cell.quest === undefined) return { as: "spent" };
	const ended = questEnded(cell.quest);
	if (ended === undefined) {
		return { as: "untold", why: `its quest ${cell.quest} can't be read here` };
	}
	return ended ? { as: "spent" } : { as: "working", quest: cell.quest };
}

/**
 * End, as their starter, each lane this session sprouted whose work is
 * over. The node is asked once which lanes those are and once for each
 * end, in turn; nothing is asked twice, and an end the node refuses or
 * never answers is kept with why and the next lane is gone on to.
 */
export async function endSpentLanes(
	asking: LanesAsking,
): Promise<LanesOutcome> {
	const ended: SproutedLane[] = [];
	const refused: { lane: SproutedLane; why: string }[] = [];
	const working: { lane: SproutedLane; quest: string }[] = [];
	const untold: { lane: SproutedLane; why: string }[] = [];
	const outcome = { ended, refused, working, untold };
	const answer = readLine(await asking.ask({ SproutedOwn: {} }));
	if (answer === undefined) {
		return { ...outcome, cantTell: "its node said nothing that reads" };
	}
	const lanes = sproutedLanesIn(answer);
	if (lanes === undefined) {
		const refusal = isRecord(answer) ? answer.Err : undefined;
		return {
			...outcome,
			cantTell:
				typeof refusal === "string"
					? `its node refused the ask: ${plain(refusal)}`
					: "its node answered what doesn't read as its lanes",
		};
	}
	const present = asking.present();
	for (const lane of lanes) {
		const stands = laneStands(lane, present, asking.questEnded);
		if (stands.as === "working") working.push({ lane, quest: stands.quest });
		else if (stands.as === "untold") untold.push({ lane, why: stands.why });
		else {
			const why = await endOne(asking, lane);
			if (why === undefined) ended.push(lane);
			else refused.push({ lane, why });
		}
	}
	return outcome;
}

/** End one lane as its starter: nothing where the node said it ended, else why not. */
async function endOne(
	asking: LanesAsking,
	lane: SproutedLane,
): Promise<string | undefined> {
	const answer = readLine(
		await asking.ask({ EndStarted: { held: lane.held } }),
	);
	if (answer === undefined) return "its node said nothing that reads";
	if (!isRecord(answer)) return "its node answered what doesn't read";
	if (typeof answer.Err === "string") return plain(answer.Err);
	const done = isRecord(answer.Ok) ? answer.Ok.Ended : undefined;
	if (isRecord(done) && done.held === lane.held) return undefined;
	return "its node answered what doesn't read as an end of it";
}

/** A node's one line read as JSON, or nothing where none came or it doesn't read. */
function readLine(line: string | undefined): unknown {
	if (line === undefined) return undefined;
	try {
		const read: unknown = JSON.parse(line);
		return read ?? undefined;
	} catch {
		return undefined;
	}
}

/** A node's own words on one line, cut to what a sentence can carry. */
function plain(words: string): string {
	const line = words.replace(/\s+/gu, " ").trim();
	return line.length > MOST_WHY ? `${line.slice(0, MOST_WHY)}...` : line;
}

/** A lane by its cell's address where it has one, and its hold and machine. */
function named(lane: SproutedLane): string {
	const where = `hold ${lane.held} on ${lane.machine}`;
	return lane.address === undefined ? where : `${lane.address} (${where})`;
}

/**
 * What a quest's end says of the lanes its session sprouted, or nothing
 * where it sprouted none: each ended, each left working with its quest
 * and how it ends, each the node would not end, and each nothing here
 * could tell of.
 */
export function lanesSaid(outcome: LanesOutcome): string | undefined {
	if (outcome.cantTell !== undefined) {
		return `Whether this session sprouted lanes that still run can't be told here (${outcome.cantTell}), so none was ended on a guess.`;
	}
	const said: string[] = [];
	if (outcome.ended.length > 0) {
		said.push(
			`Ended, as their starter, the spent lanes this session sprouted: ${outcome.ended.map(named).join(", ")}.`,
		);
	}
	for (const { lane, quest } of outcome.working) {
		said.push(
			`${named(lane)}, sprouted here, still works on ${quest} and was left: it ends itself once that quest is concluded, or retired with \`quest retire\`, id ${quest} and a reason.`,
		);
	}
	for (const { lane, why } of outcome.refused) {
		said.push(`${named(lane)}, sprouted here, was not ended: ${why}.`);
	}
	for (const { lane, why } of outcome.untold) {
		said.push(
			`${named(lane)}, sprouted here, was left, since whether its work is over can't be told (${why}).`,
		);
	}
	return said.length > 0 ? said.join(" ") : undefined;
}
