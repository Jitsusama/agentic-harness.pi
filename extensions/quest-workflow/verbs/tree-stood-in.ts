/**
 * Who else on this machine stands within a tree, beyond the sessions
 * its quest's own record names, asked before the tree's provider is
 * told its work has ended.
 *
 * A provider that hears that word may put the tree's uncommitted work
 * aside and remove the folder. A quest knows only its own sessions,
 * and a tree it cut may hold another's: a cell sprouted into it runs
 * under a quest of its own, which tracks nothing (KP0L6A, 12 December
 * 2026). So the machine is asked, each sign by itself and any one of
 * them enough:
 *
 * - a session whose record, in any realm, names a folder in the tree,
 *   and that a pi here runs, a holder keeps parked, a host keeps on
 *   its roster, or nothing can be told of, asked by its id as the
 *   quest's own are (carry/log-in-use.ts); or that nobody closed, was
 *   lost within the day or parked within it, which a restore or a wake
 *   brings back to its folder, as the sweep counts it;
 * - a conversation a host's roster keeps with its folder in the tree;
 * - a session on the mesh now with its folder in the tree;
 * - a process that works in the tree, runs a program kept in it or
 *   holds a file of it open, by the kernel's links, as the sweep reads
 *   them before it takes a tree (core/work/busy-among.ts).
 *
 * The answer names what stands there, so a person can end it rather
 * than force the release, which keeps none of the tree's work. A read
 * that fails is never nobody: a registry or a roster that can't be
 * read, a record that won't parse, a realm that couldn't be named and
 * processes that can't be read whole each say so, and the word is
 * withheld as much as for a session found.
 *
 * Known wrong: the processes of another account, and those that keep
 * their links unreadable, are passed over, as the sweep's reading
 * passes them; a presence that won't read names nobody, though its
 * session's record or roster then does; in a host the list of
 * presences may be a minute or two old; and from a pid namespace of
 * its own, as every room's pi and a fenced command are, the processes
 * can't be read at all, so there the word is never said.
 */

import { readdir, readFile, readlink } from "node:fs/promises";
import { join, sep } from "node:path";
import {
	busyAmongBy,
	LOST_HOLDS_FOR_MS,
	presentNow,
} from "../../../lib/core/work/busy-among.ts";
import { resolvedPath } from "../../../lib/core/work/in-use.ts";
import { listedOpenFiles } from "../../../lib/core/work/open-files.ts";
import {
	type AskingHere,
	logInUseAmong,
} from "../../../lib/internal/carry/log-in-use.ts";
import { isGone } from "../../../lib/internal/files/errno.ts";
import type { Booted } from "../../../lib/internal/machine/booted.ts";
import {
	everyRealmsDir,
	whyRealmsUnlisted,
} from "../../../lib/internal/paths.ts";
import { sessionsNobodyClosed } from "../../../lib/internal/quest/sessions/loaded.ts";
import {
	parseSessionRecord,
	type SessionRecord,
} from "../../../lib/internal/quest/sessions/session-registry.ts";
import {
	conversationsIn,
	rostersRead,
} from "../../../lib/internal/session/host-holds.ts";

/** How many of what stands in a tree an answer names before it counts the rest. */
const NAMED_MOST = 4;

/** Where the machine is read for who stands in a tree; a suite hands a made-up one. */
export interface MachineReads {
	/** Every realm's folder of session records. */
	readonly registries: readonly string[];
	/** Why the realms couldn't all be named, where they couldn't. */
	readonly unlisted: string | undefined;
	/** Every realm's folder of hosts' rosters. */
	readonly rosters: readonly string[];
	/** The sessions on the mesh now, each with the folder it works in. */
	present(): Promise<readonly { session: string; cwd?: string }[]>;
	readdir(path: string): Promise<string[]>;
	readFile(path: string): Promise<string>;
	readlink(path: string): Promise<string>;
	/** What lsof lists where there is no `/proc`, as busy-among.ts reads it. */
	openFiles?(): Promise<string | undefined>;
	/** When this is asked, in milliseconds since the epoch. */
	now(): number;
	/** When the machine booted, from which a park still counts a day. */
	readonly booted?: Booted;
	/** How a session is asked after by its id, where a suite says otherwise. */
	readonly asking?: AskingHere;
}

/** This machine, read as it stands. */
export function machineHere(): MachineReads {
	return {
		registries: everyRealmsDir("state", "quest-workflow").map((of) =>
			join(of, "sessions"),
		),
		unlisted: whyRealmsUnlisted("state"),
		rosters: everyRealmsDir("state", "host-rosters"),
		present: presentNow,
		readdir: (path) => readdir(path),
		readFile: (path) => readFile(path, "utf8"),
		readlink,
		...(process.platform === "darwin"
			? { openFiles: () => listedOpenFiles() }
			: {}),
		now: Date.now,
	};
}

/** What one look at the machine found of a tree. */
interface Found {
	/**
	 * What stands within it, each named as the first sign of it said,
	 * by the session or the process it is, so one found three ways is
	 * said once.
	 */
	readonly stands: Map<string, string>;
	/** What couldn't be read, each with why. */
	readonly unsaid: string[];
}

/** Notes that `who` stands in the tree, as `said`, unless it is noted already. */
function stands(found: Found, who: string, said: string): void {
	if (!found.stands.has(who)) found.stands.set(who, said);
}

/** What an error says, whatever was thrown. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The session records of every realm that name a folder `within` the tree, read strictly. */
async function recordsWithin(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
): Promise<SessionRecord[]> {
	const records: SessionRecord[] = [];
	for (const registry of reads.registries) {
		let names: string[];
		try {
			names = await reads.readdir(registry);
		} catch (error) {
			// No registry is a realm where no session has loaded a quest.
			if (!isGone(error)) {
				found.unsaid.push(
					`the session records at ${registry} couldn't be listed (${messageOf(error)})`,
				);
			}
			continue;
		}
		for (const name of names.filter((one) => one.endsWith(".json"))) {
			const file = join(registry, name);
			let record: SessionRecord | undefined;
			try {
				record = parseSessionRecord(JSON.parse(await reads.readFile(file)));
			} catch (error) {
				// Gone since the listing: its session ended and was pruned.
				if (isGone(error)) continue;
				found.unsaid.push(
					`the session record ${file} couldn't be read (${messageOf(error)})`,
				);
				continue;
			}
			if (record === undefined) {
				found.unsaid.push(
					`the session record ${file} is none this harness reads`,
				);
				continue;
			}
			const folders = [record.cwd, record.ranIn].filter(
				(folder) => typeof folder === "string",
			);
			if (folders.some(within)) records.push(record);
		}
	}
	return records;
}

/**
 * The sessions whose records name a folder in the tree and that still
 * stand there: by their id, as the quest's own are asked after, or by
 * the day a lost or parked one keeps its folder for a restore.
 */
async function sessionsStanding(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
): Promise<void> {
	if (reads.unlisted !== undefined) {
		found.unsaid.push(
			`the realms this machine keeps sessions for couldn't all be named (${reads.unlisted})`,
		);
	}
	const records = await recordsWithin(reads, within, found);
	if (records.length === 0) return;
	const since = reads.now() - LOST_HOLDS_FOR_MS;
	const unclosed = new Set<string>();
	for (const registry of reads.registries) {
		for (const id of await sessionsNobodyClosed(
			registry,
			since,
			reads.booted,
		)) {
			unclosed.add(id);
		}
	}
	for (const { sessionId: id } of records) {
		if (found.stands.has(id)) continue;
		const held = logInUseAmong(
			id,
			reads.registries,
			reads.unlisted,
			reads.asking,
		);
		// What it holds of the session, without what that means for a log.
		const why =
			held?.why.split(", so ")[0] ??
			(unclosed.has(id)
				? "nobody closed it, or it was lost or parked within the day, and a restore or a wake brings it back to its folder"
				: undefined);
		if (why === undefined) continue;
		stands(found, id, `session ${id}, whose folder lies in it (${why})`);
	}
}

/** The conversations hosts keep on their rosters with a folder in the tree. */
function hostedStanding(reads: MachineReads, tree: string, found: Found): void {
	for (const dir of reads.rosters) {
		const { unread } = rostersRead(dir);
		if (unread.length > 0) {
			found.unsaid.push(
				`a host's roster at ${dir} couldn't be read (${unread.join(", ")})`,
			);
		}
		for (const id of conversationsIn(tree, dir)) {
			stands(
				found,
				id,
				`session ${id}, which a pi host keeps on its roster with its folder in it`,
			);
		}
	}
}

/** The sessions on the mesh now whose folder lies in the tree. */
async function presentStanding(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
): Promise<void> {
	let present: Awaited<ReturnType<MachineReads["present"]>>;
	try {
		present = await reads.present();
	} catch (error) {
		found.unsaid.push(
			`the sessions on the mesh couldn't be listed (${messageOf(error)})`,
		);
		return;
	}
	for (const one of present) {
		if (one.cwd !== undefined && within(one.cwd)) {
			stands(
				found,
				one.session,
				`session ${one.session}, on the mesh now with its folder in it`,
			);
		}
	}
}

/** What a process does in a tree, by which of its links points there. */
const DOES = {
	cwd: "works in it",
	exe: "runs a program kept in it",
	fd: "holds a file of it open",
} as const;

/**
 * The processes the kernel's links show in the tree, each named by
 * its number, its program and what it does there. Read through the
 * sweep's own walk, with each link noted as it is read, so the two
 * never disagree about what counts.
 */
async function processesStanding(
	reads: MachineReads,
	tree: string,
	within: (folder: string) => boolean,
	found: Found,
): Promise<void> {
	const seen = new Map<string, keyof typeof DOES>();
	const noting = async (link: string): Promise<string> => {
		const to = await reads.readlink(link);
		const at = /^\/proc\/(\d+)\/(cwd|exe|fd)(?:\/|$)/.exec(link);
		const [, pid, kind] = at ?? [];
		if (pid !== undefined && !seen.has(pid) && within(to)) {
			seen.set(pid, kind === "cwd" || kind === "exe" ? kind : "fd");
		}
		return to;
	};
	let busy: ReadonlySet<string> | undefined;
	try {
		busy = await busyAmongBy([tree], {
			readdir: reads.readdir,
			readlink: noting,
			// The sessions are asked after above, each by name.
			sessionFolders: async () => [],
			...(reads.openFiles ? { openFiles: reads.openFiles } : {}),
		});
	} catch (error) {
		found.unsaid.push(
			`this machine's processes couldn't be read (${messageOf(error)})`,
		);
		return;
	}
	if (busy === undefined) {
		found.unsaid.push(
			"this machine's processes couldn't be read whole, as they can't from a pid namespace of its own on a room or in a fence",
		);
		return;
	}
	if (!busy.has(tree)) return;
	if (seen.size === 0) {
		// A machine with no `/proc` says only that one does.
		stands(
			found,
			"a process",
			"a process of this account, which works in it or holds a file of it open",
		);
		return;
	}
	for (const [pid, kind] of seen) {
		const program = await reads
			.readFile(join("/proc", pid, "comm"))
			.then((comm) => ` (${comm.trim()})`)
			// Ended since its link was read: its number is still what was seen.
			.catch(() => "");
		stands(
			found,
			`process ${pid}`,
			`process ${pid}${program}, which ${DOES[kind]}`,
		);
	}
}

/** The first few of `all`, and how many more there are. */
function someOf(all: readonly string[]): string {
	const named = all.slice(0, NAMED_MOST).join("; ");
	const more = all.length - NAMED_MOST;
	return more > 0 ? `${named}; and ${more} more` : named;
}

/**
 * Why the provider of the tree at `path` isn't told the tree's work
 * has ended, for what else on this machine stands within it or for
 * what of the machine couldn't be read, or nothing where every read
 * was whole and nobody stands there. The sessions are asked after
 * first and the processes only where none of them stands, since the
 * walk of every process's links is the costly part and one session
 * found already withholds the word.
 */
export async function elseStoodIn(
	path: string,
	reads: MachineReads = machineHere(),
): Promise<string | undefined> {
	const tree = resolvedPath(path);
	const within = (folder: string): boolean => {
		const real = resolvedPath(folder);
		return real === tree || real.startsWith(tree + sep);
	};
	const found: Found = { stands: new Map(), unsaid: [] };
	await sessionsStanding(reads, within, found);
	hostedStanding(reads, tree, found);
	await presentStanding(reads, within, found);
	if (found.stands.size === 0) {
		await processesStanding(reads, tree, within, found);
	}
	if (found.stands.size > 0) {
		const each = found.stands.size === 1 ? "it has" : "each has";
		return `this machine says something else stands within it, whoever's quest it is: ${someOf([...found.stands.values()])}. Once ${each} ended, releasing the tree again tells its provider`;
	}
	if (found.unsaid.length > 0) {
		return `this machine couldn't say who else stands within it: ${someOf(found.unsaid)}`;
	}
	return undefined;
}
