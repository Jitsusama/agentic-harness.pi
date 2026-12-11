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
 * (`EndStarted`), each whose cell is at rest on a quest read here as
 * ended. Nothing is ended on an absence: an orphan costs money and is
 * found, a lane lost costs its work. So a lane whose cell has no
 * quest loaded is left (it may be seconds from loading one), as is
 * one mid-turn on an ended quest (its own watch ends it, after a turn
 * in which it writes what it learnt), one whose quest is open, and
 * one nothing here can tell of. Every cell that answers to a lane's
 * address is read, the one with open work first, since an older
 * session can keep an address. Where the node refuses the read, says
 * nothing or answers out of shape, nothing is ended and the answer
 * says so, once.
 */

import { isRecord } from "../internal/record.ts";
import { isAddress } from "./address.ts";
import { shownLines } from "./shown-line.ts";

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
 * say. Every cell answering to its address is read, and the one that
 * most says to leave it decides: open work, then a quest that can't
 * be read, then no quest loaded, then a turn under way. Only where
 * each is at rest on a quest read here as ended is the lane spent.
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
	const cells = present.filter((one) => one.addresses.includes(address));
	if (cells.length === 0) {
		return { as: "untold", why: "no cell answering to it is seen here" };
	}
	const each = cells.map((cell) => cellStands(cell, questEnded));
	for (const kind of ["working", "untold", "idle", "ending"] as const) {
		const found = each.find((one) => one.as === kind);
		if (found !== undefined) return found;
	}
	return { as: "spent" };
}

/** How one cell stands, by its own word of its quest and its turn. */
function cellStands(
	cell: LanesCell,
	questEnded: (quest: string) => boolean | undefined,
): LaneStands {
	if (cell.relayed) {
		return {
			as: "untold",
			why: "it is seen here only as another node's word of it, which says nothing of its work",
		};
	}
	if (cell.quest === undefined) return { as: "idle" };
	const ended = questEnded(cell.quest);
	if (ended === undefined) {
		return {
			as: "untold",
			why: `its quest${shown(cell.quest)} can't be read here`,
		};
	}
	if (!ended) return { as: "working", quest: cell.quest };
	return cell.busy ? { as: "ending", quest: cell.quest } : { as: "spent" };
}

/**
 * End, as their starter, each lane this session sprouted whose work is
 * over. The node is asked once which lanes those are and once for each
 * end, in turn; nothing is asked twice. Who is present is looked at
 * again before each end, since an end can take the node a while and a
 * lane may take up work meanwhile. Once `goOn` says no, no further end
 * is asked and the lanes left are named.
 */
export async function endSpentLanes(
	asking: LanesAsking,
): Promise<LanesOutcome> {
	const ended: SproutedLane[] = [];
	const refused: { lane: SproutedLane; why: string }[] = [];
	const working: { lane: SproutedLane; quest: string }[] = [];
	const untold: { lane: SproutedLane; why: string }[] = [];
	const idle: SproutedLane[] = [];
	const ending: { lane: SproutedLane; quest: string }[] = [];
	const unanswered: SproutedLane[] = [];
	const unasked: SproutedLane[] = [];
	const outcome = {
		ended,
		refused,
		working,
		untold,
		idle,
		ending,
		unanswered,
		unasked,
	};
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
	for (const lane of lanes) {
		const stands = laneStands(lane, asking.present(), asking.questEnded);
		if (stands.as === "working") working.push({ lane, quest: stands.quest });
		else if (stands.as === "ending") ending.push({ lane, quest: stands.quest });
		else if (stands.as === "idle") idle.push(lane);
		else if (stands.as === "untold") untold.push({ lane, why: stands.why });
		else if (asking.goOn !== undefined && !asking.goOn()) unasked.push(lane);
		else {
			const end = await endOne(asking, lane);
			if (end === "ended") ended.push(lane);
			else if (end === "unanswered") unanswered.push(lane);
			else refused.push({ lane, why: end.why });
		}
	}
	return outcome;
}

/**
 * End one lane as its starter: ended where the node names the hold
 * asked, unanswered where it said nothing (it may have taken the ask
 * and be ending the lane still), else why not.
 */
async function endOne(
	asking: LanesAsking,
	lane: SproutedLane,
): Promise<"ended" | "unanswered" | { why: string }> {
	const line = await asking.ask({ EndStarted: { held: lane.held } });
	if (line === undefined) return "unanswered";
	const answer = readLine(line);
	if (!isRecord(answer)) return { why: "its node answered what doesn't read" };
	if (typeof answer.Err === "string") return { why: plain(answer.Err) };
	const done = isRecord(answer.Ok) ? answer.Ok.Ended : undefined;
	if (isRecord(done) && done.held === lane.held) return "ended";
	return { why: "its node answered what doesn't read as an end of it" };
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

/**
 * A node's own words on one line, cleaned as every other quote of a
 * node's words is (shown-line.ts) and cut to what a sentence can
 * carry: they are quoted into an answer a session reads and into its
 * quest's log.
 */
function plain(words: string): string {
	return shownLines(words.replace(/\s+/gu, " "), MOST_WHY);
}

/** A quest's name as a sentence may carry it. */
const QUEST = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

/** ` NAME` where a cell's word for its quest is a name, else nothing: it is a presence's free text. */
function shown(quest: string): string {
	return QUEST.test(quest) ? ` ${quest}` : "";
}

/** A lane by its cell's address where it has one, and its hold and machine. */
function named(lane: SproutedLane): string {
	const where = `hold ${lane.held} on ${lane.machine}`;
	return lane.address === undefined ? where : `${lane.address} (${where})`;
}

/** What is said after the lanes left: whose they are now. */
const NOTHING_OWED =
	"Each lane left is a cell of its own and ends with its own work; nothing is owed for it here.";

/**
 * What a quest's end says of the lanes its session sprouted, or nothing
 * where it sprouted none: each ended, each left and why, and each
 * nothing could be told of. A session tidying up after its conclude
 * reads these words, so they hand it no call that ends another cell.
 */
export function lanesSaid(outcome: LanesOutcome): string | undefined {
	if (outcome.cantTell !== undefined) {
		return `This machine's node did not say which lanes this session sprouted (${outcome.cantTell}), so none was ended; nothing is owed for that here.`;
	}
	const said: string[] = [];
	if (outcome.ended.length > 0) {
		said.push(
			`Ended, as their starter, the lanes this session sprouted whose own quest is ended: ${outcome.ended.map(named).join(", ")}.`,
		);
	}
	const left: string[] = [];
	for (const { lane, quest } of outcome.working) {
		left.push(`${named(lane)} has open work on its quest${shown(quest)}`);
	}
	for (const lane of outcome.idle ?? []) {
		left.push(`${named(lane)} has no quest loaded yet`);
	}
	for (const { lane, quest } of outcome.ending ?? []) {
		left.push(
			`${named(lane)} is mid-turn on its ended quest${shown(quest)} and ends itself`,
		);
	}
	for (const { lane, why } of outcome.untold) {
		left.push(`${named(lane)} can't be told of (${why})`);
	}
	for (const lane of outcome.unasked ?? []) {
		left.push(
			`${named(lane)} was never asked of, since this end ran out of time or was stopped`,
		);
	}
	for (const { lane, why } of outcome.refused) {
		left.push(`${named(lane)} was refused its end by the node (${why})`);
	}
	for (const lane of outcome.unanswered ?? []) {
		left.push(
			`${named(lane)} was asked to end and the node has not answered, so it may still end`,
		);
	}
	if (left.length > 0) {
		said.push(
			`Left, of the lanes this session sprouted: ${left.join("; ")}. ${NOTHING_OWED}`,
		);
	}
	return said.length > 0 ? said.join(" ") : undefined;
}
