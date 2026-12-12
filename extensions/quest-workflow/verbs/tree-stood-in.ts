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
 *   and that a pi here runs, a holder keeps parked or a host keeps on
 *   its roster, asked by its id as the quest's own are
 *   (carry/log-in-use.ts);
 * - a conversation a host's roster keeps with its folder in the tree;
 * - a session of this machine on the mesh now with its folder there;
 * - a session of another quest that has ended and that a restore or a
 *   wake brings back to its folder: one nobody closed, or lost or
 *   parked within a day of the later of that and the boot;
 * - a process that works in the tree, runs a program kept in it or
 *   holds a file of it open, by the kernel's links, as the sweep reads
 *   them before it takes a tree (core/work/busy-among.ts).
 *
 * The first three are live sessions, and the answer says so, since a
 * tree isn't taken from under one, whoever's quest it is. Each answer
 * names what stands there and what frees it, so a person can end it
 * or wait rather than force the release, which keeps none of the
 * tree's work. A read that fails is never nobody: each sign is read
 * once and strictly, and a registry or a roster that can't be read, a
 * record that won't parse and may name the tree, a realm that couldn't
 * be named, a session nothing can be told of and processes that can't
 * be read whole each say so, and the word is withheld as much as for
 * a session found. The walk of the processes takes a while, so the
 * sessions are read again once it has found nobody.
 *
 * A session of the quest that asks is held to no day: the quest's own
 * record judged it first, and by that a session known gone leaves its
 * tree to the sealing.
 *
 * Known wrong: the processes of another account, and those that keep
 * their links unreadable, are passed over, as the sweep's reading
 * passes them; the walk stops at the first process found, so others
 * may stand there unnamed; a presence that won't read, and a mesh
 * folder that can't be listed, name nobody, though a session's record
 * or roster then does; in a host the list of presences may be a
 * minute or two old; after a boot every record lost or parked within
 * its life holds its folder a day again; and from a pid namespace of
 * its own, as every room's pi and a fenced command are, the processes
 * can't be read at all, so there the word is never said. Git's
 * fsmonitor daemon is no such process: read on a machine running
 * eleven on 12 December 2026, each worked in the home folder and held
 * no file of a tree.
 */

import { readdir, readFile, readlink } from "node:fs/promises";
import { isAbsolute, join, sep } from "node:path";
import type { StoodIn } from "../../../lib/core/quest/state.ts";
import { parseRoster } from "../../../lib/core/session/roster.ts";
import {
	busyAmongBy,
	LOST_HOLDS_FOR_MS,
	presentNow,
	seesEveryProcess,
} from "../../../lib/core/work/busy-among.ts";
import { listedOpenFiles } from "../../../lib/core/work/open-files.ts";
import {
	type AskingHere,
	logInUseAmong,
} from "../../../lib/internal/carry/log-in-use.ts";
import { isGone } from "../../../lib/internal/files/errno.ts";
import {
	type Booted,
	machineBooted,
} from "../../../lib/internal/machine/booted.ts";
import {
	everyRealmsDir,
	whyRealmsUnlisted,
} from "../../../lib/internal/paths.ts";
import {
	parseSessionRecord,
	type SessionRecord,
	wasLost,
} from "../../../lib/internal/quest/sessions/session-registry.ts";
import { canonicalPath } from "../../../lib/internal/quest/workspace/git-signals.ts";

/** How many of what stands in a tree an answer names before it counts the rest. */
const NAMED_MOST = 4;

/** A session's name as an answer prints it: an id's letters, and no more of them than an id has. */
const PRINTED = /^[A-Za-z0-9._-]{1,128}$/;

/** Where the machine is read for who stands in a tree; a suite hands a made-up one. */
export interface MachineReads {
	/** Every realm's folder of session records. */
	readonly registries: readonly string[];
	/** Why the realms couldn't all be named, where they couldn't. */
	readonly unlisted: string | undefined;
	/** Every realm's folder of hosts' rosters. */
	readonly rosters: readonly string[];
	/**
	 * The sessions on the mesh now, each with the folder it works in
	 * and, where it runs on another machine, that machine.
	 */
	present(): Promise<
		readonly { session: string; cwd?: string; machine?: string }[]
	>;
	readdir(path: string): Promise<string[]>;
	readFile(path: string): Promise<string>;
	readlink(path: string): Promise<string>;
	/** What lsof lists where there is no `/proc`, as busy-among.ts reads it. */
	openFiles?(): Promise<string | undefined>;
	/** When this is asked, in milliseconds since the epoch. */
	now(): number;
	/** When the machine booted, from which a lost or parked session counts its day again. */
	readonly booted: Booted;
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
		booted: machineBooted,
	};
}

/**
 * How something stands in a tree: a session that lives, which the
 * tree is kept for; a process, which runs there; or a session that
 * has ended and whose folder is held for its restore.
 */
type Standing = "lives" | "runs" | "held";

/** What one look at the machine found of a tree. */
interface Found {
	/**
	 * What stands within it, each named as the first sign of it said,
	 * by the session or the process it is, so one found three ways is
	 * said once.
	 */
	readonly stands: Map<string, { said: string; how: Standing }>;
	/** What couldn't be read, each with why, said once. */
	readonly unsaid: Set<string>;
}

/** Notes that `who` stands in the tree, as `said`, unless it is noted already. */
function stands(found: Found, who: string, said: string, how: Standing): void {
	if (!found.stands.has(who)) found.stands.set(who, { said, how });
}

/** What an error says, whatever was thrown. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** What lifts a file that couldn't be read, said after it. */
const LIFTS = "mending or removing the file lifts this";

/**
 * The folders a record this harness doesn't read still names, where
 * it says them as a record does; nothing where it doesn't, and then
 * it may name any folder.
 */
function foldersOfUnread(raw: unknown): string[] | undefined {
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return;
	const { cwd, ranIn } = raw as { cwd?: unknown; ranIn?: unknown };
	if (typeof cwd !== "string") return;
	if (ranIn === undefined) return [cwd];
	return typeof ranIn === "string" ? [cwd, ranIn] : undefined;
}

/**
 * The session records of every realm that name a folder `within` the
 * tree, read strictly. A record this harness doesn't read withholds
 * the word only where it names a folder in the tree or none that can
 * be made out: one that lies elsewhere by its own words would
 * otherwise keep the word from every tree on the machine for as long
 * as its file lay there, since nothing prunes it.
 */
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
				found.unsaid.add(
					`the session records at ${registry} couldn't be listed (${messageOf(error)})`,
				);
			}
			continue;
		}
		for (const name of names.filter((one) => one.endsWith(".json"))) {
			const file = join(registry, name);
			let raw: unknown;
			try {
				raw = JSON.parse(await reads.readFile(file));
			} catch (error) {
				// Gone since the listing: its session ended and was pruned.
				if (isGone(error)) continue;
				found.unsaid.add(
					`the session record ${file} couldn't be read (${messageOf(error)}); ${LIFTS}`,
				);
				continue;
			}
			const record = parseSessionRecord(raw);
			if (record === undefined) {
				const named = foldersOfUnread(raw);
				if (named === undefined) {
					found.unsaid.add(
						`the session record ${file} is none this harness reads, and doesn't say its folder; ${LIFTS}`,
					);
				} else if (named.some(within)) {
					found.unsaid.add(
						`the session record ${file} is none this harness reads, and names a folder in the tree; ${LIFTS}`,
					);
				}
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
 * Why a session that has ended still holds its folder, where it does:
 * nobody closed its record, or it was lost or parked within a day of
 * the later of that and the boot, since a restore offers a lost
 * session back whenever the machine next boots and a boot ends a
 * park's marker. It says until when, so nobody is sent to end a
 * session that has ended. Judged from the record in hand: a second
 * read could fail where the first was whole.
 */
function heldForRestore(
	record: SessionRecord,
	reads: MachineReads,
): string | undefined {
	if (!record.closedAt) {
		return "nobody closed its record and no pi here runs it, so a restore brings it back to its folder; resuming it and quitting it frees the folder";
	}
	const parked = record.endReason === "parked";
	if (!wasLost(record) && !parked) return;
	const closed = Date.parse(record.closedAt);
	if (!Number.isFinite(closed)) {
		return "its record doesn't say when it ended, so whether a restore still brings it back to its folder isn't known";
	}
	const until =
		Math.max(closed, reads.booted() ?? Number.NEGATIVE_INFINITY) +
		LOST_HOLDS_FOR_MS;
	if (until < reads.now()) return;
	return `it has ended, ${parked ? "parked" : "lost"}, and a ${parked ? "wake" : "restore"} brings it back to its folder, which is held for it until ${new Date(until).toISOString()} or until it is resumed and quit`;
}

/**
 * The sessions whose records name a folder in the tree and that still
 * stand there: by their id, as the quest's own are asked after, or,
 * for a session of another quest than `own`, by what a restore or a
 * wake would bring back.
 */
async function sessionsStanding(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
	own: string | undefined,
): Promise<void> {
	if (reads.unlisted !== undefined) {
		found.unsaid.add(
			`the realms this machine keeps sessions for couldn't all be named (${reads.unlisted})`,
		);
	}
	for (const record of await recordsWithin(reads, within, found)) {
		const id = record.sessionId;
		if (found.stands.has(id)) continue;
		const held = logInUseAmong(
			id,
			reads.registries,
			reads.unlisted,
			reads.asking,
		);
		// What it holds of the session, without what that means for a log.
		const why = held?.why.split(", so ")[0];
		if (held?.answers) {
			stands(
				found,
				id,
				`session ${id}, whose folder lies in it (${why})`,
				"lives",
			);
			continue;
		}
		if (held) {
			// Not known to stand there, and not known gone either.
			found.unsaid.add(
				`whether a session whose folder lies in it still runs couldn't be told (${why})`,
			);
			continue;
		}
		if (own !== undefined && record.quest === own) continue;
		const restored = heldForRestore(record, reads);
		if (restored === undefined) continue;
		stands(
			found,
			id,
			`session ${id}, whose folder lies in it (${restored})`,
			"held",
		);
	}
}

/**
 * The conversations hosts keep on their rosters with a folder in the
 * tree, from one strict reading of each roster: a second reading
 * could find one replaced since, and keep a conversation to neither.
 */
async function hostedStanding(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
): Promise<void> {
	for (const dir of reads.rosters) {
		let names: string[];
		try {
			names = await reads.readdir(dir);
		} catch (error) {
			// No folder: no host has kept anything in this realm.
			if (!isGone(error)) {
				found.unsaid.add(
					`the hosts' rosters at ${dir} couldn't be listed (${messageOf(error)})`,
				);
			}
			continue;
		}
		for (const name of names.filter((one) => one.endsWith(".json")).sort()) {
			const file = join(dir, name);
			let roster: ReturnType<typeof parseRoster>;
			try {
				roster = parseRoster(
					await reads.readFile(file),
					name.slice(0, -".json".length),
				);
			} catch (error) {
				// Gone since it was listed: it keeps nothing now.
				if (isGone(error)) continue;
				found.unsaid.add(
					`a host's roster ${file} couldn't be read (${messageOf(error)})`,
				);
				continue;
			}
			if (roster === undefined) {
				found.unsaid.add(
					`a host's roster ${file} is none this harness reads; ${LIFTS}`,
				);
				continue;
			}
			for (const entry of roster.sessions) {
				if (!within(entry.cwd)) continue;
				stands(
					found,
					entry.sessionId,
					`session ${entry.sessionId}, which a pi host keeps on its roster with its folder in it`,
					"lives",
				);
			}
		}
	}
}

/**
 * The sessions of this machine on the mesh now whose folder lies in
 * the tree. One on another machine names a folder there, which is no
 * folder here whatever its path reads as.
 */
async function presentStanding(
	reads: MachineReads,
	within: (folder: string) => boolean,
	found: Found,
): Promise<void> {
	let present: Awaited<ReturnType<MachineReads["present"]>>;
	try {
		present = await reads.present();
	} catch (error) {
		found.unsaid.add(
			`the sessions on the mesh couldn't be listed (${messageOf(error)})`,
		);
		return;
	}
	for (const one of present) {
		if (one.machine !== undefined) continue;
		if (one.cwd === undefined || !within(one.cwd)) continue;
		// A presence is any process's to write, and this goes into an
		// answer a model reads, so only an id's letters are printed.
		const named = PRINTED.test(one.session)
			? `session ${one.session}`
			: "a session whose name is none this harness prints";
		stands(
			found,
			one.session,
			`${named}, on the mesh now with its folder in it`,
			"lives",
		);
	}
}

/** What a process does in a tree, by which of its links points there. */
const DOES = {
	cwd: "works in it",
	exe: "runs a program kept in it",
	fd: "holds a file of it open",
} as const;

/** Why the processes couldn't be read whole, as far as a second look tells. */
async function whyUnwalked(reads: MachineReads): Promise<string> {
	if (reads.openFiles) {
		return "this machine's open files couldn't be listed whole: lsof failed, warned or ran past its time, and releasing the tree again asks afresh";
	}
	if (!(await seesEveryProcess(reads.readlink))) {
		return "this machine's processes can't be read from here, a pid namespace of its own, as a room's pi and a fenced command are";
	}
	return "this machine's processes couldn't be read whole just now: a link wouldn't read, or its first process isn't listed, and releasing the tree again asks afresh";
}

/**
 * The processes the kernel's links show in the tree, each named by
 * its number, its program and what it does there. Read through the
 * sweep's own walk, with each link noted as it is read, and compared
 * as the walk compares them: the kernel's links are real paths, so
 * none is resolved again.
 */
async function processesStanding(
	reads: MachineReads,
	tree: string,
	found: Found,
): Promise<void> {
	const seen = new Map<string, keyof typeof DOES>();
	const noting = async (link: string): Promise<string> => {
		const to = await reads.readlink(link);
		const at = /^\/proc\/(\d+)\/(cwd|exe|fd)(?:\/|$)/.exec(link);
		const [, pid, kind] = at ?? [];
		if (
			pid !== undefined &&
			!seen.has(pid) &&
			(to === tree || to.startsWith(tree + sep))
		) {
			seen.set(pid, kind === "cwd" || kind === "exe" ? kind : "fd");
		}
		return to;
	};
	let busy: ReadonlySet<string> | undefined;
	try {
		busy = await busyAmongBy([tree], {
			readdir: reads.readdir,
			readlink: noting,
			// The sessions are asked after apart, each by name.
			sessionFolders: async () => [],
			...(reads.openFiles ? { openFiles: reads.openFiles } : {}),
		});
	} catch (error) {
		found.unsaid.add(
			`this machine's processes couldn't be read (${messageOf(error)})`,
		);
		return;
	}
	if (busy === undefined) {
		found.unsaid.add(await whyUnwalked(reads));
		return;
	}
	if (!busy.has(tree)) return;
	if (seen.size === 0) {
		// A machine with no `/proc` says only that one does.
		stands(
			found,
			"a process",
			"a process of this account, which works in it or holds a file of it open",
			"runs",
		);
		return;
	}
	for (const [pid, kind] of seen) {
		const program = await reads
			.readFile(join("/proc", pid, "comm"))
			// A process names itself, so only what prints is said.
			.then((comm) => {
				const name = comm.trim().slice(0, 32);
				return PRINTED.test(name) ? ` (${name})` : "";
			})
			// Ended since its link was read: its number is still what was seen.
			.catch(() => "");
		stands(
			found,
			`process ${pid}`,
			`process ${pid}${program}, which ${DOES[kind]}`,
			"runs",
		);
	}
}

/** The first few of `all`, and how many more there are. */
function someOf(all: readonly string[]): string {
	const named = all.slice(0, NAMED_MOST).join("; ");
	const more = all.length - NAMED_MOST;
	return more > 0 ? `${named}; and ${more} more` : named;
}

/** What frees a tree of what stands in it, by how each stands. */
function whatFrees(hows: ReadonlySet<Standing>): string {
	const ends = hows.has("lives") || hows.has("runs");
	const walked = hows.has("runs")
		? " The first process found is named, and others may stand there too."
		: "";
	if (!ends) return " Releasing the tree again after that asks afresh";
	return `${walked} Once what runs there has ended${hows.has("held") ? ", and what is held has lapsed" : ""}, releasing the tree again asks afresh`;
}

/**
 * Why the provider of the tree at `path` isn't told the tree's work
 * has ended, for what else on this machine stands within it or for
 * what of the machine couldn't be read, with whether a live session
 * is among what stands; or nothing where every read was whole and
 * nobody stands there. `own` is the quest that asks, whose sessions
 * are held to no day. The sessions are asked after first and the
 * processes only where none of them stands and every read was whole,
 * since the walk of every process's links is the costly part and one
 * sign already withholds the word; where the walk finds nobody the
 * sessions are read again, since one may have come to stand there
 * while it ran.
 */
export async function elseStoodIn(
	path: string,
	reads: MachineReads = machineHere(),
	own?: string,
): Promise<StoodIn | undefined> {
	const tree = canonicalPath(path);
	// A folder that is gone is still within the tree it was made in,
	// and one a record doesn't name whole is no folder at all.
	const within = (folder: string): boolean => {
		if (!isAbsolute(folder)) return false;
		const real = canonicalPath(folder);
		return real === tree || real.startsWith(tree + sep);
	};
	const found: Found = { stands: new Map(), unsaid: new Set() };
	const sessions = async (): Promise<void> => {
		await sessionsStanding(reads, within, found, own);
		await hostedStanding(reads, within, found);
		await presentStanding(reads, within, found);
	};
	const clear = () => found.stands.size === 0 && found.unsaid.size === 0;
	await sessions();
	if (clear()) {
		await processesStanding(reads, tree, found);
		if (clear()) await sessions();
	}
	if (found.stands.size > 0) {
		const all = [...found.stands.values()];
		const hows = new Set(all.map((one) => one.how));
		return {
			why: `this machine says something else stands within it, whoever's quest it is: ${someOf(all.map((one) => one.said))}.${whatFrees(hows)}`,
			live: hows.has("lives"),
		};
	}
	if (found.unsaid.size > 0) {
		return {
			why: `this machine couldn't say who else stands within it: ${someOf([...found.unsaid])}`,
			live: false,
		};
	}
	return undefined;
}
