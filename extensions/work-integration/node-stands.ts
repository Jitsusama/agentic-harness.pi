/**
 * Asks the machine's node how the sessions trees were cut for stand,
 * for whatever takes trees whose owners have ended
 * (lib/core/work/node-stands.ts).
 *
 * The node's own reader is run over the folder of tree records, once
 * for each realm's node this machine runs, at that node's worker socket
 * where the machine lays it, never at one an environment names. What
 * comes back only ever keeps a tree, so a reader that is missing, too
 * old to know the ask, refuses, runs long or answers what isn't read
 * here changes nothing: the trees are judged as without it, and the
 * sweep's line says why once for that run.
 */

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../../lib/core/exec/index.ts";
import type { UseSigns } from "../../lib/core/work/in-use.ts";
import {
	type NodeStands,
	type Standing,
	standingsIn,
	standingsTogether,
} from "../../lib/core/work/node-stands.ts";
import { doneNames, HANDOVER } from "../../lib/internal/carry/handover.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import { treeRecordDir } from "../../lib/internal/work-records.ts";
import { nodeSockets } from "../../lib/mesh/node.ts";

/** How long one node's reader has to answer. */
const READ_WITHIN_MS = 20_000;

/**
 * How much of a reader's answer is held: a line a record, and a machine
 * has held 1,419 records, so a megabyte would cut a larger one short.
 */
const ANSWER_CHARS = 64 * 1024 * 1024;

/**
 * How long an answer stands before it is asked again. One sweep asks
 * for each tree a quest claims as it comes to take it, and each asking
 * runs the reader over every record.
 */
const STANDS_FOR_MS = 30_000;

/** Where a machine lays each realm's worker socket. */
const WORKER_SOCKETS = "/run/mycelium";

/** What a carry's other machine lays beside a done file once it started. */
const STARTED = ".started";

/** How many quests' handovers are listed at once. */
const LISTED_AT_ONCE = 32;

/** What the reading stands on, each its own on this machine by default. */
export interface NodeReading {
	/** Runs the node's reader. */
	exec?: Exec;
	/** The worker socket of each realm's node this machine runs. */
	sockets?: () => readonly string[];
	/** The folder of tree records the reader is given. */
	records?: string;
	/** The folder holding each quest's scratch folder. */
	workspaces?: string;
	/** This machine, as its carries name their handover. */
	here?: string;
	/** The time now, in milliseconds since the epoch. */
	now?: () => number;
}

/** A stub: each realm's worker socket in `folder`, where one stands. */
export function socketsToAsk(
	own: readonly string[],
	folder: string = WORKER_SOCKETS,
): string[] {
	return own
		.map((socket) => join(folder, `${basename(socket, ".sock")}-worker.sock`))
		.filter((socket) => existsSync(socket));
}

/** The first line of what a reader said as it failed, cut to a line's length. */
function firstLine(text: string): string {
	return (text.trim().split("\n")[0] ?? "").slice(0, 160);
}

/** One node's answer, or why it isn't read. */
async function readOne(
	exec: Exec,
	records: string,
	socket: string,
): Promise<ReadonlyMap<string, Standing> | string> {
	let ran: ExecResult;
	try {
		ran = await exec("mycelium", [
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
	return typeof read === "string"
		? `the node's reader at ${socket} answered what isn't read here`
		: read;
}

/** Every node's answer as one, and why the first that wasn't read wasn't. */
async function readAll(
	exec: Exec,
	records: string,
	sockets: readonly string[],
): Promise<NodeStands> {
	if (sockets.length === 0) {
		return {
			stands: new Map(),
			unread: "this machine lays no node's worker socket",
		};
	}
	const answers = await Promise.all(
		sockets.map((socket) => readOne(exec, records, socket)),
	);
	const unread = answers.find((one) => typeof one === "string");
	return {
		stands: standingsTogether(answers.filter((one) => typeof one !== "string")),
		...(typeof unread === "string" ? { unread } : {}),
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

/** The sessions the handovers of one quest mark, on any machine's side. */
async function markedIn(scratch: string): Promise<string[]> {
	const handover = join(scratch, HANDOVER);
	const marked: string[] = [];
	for (const machine of await entriesOf(handover)) {
		const listing = await entriesOf(join(handover, machine));
		marked.push(
			...doneNames(listing),
			...listing
				.filter((name) => name.endsWith(STARTED))
				.map((name) => name.slice(0, -STARTED.length)),
		);
	}
	return marked;
}

/**
 * The sessions a handover on this machine marks as having left alive:
 * each with a done file it wrote as it left, or the mark another
 * machine lays once it started there, in any quest's handover.
 */
async function leftAlive(workspaces: string): Promise<ReadonlySet<string>> {
	const quests = await entriesOf(workspaces);
	const marked = new Set<string>();
	for (let from = 0; from < quests.length; from += LISTED_AT_ONCE) {
		const found = await Promise.all(
			quests
				.slice(from, from + LISTED_AT_ONCE)
				.map((quest) => markedIn(join(workspaces, quest))),
		);
		for (const one of found.flat()) marked.add(one);
	}
	return marked;
}

/** `read`, asked again only once its last answer is `STANDS_FOR_MS` old. */
function standingFor<T>(
	now: () => number,
	read: () => Promise<T>,
): () => Promise<T> {
	let last: { at: number; answer: Promise<T> } | undefined;
	return () => {
		const at = now();
		if (last === undefined || at - last.at >= STANDS_FOR_MS) {
			last = { at, answer: read() };
		}
		return last.answer;
	};
}

/** The node's signs of a tree in use, read as `reading` says. */
export function nodeSigns(
	reading: NodeReading = {},
): Required<Pick<UseSigns, "nodeStands" | "leftAlive">> {
	const exec =
		reading.exec ??
		spawnExec({ timeoutMs: READ_WITHIN_MS, maxOutputChars: ANSWER_CHARS });
	const now = reading.now ?? Date.now;
	return {
		nodeStands: standingFor(now, () =>
			readAll(
				exec,
				reading.records ?? treeRecordDir(),
				(reading.sockets ?? (() => socketsToAsk(nodeSockets())))(),
			),
		),
		leftAlive: standingFor(now, () =>
			leftAlive(reading.workspaces ?? questWorkspacesRoot()),
		),
	};
}
