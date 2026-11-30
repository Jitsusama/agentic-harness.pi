/**
 * Finds and ends what a conversation's tools left running.
 *
 * pi starts each bash command as a process group of its own, built from the
 * conversation's environment, and kills that group only when the command is
 * aborted or times out. A stop, or a host killed outright, leaves it running,
 * so the next start would report a tool cut off while it carried on. Each
 * conversation's environment carries markers naming it, its host's key and
 * the host process that owns it, which every child and descendant inherits.
 * Reaping one conversation finds every process carrying its marker and kills
 * its group; reaping what a host left behind, at the next start under its
 * key, finds every process under that key whose owning host no longer runs,
 * whatever conversation it was for, held or not. A host holds its key alone,
 * so another live host's children are never touched. A reused pid carries no marker, so it is never mistaken for a
 * child, and an owner is its pid and the tick it started at, which no later
 * process with that pid shares. Linux's /proc is the process table, and
 * on a Mac, which has none, `ps` is (darwin-process-table.ts). Where
 * neither reads, nothing is reaped, and its host says so as it starts.
 *
 * A command a move or a release handed to another process runs on under
 * the marks of the conversation that started it, so it is spared until
 * its end is said (`carriedCalls`, lib/internal/shell/kept.ts): every
 * process carrying the call's own mark, whatever group it moved to, as
 * `timeout` does, and its shell's group. What a park kept of what ended
 * calls left (left-running.ts) is spared the same way, by its call's mark.
 *
 * A process moved out on purpose, to a cgroup outside the host's own and
 * outside the slice `JOBS_CGROUP` puts work in, is spared too
 * (`movedOut`, lib/internal/shell/reap.ts). The rest of a group holding a
 * spared process die one by one, so killing the group doesn't take it.
 *
 * A busy machine holds thousands of processes, and their environments tens
 * of megabytes, so the table is read without holding the host's one loop,
 * a few files at a time, and only an environment that mentions the marker
 * sought is parsed. A start reaps every conversation it resumes, so it
 * reads the table once (`markedByConversation`) and each reap first looks
 * only at what that reading named for it: on 18 November a start of 81
 * read it 81 times, about 14 MB each, and its reaps grew from half a
 * second each to six.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { callNamed } from "../../lib/internal/shell/darwin-ps.ts";
import {
	type CarriedCalls,
	carriedCalls,
} from "../../lib/internal/shell/kept.ts";
import {
	CALL_VARIABLE,
	movedOut,
	unifiedCgroup,
} from "../../lib/internal/shell/reap.ts";
import { darwinProcessTable, TableUnread } from "./darwin-process-table.ts";

/** The variable naming the conversation a process was started for. */
export const CONVERSATION_MARKER = "PI_HOST_CONVERSATION";

/** The variable naming the key of the host whose conversation started a process. */
export const KEY_MARKER = "PI_HOST_KEY";

/** The variable naming the host process whose conversation started a process. */
export const OWNER_MARKER = "PI_HOST_OWNER";

/** How many times reaping looks again, for a child forked while it killed. */
const MOST_PASSES = 3;

/** How many environments reaping reads at once, leaving the rest of the host's file work room between. */
const READ_AT_ONCE = 32;

/** Where the group sits after a stat line's command: state, parent, group. */
const GROUP_FIELD = 2;

/** Where the start time sits after a stat line's command, in clock ticks since boot. */
const START_FIELD = 19;

/** The process table reaping reads and the kill it sends. */
export interface ProcessTable {
	/** This process's own id, never reaped. */
	readonly self: number;
	/**
	 * Every process id the table holds; a Mac's throws `TableUnread` where
	 * `ps` failed for the moment, which a reap waits on rather than reading
	 * as none.
	 */
	pids(): readonly number[] | Promise<readonly number[]>;
	/**
	 * A process's environment, or undefined once it is gone or unreadable. A
	 * table may answer undefined too for one whose environment never mentions
	 * `mentioning`, sparing the parse; reaping checks what it answers exactly.
	 * A Mac's throws `TableUnread` where `ps` failed to look for the moment.
	 */
	environ(
		pid: number,
		mentioning?: string,
	): Promise<Readonly<Record<string, string>> | undefined>;
	/** A process's group, or undefined once it is gone. */
	group(pid: number): number | undefined;
	/** A process's cgroup, or undefined once it is gone or unreadable. */
	cgroup(pid: number): string | undefined;
	/** When a process started, in ticks since boot, or undefined once it is gone. */
	started(pid: number): number | undefined;
	/**
	 * A process's command line, or undefined once it is gone or can't be
	 * read: a Mac's table says it, since there a call's shell carries its
	 * mark there rather than in an environment `ps` shows.
	 */
	command?(pid: number): string | undefined;
	/** Kill a whole group, or one process when the group is this one's own. */
	kill(target: { group: number } | { pid: number }): void;
	/**
	 * Whether the machine keeps no such table at all, as a Mac keeps no
	 * /proc; a table that says nothing keeps one.
	 */
	absent?(): boolean;
	/**
	 * Whether a read may fail for a moment where the next answers, as a
	 * Mac's `ps` run may, so a start it can't say is no proof the table
	 * can't say one.
	 */
	readonly readsMayFail?: true;
}

/** What was killed: whole groups, and lone processes in the host's own group. */
export interface Reaped {
	readonly groups: number[];
	readonly pids: number[];
	/** It ended nothing more, since the table or a kept call's file failed to read for the moment. */
	readonly waited?: true;
}

/** What a caller says of a reap that waited, which the next reap retries. */
export const REAP_WAITED =
	"The process table or a kept call's file failed to read for the moment, so this reap ended nothing more rather than guess whom to spare";

/** The host a conversation runs under: its key, and its process's owner mark. */
export interface HostMark {
	readonly key: string;
	readonly mark: string;
}

/** The environment entries that mark a process as one conversation's, under the host that owns it. */
export function conversationMarker(
	sessionId: string,
	owner: HostMark,
): Record<string, string> {
	return {
		[CONVERSATION_MARKER]: sessionId,
		[KEY_MARKER]: owner.key,
		[OWNER_MARKER]: owner.mark,
	};
}

/**
 * This process's mark as an owner: its pid and the tick it started at
 * (on a Mac, the second). Where the machine keeps no table, no reap
 * reads the mark back, so it takes the moment this process began, in
 * milliseconds. A table that is there but can't say, as an empty /proc
 * on Linux, refuses it.
 *
 * A table whose reads may fail for a moment, as a Mac's `ps` may, is
 * asked again, and where it never says, the host takes the mark for no
 * table rather than refusing to start: that mark always reads as its own
 * (`runs`), so nothing of this host's is taken for a dead one's.
 */
export function ownerMark(table: ProcessTable = processTable()): string {
	for (let tried = 0; tried < MARK_TRIES; tried += 1) {
		const started = table.started(table.self);
		if (started !== undefined) return `${table.self}:${started}`;
	}
	if (table.readsMayFail || !readsProcesses(table))
		return unreadMark(table.self);
	throw new Error("The host cannot read when its own process started");
}

/** How many times a host asks its own start before taking what the table says of it. */
const MARK_TRIES = 3;

/** The mark a process gives itself where the table can't say when it started. */
function unreadMark(self: number): string {
	return `${self}:${Math.round(performance.timeOrigin)}`;
}

/**
 * Whether the machine keeps a process table at all: Linux keeps /proc,
 * and a Mac one `ps` reads; a Mac whose `ps` can't say when this process
 * started keeps none, so nothing is ever reaped there. An empty /proc still
 * counts as one, so its host refuses to start rather than reap nothing.
 */
export function readsProcesses(table: ProcessTable = processTable()): boolean {
	return !(table.absent?.() ?? false);
}

/** What a host says once as it starts where the machine keeps no process table. */
export const NO_PROC_NOTICE =
	"This machine has no /proc, and no ps that reads this process, so no conversation's tool processes are ever ended: what a stop, a close or a restart leaves running runs on until someone ends it";

/**
 * This process's owner mark as its host starts, saying once, where the
 * machine keeps no process table, that nothing its conversations' tools
 * leave running is ever ended.
 */
export function markAsOwner(
	report: (said: string) => void,
	table: ProcessTable = processTable(),
): string {
	const mark = ownerMark(table);
	if (!readsProcesses(table)) report(NO_PROC_NOTICE);
	return mark;
}

/** What reaping looks for: the text a marked environment holds, and the exact test it must pass. */
interface Sought {
	readonly mentioning: string;
	readonly chosen: (environ: Readonly<Record<string, string>>) => boolean;
}

/**
 * Kill every process group holding a process this conversation's tools
 * started, answering the groups and lone processes it killed.
 */
export async function reapToolChildren(
	sessionId: string,
	table: ProcessTable = processTable(),
	spared?: CarriedCalls,
	among?: readonly number[],
): Promise<Reaped> {
	return reapWhere(
		conversationSought(sessionId),
		table,
		spared ?? (await carriedCalls()),
		among,
	);
}

/**
 * The processes other than this one carrying each conversation's marker,
 * by conversation, from one reading of the table. A reap given one
 * conversation's (`among`) looks first at those alone, which holds only
 * while nothing of that conversation has started since, as at a start
 * before pi builds it.
 */
export async function markedByConversation(
	table: ProcessTable = processTable(),
): Promise<Map<string, number[]>> {
	const byConversation = new Map<string, number[]>();
	const found = await markedWhere(
		{
			mentioning: `${CONVERSATION_MARKER}=`,
			chosen: (environ) => environ[CONVERSATION_MARKER] !== undefined,
		},
		table,
	);
	for (const [pid, environ] of found) {
		const sessionId = environ[CONVERSATION_MARKER];
		if (sessionId === undefined) continue;
		const pids = byConversation.get(sessionId) ?? [];
		pids.push(pid);
		byConversation.set(sessionId, pids);
	}
	return byConversation;
}

/**
 * Kill every process group holding a process a host under this key started
 * and no longer runs, answering what it killed. Nothing else would end them:
 * a host that does not resume their conversation never reaps it by name.
 * A conversation `held` names is left alone, as one a child host is
 * starting for, which reaps its own as it resumes.
 */
export async function reapLeftBehind(
	key: string,
	table: ProcessTable = processTable(),
	sparedOr?: CarriedCalls,
	held: (sessionId: string) => boolean = () => false,
): Promise<Reaped> {
	const spared = sparedOr ?? (await carriedCalls());
	return reapWhere(
		{
			mentioning: `${KEY_MARKER}=${key}`,
			chosen: (environ) => {
				const owner = environ[OWNER_MARKER];
				const conversation = environ[CONVERSATION_MARKER];
				return (
					environ[KEY_MARKER] === key &&
					owner !== undefined &&
					!(conversation !== undefined && held(conversation)) &&
					!runs(owner, table)
				);
			},
		},
		table,
		spared,
	);
}

/**
 * The marks of the bash calls whose processes still carry the
 * conversation's marker: what its calls left running, once none runs.
 * What an extension started carries no call's mark, so it is left out.
 * So is a call carried to the next host, which still runs, and the call
 * named in the environment the conversation's commands start from (the
 * conversation's own, read through process.env inside its scope), as a
 * host started inside a bash call hands its own on: every child carries
 * that mark, whichever call started it.
 *
 * On a Mac, Apple's programs show `ps` no environment, so a call whose
 * tree is only those for the moment (a loop in its sleep) is read from
 * the comment its shell's command line ends with, which a subshell shows
 * too. That names no conversation, so a mark a visible process ties to
 * another is left out; one none ties is kept, sparing more, never less.
 */
export async function callsLeftRunning(
	sessionId: string,
	table: ProcessTable = processTable(),
	carriedOr?: CarriedCalls,
): Promise<Set<string>> {
	const carried = carriedOr ?? (await carriedCalls());
	const inherited = process.env[CALL_VARIABLE];
	const leftBy = (mark: string | undefined): mark is string =>
		mark !== undefined &&
		mark !== "" &&
		mark !== inherited &&
		!carried.marks.has(mark);
	const marks = new Set<string>();
	const command = table.command?.bind(table);
	if (command === undefined) {
		for (const environ of (
			await markedWhere(conversationSought(sessionId), table)
		).values()) {
			const mark = environ[CALL_VARIABLE];
			if (leftBy(mark)) marks.add(mark);
		}
		return marks;
	}
	const pids = await table.pids();
	const others = new Set<string>();
	for (const environ of (
		await markedWhere(CALL_SOUGHT, table, pids)
	).values()) {
		const mark = environ[CALL_VARIABLE];
		if (!leftBy(mark)) continue;
		if (environ[CONVERSATION_MARKER] === sessionId) marks.add(mark);
		else others.add(mark);
	}
	for (const pid of pids) {
		if (pid === table.self) continue;
		const named = callNamed(command(pid) ?? "");
		if (leftBy(named) && !others.has(named)) marks.add(named);
	}
	return marks;
}

/** The processes carrying any bash call's mark. */
const CALL_SOUGHT: Sought = {
	mentioning: `${CALL_VARIABLE}=`,
	chosen: (environ) => environ[CALL_VARIABLE] !== undefined,
};

/** Every process other than this one carrying the conversation's marker. */
export async function marked(
	sessionId: string,
	table: ProcessTable,
): Promise<number[]> {
	return [...(await markedWhere(conversationSought(sessionId), table)).keys()];
}

/** The processes carrying one conversation's marker. */
function conversationSought(sessionId: string): Sought {
	return {
		mentioning: `${CONVERSATION_MARKER}=${sessionId}`,
		chosen: (environ) => environ[CONVERSATION_MARKER] === sessionId,
	};
}

/**
 * Whether the host an owner mark names still runs as the same process.
 * The mark this process gave itself where the table couldn't say its
 * start runs while it does, though a table answering later reads a start
 * that differs from it: else a Mac host whose `ps` failed as it started
 * would take its own conversations' processes for a dead host's.
 */
function runs(owner: string, table: ProcessTable): boolean {
	const colon = owner.indexOf(":");
	const pid = Number(owner.slice(0, colon));
	const started = Number(owner.slice(colon + 1));
	if (!(colon > 0 && Number.isInteger(pid))) return false;
	if (owner === unreadMark(table.self)) return true;
	return table.started(pid) === started;
}

async function reapWhere(
	sought: Sought,
	table: ProcessTable,
	spared: CarriedCalls,
	among?: readonly number[],
): Promise<Reaped> {
	// Whom to spare isn't known: a running call's record may be the one
	// that failed to read, so this reap ends nothing and the next tries.
	if (spared.unread) return { groups: [], pids: [], waited: true };
	const ownCgroup = table.cgroup(table.self);
	const jobs = process.env.JOBS_CGROUP;
	const groups = new Set<number>();
	const pids = new Set<number>();
	for (let pass = 0; pass < MOST_PASSES; pass += 1) {
		// What a start's reading named is all the first look needs; a look
		// after a kill reads the whole table, for a child forked meanwhile.
		const found = await markedWhere(
			sought,
			table,
			pass === 0 ? among : undefined,
		).catch((error: unknown) => {
			// A table unread for the moment, not empty: ending nothing more
			// is said, where a clean answer would leave its processes unsaid.
			if (error instanceof TableUnread) return undefined;
			throw error;
		});
		if (found === undefined)
			return { groups: [...groups], pids: [...pids], waited: true };
		// Groups holding a process that must live, whose others die one by one.
		const holdingKept = new Set<number>();
		const dying: [number, number][] = [];
		for (const [pid, environ] of found) {
			const group = table.group(pid);
			// Gone meanwhile.
			if (group === undefined) continue;
			// Handed on and said elsewhere, or kept, such as what a park keeps
			// beside a sibling its command's shell started without the mark.
			if (handedOn(environ, group, spared)) holdingKept.add(group);
			else if (movedOut(table.cgroup(pid), ownCgroup, jobs))
				holdingKept.add(group);
			else dying.push([pid, group]);
		}
		if (dying.length === 0) break;
		// Read after the look that found them, which a Mac's table answers
		// from rather than from a `ps` of its own that may fail.
		const own = table.group(table.self);
		// The host's own group unread, as when a Mac's `ps` failed for the
		// moment, a marked process in it would take the host with its
		// group, so this reap ends no more and the next tries.
		if (own === undefined)
			return { groups: [...groups], pids: [...pids], waited: true };
		for (const [pid, group] of dying) {
			if (group === own || holdingKept.has(group)) {
				pids.add(pid);
				table.kill({ pid });
			} else if (!groups.has(group)) {
				groups.add(group);
				table.kill({ group });
			}
		}
	}
	return { groups: [...groups], pids: [...pids] };
}

/** Whether a process is spared: by its call's mark, its shell's group, or its whole conversation's keeping. */
function handedOn(
	environ: Readonly<Record<string, string>>,
	group: number,
	spared: CarriedCalls,
): boolean {
	if (spared.groups.has(group)) return true;
	const conversation = environ[CONVERSATION_MARKER];
	if (conversation !== undefined && spared.conversations?.has(conversation))
		return true;
	const mark = environ[CALL_VARIABLE];
	return mark !== undefined && spared.marks.has(mark);
}

/** Each process other than this one that is sought, with its environment, read a few at a time. */
async function markedWhere(
	sought: Sought,
	table: ProcessTable,
	among?: readonly number[],
): Promise<Map<number, Readonly<Record<string, string>>>> {
	const others = (among ?? (await table.pids())).filter(
		(pid) => pid !== table.self,
	);
	const found = new Map<number, Readonly<Record<string, string>>>();
	for (let at = 0; at < others.length; at += READ_AT_ONCE) {
		const some = others.slice(at, at + READ_AT_ONCE);
		const read = await Promise.all(
			some.map((pid) => table.environ(pid, sought.mentioning)),
		);
		some.forEach((pid, index) => {
			const environ = read[index];
			if (environ !== undefined && sought.chosen(environ))
				found.set(pid, environ);
		});
	}
	return found;
}

/**
 * The process table Linux keeps under /proc. Where there is none, as on a
 * Mac, it says it is absent and lists no process, so a sweep reaps
 * nothing rather than failing the host's start.
 */
export function linuxProcessTable(root = "/proc"): ProcessTable {
	const stat = (pid: number): string | undefined => {
		try {
			return readFileSync(`${root}/${pid}/stat`, "utf8");
		} catch {
			// The process ended between listing and reading.
			return undefined;
		}
	};
	return {
		self: process.pid,
		absent: () => {
			try {
				statSync(root);
				return false;
			} catch (error) {
				// Only no /proc at all is a machine without one; anything else throws.
				if (
					error instanceof Error &&
					"code" in error &&
					error.code === "ENOENT"
				)
					return true;
				throw error;
			}
		},
		pids: () => {
			let names: string[];
			try {
				names = readdirSync(root);
			} catch (error) {
				// No /proc, as off Linux: no process this table can read.
				if (
					error instanceof Error &&
					"code" in error &&
					error.code === "ENOENT"
				)
					return [];
				throw error;
			}
			return names.filter((name) => /^\d+$/.test(name)).map(Number);
		},
		environ: async (pid, mentioning) => {
			let bytes: Buffer;
			try {
				bytes = await readFile(`${root}/${pid}/environ`);
			} catch {
				// Gone, or another user's: either way not this conversation's.
				return undefined;
			}
			// Most processes are nobody's sought: decoding and parsing their
			// environments was most of the reading's time.
			if (mentioning !== undefined && !bytes.includes(mentioning))
				return undefined;
			return parseEnviron(bytes.toString("utf8"));
		},
		group: (pid) => {
			const line = stat(pid);
			return line === undefined ? undefined : parseGroup(line);
		},
		cgroup: (pid) => {
			try {
				return unifiedCgroup(readFileSync(`${root}/${pid}/cgroup`, "utf8"));
			} catch {
				// Gone, or unreadable: never a reason to spare it.
				return undefined;
			}
		},
		started: (pid) => {
			const line = stat(pid);
			return line === undefined ? undefined : parseStarted(line);
		},
		kill: (target) => {
			try {
				process.kill("group" in target ? -target.group : target.pid, "SIGKILL");
			} catch {
				// It ended before the signal: what reaping wanted.
			}
		},
	};
}

/** A /proc environ file's entries, NUL-separated `name=value`. */
export function parseEnviron(text: string): Record<string, string> {
	const entries: Record<string, string> = {};
	for (const entry of text.split("\0")) {
		const at = entry.indexOf("=");
		if (at > 0) entries[entry.slice(0, at)] = entry.slice(at + 1);
	}
	return entries;
}

/** The process group from a /proc stat line, read after the command's parenthesis. */
export function parseGroup(stat: string): number | undefined {
	const group = statField(stat, GROUP_FIELD);
	return group !== undefined && group > 0 ? group : undefined;
}

/** When a process started, in ticks since boot, from a /proc stat line. */
export function parseStarted(stat: string): number | undefined {
	return statField(stat, START_FIELD);
}

/** A whole-number field of a /proc stat line, counted from the field after the command. */
function statField(stat: string, field: number): number | undefined {
	const fields = stat
		.slice(stat.lastIndexOf(")") + 1)
		.trim()
		.split(/\s+/);
	const value = Number(fields.at(field));
	return Number.isInteger(value) && value >= 0 ? value : undefined;
}

/**
 * The process table `platform` keeps: `ps`'s on a Mac, which has no
 * /proc, and /proc's anywhere else.
 */
export function processTable(
	platform: NodeJS.Platform = process.platform,
): ProcessTable {
	return platform === "darwin" ? darwinProcessTable() : linuxProcessTable();
}
