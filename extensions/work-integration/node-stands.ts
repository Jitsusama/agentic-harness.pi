/**
 * Asks the machine's node how the sessions trees were cut for stand,
 * for whatever takes trees whose owners have ended
 * (lib/core/work/node-stands.ts).
 *
 * The node's own reader is run over the folder of tree records, once
 * for each realm's node this machine runs: at the worker socket that
 * node serves in the folder a machine lays for them, as a room and a
 * desk on NixOS have, and where it serves none, as on a Mac, at the
 * node's own socket. Which realms those are is read as the mesh reads
 * them, the session's own among them, and the folder is fixed. What
 * comes back as how sessions stand only ever keeps a tree, so a
 * reader that is missing, too old to know the ask, refuses, runs long
 * or answers what isn't read here changes nothing: the trees are
 * judged as without it, and the sweep's line says why for that run.
 *
 * The same answers, record by record, are what a tree its quest claims
 * until spent is counted spent by (lib/core/work/node-frees.ts). They
 * are passed on for that only where every node answered whole and the
 * word was asked for as one that may free a tree must be
 * (node-word-frees.ts). Sound so, they are passed on a second time
 * whatever the owner's switch says, as the word a claimed tree's work
 * is put aside by: the switch guards only the tree taken outright.
 */

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../../lib/core/exec/index.ts";
import type { UseSigns } from "../../lib/core/work/in-use.ts";
import { type ClaimSaid, claimsIn } from "../../lib/core/work/node-frees.ts";
import {
	nodeWordFreesOn,
	SWITCHED_OFF,
} from "../../lib/core/work/node-frees-config.ts";
import {
	type NodeBlind,
	type NodeStands,
	type Standing,
	standingsIn,
	standingsTogether,
} from "../../lib/core/work/node-stands.ts";
import { doneNames, handoverOf } from "../../lib/internal/carry/handover.ts";
import {
	type UnseenLook,
	unseenLook,
} from "../../lib/internal/carry/left-unseen.ts";
import { carriedAway } from "../../lib/internal/carry/went.ts";
import { WORKER_SOCKET_FOLDER } from "../../lib/internal/fence/fence-worker-socket.ts";
import {
	thisMachine,
	thisMachineRead,
} from "../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import { treeRecordDir } from "../../lib/internal/work-records.ts";
import {
	homeNodeSocket,
	nodeSocket,
	nodeSockets,
} from "../../lib/mesh/node.ts";
import {
	freesNothingFor,
	nodesReader,
	type WordAsked,
} from "./node-word-frees.ts";

/** How long one node's reader has to answer. */
const READ_WITHIN_MS = 20_000;

/**
 * How much of a reader's answer is held, a quarter of what a command's
 * output may come to unasked, since a host other conversations share
 * holds it and a machine in two realms holds two. A line is a record,
 * a few hundred characters; a machine has held 1,419 records and the
 * reader refuses a folder of more than 65,536.
 */
const ANSWER_CHARS = 32 * 1024 * 1024;

/**
 * How long an answer stands once it came before it is asked for again.
 * A sweep asks once a run; `work tidy` and `work reclaim` ask for each
 * survey, several to one call.
 */
const STANDS_FOR_MS = 30_000;

/** How many quests' handovers are listed at once. */
const LISTED_AT_ONCE = 32;

/** What the reading stands on, each its own on this machine by default. */
export interface NodeReading {
	/** Runs the node's reader. */
	exec?: Exec;
	/** The socket to ask each realm's node this machine runs at. */
	sockets?: () => readonly string[];
	/** The folder of tree records the reader is given. */
	records?: string;
	/** The folder holding each quest's scratch folder. */
	workspaces?: string;
	/** This machine, as its carries name their handover. */
	here?: string;
	/** The time now, in milliseconds since the epoch. */
	now?: () => number;
	/** The node's reader the system's own profile holds, where it holds one. */
	reader?: () => string | undefined;
	/** The sockets of this session's realm's node and of home's. */
	own?: () => readonly string[];
	/** Why a word asked for so frees no tree, or nothing where it may. */
	freesNothing?: (asked: WordAsked) => string | undefined;
	/** Whether this machine's config lets the node's word free a tree. */
	switchedOn?: () => Promise<boolean>;
	/** The folder the machine lays worker sockets in, one a realm. */
	workerFolder?: string;
}

/** The sockets of this session's realm's node and of home's, where named. */
function ownSockets(): string[] {
	return [nodeSocket(), homeNodeSocket()].flatMap((socket) =>
		socket === undefined ? [] : [socket],
	);
}

/** One node's answer: how its sessions stand, and its records where read. */
interface OneAnswer {
	stands: ReadonlyMap<string, Standing>;
	/** Its records line by line, where each reads as one. */
	claims?: ClaimSaid[];
}

/**
 * The socket to ask each node at, given each realm's own socket: its
 * worker socket in `folder` where one stands there, else its own where
 * that stands, and none for a realm with neither.
 */
export function socketsToAsk(
	own: readonly string[],
	folder: string = WORKER_SOCKET_FOLDER,
): string[] {
	return own.flatMap((socket) => {
		const worker = join(folder, `${basename(socket, ".sock")}-worker.sock`);
		if (existsSync(worker)) return [worker];
		return existsSync(socket) ? [socket] : [];
	});
}

/** The first line of what a reader said as it failed, cut to a line's length. */
function firstLine(text: string): string {
	return (text.trim().split("\n")[0] ?? "").slice(0, 160);
}

/** Why a word frees nothing where a node's answer is read only to keep by. */
const RECORDS_UNREAD = "a node's answer isn't read record by record here";

/** One node's answer, or why it isn't read. */
async function readOne(
	exec: Exec,
	reader: string,
	records: string,
	socket: string,
): Promise<OneAnswer | string> {
	let ran: ExecResult;
	try {
		ran = await exec(reader, [
			"claims",
			records,
			"--socket",
			socket,
			"-o",
			"json",
		]);
	} catch (error) {
		// A reader that can't be run at all keeps nothing, as one that
		// failed does: the sweep goes on as without it.
		const why = error instanceof Error ? error.message : String(error);
		return `the node's reader at ${socket} couldn't be run: ${firstLine(why)}`;
	}
	if (ran.code === EXIT_TIMED_OUT) {
		return `the node's reader at ${socket} ran past ${READ_WITHIN_MS / 1000} s`;
	}
	if (ran.code !== 0) {
		return `the node's reader at ${socket} failed (exit ${ran.code}): ${firstLine(ran.stderr)}`;
	}
	const read = standingsIn(ran.stdout);
	if (typeof read === "string") {
		return `the node's reader at ${socket} answered what isn't read here: ${read}`;
	}
	const claims = claimsIn(ran.stdout);
	return { stands: read, ...(claims === undefined ? {} : { claims }) };
}

/** What is asked of every node at once. */
type Asking = Required<
	Pick<
		NodeReading,
		| "sockets"
		| "reader"
		| "own"
		| "freesNothing"
		| "switchedOn"
		| "workerFolder"
	>
>;

/** Every node's answer from `reader`, in the order of `sockets`. */
function readEach(
	exec: Exec,
	reader: string,
	records: string,
	sockets: readonly string[],
): Promise<(OneAnswer | string)[]> {
	return Promise.all(
		sockets.map((socket) => readOne(exec, reader, records, socket)),
	);
}

/**
 * The realm of the node asked at `socket`, as the socket is named: a
 * worker socket in `folder`, the one the machine lays them in, is its
 * realm's name and `-worker`, and a node's own is its realm's name
 * whole, which may itself end so.
 */
function realmAt(socket: string, folder: string): string {
	const name = basename(socket, ".sock");
	return dirname(socket) === folder ? name.replace(/-worker$/, "") : name;
}

/**
 * What a run says of the nodes the system's own reader, `sealed`,
 * couldn't read among `answers`, its own of each of `sockets`: which
 * they were, and what the rest said record by record where nothing
 * else would have kept their word from freeing. Where it read none, or
 * what else stands in the way can't be told, it names the nodes and no
 * more: the telling never costs the reading that keeps trees.
 */
async function blindTo(
	answers: readonly (OneAnswer | string)[],
	sockets: readonly string[],
	sealed: string,
	asking: Asking,
): Promise<NodeBlind> {
	const nodes = answers.flatMap((one, at) =>
		typeof one === "string"
			? [{ realm: realmAt(sockets[at] ?? "", asking.workerFolder), why: one }]
			: [],
	);
	const read = answers.filter((one) => typeof one !== "string");
	if (read.length === 0) return { nodes };
	const claims = read.flatMap((one) => (one.claims ? [one.claims] : []));
	try {
		const besides =
			claims.length < read.length
				? RECORDS_UNREAD
				: (asking.freesNothing({
						reader: sealed,
						sockets,
						own: asking.own(),
					}) ?? ((await asking.switchedOn()) ? undefined : SWITCHED_OFF));
		return {
			nodes,
			...(besides === undefined ? { restSaid: claims } : { besides }),
		};
	} catch {
		// What else stands in the way wasn't told, so no count is taken.
		return { nodes };
	}
}

/** Every node's answer as one, and why the first that wasn't read wasn't. */
async function readAll(
	exec: Exec,
	records: string,
	asking: Asking,
): Promise<NodeStands> {
	const sockets = asking.sockets();
	if (sockets.length === 0) {
		const none = "no node's socket stands on this machine";
		return { stands: new Map(), unread: none, unfreed: none };
	}
	// The system's own reader is the one whose word may free, so it is
	// run where there is one, by where it truly lies. Where it reads
	// less than every node, as one older than the ask does, the reader
	// the search path finds is run instead, as before: its word keeps
	// what the other couldn't, and frees nothing.
	const sealed = asking.reader();
	let reader = sealed;
	let answers =
		sealed === undefined
			? undefined
			: await readEach(exec, sealed, records, sockets);
	const short = answers?.find((one) => typeof one === "string");
	const bySealed = answers;
	if (answers === undefined || short !== undefined) {
		reader = undefined;
		answers = await readEach(exec, "mycelium", records, sockets);
	}
	// What the system's own reader did read is said beside the node it
	// couldn't, and frees nothing: the node not read may hold a session
	// the others watched leave. Told once every node was asked to keep
	// by.
	const blind =
		sealed === undefined || bySealed === undefined || short === undefined
			? undefined
			: await blindTo(bySealed, sockets, sealed, asking);
	const read = answers.filter((one) => typeof one !== "string");
	const unread = answers.find((one) => typeof one === "string");
	// A word that frees is every node's, whole: one unread, or read only
	// far enough to keep by, frees nothing that run.
	const claims = read.flatMap((one) => (one.claims ? [one.claims] : []));
	const unsound =
		typeof short === "string"
			? `the system's own reader wasn't read: ${short}`
			: typeof unread === "string"
				? unread
				: claims.length < read.length
					? RECORDS_UNREAD
					: asking.freesNothing({ reader, sockets, own: asking.own() });
	// The switch is read last and only where all else is sound, so a
	// machine it is off on still says what else stands in the way.
	const unfreed =
		unsound ?? ((await asking.switchedOn()) ? undefined : SWITCHED_OFF);
	return {
		stands: standingsTogether(read.map((one) => one.stands)),
		...(typeof unread === "string" ? { unread } : {}),
		...(unfreed === undefined ? { answers: claims } : { unfreed }),
		// Sound whatever the switch says: what a claimed tree's work is
		// put aside by, which takes nothing outright.
		...(unsound === undefined ? { whole: claims } : {}),
		...(blind === undefined ? {} : { blind }),
	};
}

/** A folder's entries, or none where it isn't there or can't be listed. */
async function entriesOf(folder: string): Promise<string[]> {
	try {
		return await readdir(folder);
	} catch {
		// No such folder, or not ours to list: it marks no session.
		return [];
	}
}

/**
 * The sessions a handover on this machine marks as having left alive:
 * each a done file names in a quest's handover for this machine, that
 * reads as that session's own and that hasn't come back since
 * (lib/internal/carry/went.ts). A name alone marks none: a quest's
 * scratch takes files from commands run under a fence, and a done file
 * stays once its session is back, so believing names kept the trees of
 * every session that ever left. Only the sessions a done file names
 * here are asked after, so a machine nothing was carried from reads
 * each quest's one folder and no more.
 */
async function leftAlive(
	workspaces: string,
	here: string,
	now: number,
): Promise<ReadonlySet<string>> {
	const quests = await entriesOf(workspaces);
	const named = new Set<string>();
	for (let from = 0; from < quests.length; from += LISTED_AT_ONCE) {
		const found = await Promise.all(
			quests
				.slice(from, from + LISTED_AT_ONCE)
				.map((quest) => entriesOf(handoverOf(workspaces, quest, here))),
		);
		for (const one of found.flatMap(doneNames)) named.add(one);
	}
	return new Set(
		[...named].filter(
			(session) =>
				carriedAway({ workspaces, session, here, now }) !== undefined,
		),
	);
}

/**
 * `read`, asked again only once its last answer came `STANDS_FOR_MS`
 * ago: counted from the answer, so a reader that takes its whole time
 * isn't run again the moment it ends, and one still running is never
 * run beside itself.
 */
function standingFor<T>(
	now: () => number,
	read: () => Promise<T>,
): () => Promise<T> {
	let last: { came?: number; answer: Promise<T> } | undefined;
	return () => {
		const stale =
			last?.came !== undefined && now() - last.came >= STANDS_FOR_MS;
		if (last === undefined || stale) {
			const asked: { came?: number; answer: Promise<T> } = { answer: read() };
			const came = () => {
				asked.came = now();
			};
			asked.answer.then(came, came);
			last = asked;
		}
		return last.answer;
	};
}

/** The node's signs of a tree in use, read as `reading` says. */
export function nodeSigns(
	reading: NodeReading = {},
): Required<
	Pick<UseSigns, "nodeStands" | "leftAlive" | "leftUnseen" | "unseenLook">
> {
	const exec =
		reading.exec ??
		spawnExec({ timeoutMs: READ_WITHIN_MS, maxOutputChars: ANSWER_CHARS });
	const now = reading.now ?? Date.now;
	// The name is read strictly: a record that is there and can't be
	// read would answer the hostname, under which a machine its node
	// names otherwise filed no carry.
	const look = (): UnseenLook => {
		let here: string;
		try {
			here = reading.here ?? thisMachineRead();
		} catch {
			return () => "this machine's name can't be read";
		}
		return unseenLook(reading.workspaces ?? questWorkspacesRoot(), here);
	};
	return {
		nodeStands: standingFor(now, () =>
			readAll(exec, reading.records ?? treeRecordDir(), {
				sockets: reading.sockets ?? (() => socketsToAsk(nodeSockets())),
				reader: reading.reader ?? nodesReader,
				own: reading.own ?? ownSockets,
				freesNothing: reading.freesNothing ?? freesNothingFor,
				switchedOn: reading.switchedOn ?? nodeWordFreesOn,
				workerFolder: reading.workerFolder ?? WORKER_SOCKET_FOLDER,
			}),
		),
		leftAlive: standingFor(now, () =>
			leftAlive(
				reading.workspaces ?? questWorkspacesRoot(),
				reading.here ?? thisMachine(),
				now(),
			),
		),
		// Read afresh at each ask, never from an answer that stands: a
		// carry begun since the last look is what it is asked for.
		leftUnseen: (session, quests) => look()(session, quests),
		unseenLook: look,
	};
}
