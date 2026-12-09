/**
 * Which host holds a conversation, for the readers that would otherwise
 * judge it by the pid a record names.
 *
 * On 10 November the canary conversation moved into the background
 * host, and the readers that decide whether a session is lost still
 * looked at the pid its records named: an old plain pi's, gone, or a
 * crashed host's. Each read it dead, and the next step was to stamp it
 * died, drop it from the launcher's running list, or reopen it in plain
 * pi, a second writer on its log (K7's audit, 44dfd277).
 *
 * A host says what it holds in two places. Its list
 * (`hosts/<pid>-<start>.json`, lib/core/session/registry.ts) names what
 * it has open while its process runs. Its roster
 * (`host-rosters/<key>.json`, lib/core/session/roster.ts) names what it
 * keeps for resume, and outlives a crash or restart: the host takes
 * every conversation on it up again when it starts. So a conversation
 * on a roster is the host's even while the host is down, and nothing
 * else may open it, stamp it ended or forget it.
 */

import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
	parseRoster,
	type RosterEntry,
	rosterDir,
} from "../../core/session/roster.ts";
import { isGone } from "../files/errno.ts";
import { lastingPath } from "../reload/loaded.ts";
import { writeWhole } from "../write-whole.ts";
import { CARRIED_JOIN_SCRIPT, carriedNotePath } from "./carried-note.ts";
import { hostRunning, type Looking, liveHolder } from "./one-writer.ts";
import { readParked } from "./park.ts";

/** A host holding a conversation. */
export interface HostHold {
	/** Its key, such as work-background. */
	readonly key: string;
	/** The realm it serves, which attaching to it names. */
	readonly realm: string;
	/** Open in a running host now, rather than only kept for its resume. */
	readonly open: boolean;
	/**
	 * Kept, not open, by a running host that holds it parked, idle or after
	 * its process ended, so a wake takes it up rather than a start.
	 */
	readonly parked?: boolean;
	/** The file that wakes it while it is parked, as its park marker names it. */
	readonly wake?: string;
	/** Kept, not open, by a running host that couldn't run it, so only the host's next start takes it up. */
	readonly stranded?: boolean;
}

/** Where the lists and rosters are; the machine's unless a test sets them. */
export interface HoldsLooking extends Looking {
	readonly rosters?: string;
	/** park-workflow's folder, whose markers say which conversations are parked. */
	readonly parks?: string;
}

/** A host key's realm: the key without its kind. */
const KIND = /-(?:attended|background)$/;

const ROSTER_SUFFIX = ".json";

/**
 * Every conversation the rosters keep, by session id to host key, read
 * at once. A roster that can't be read keeps nothing here, as none is
 * evidence of a hold.
 */
export function rosterHolds(dir: string = rosterDir()): Map<string, string> {
	const holds = new Map<string, string>();
	for (const { key, entry } of keptEntries(dir))
		holds.set(entry.sessionId, key);
	return holds;
}

/**
 * The folder of every conversation the rosters keep, which is its own
 * and never its host process's working folder.
 */
export function rosterFolders(dir: string = rosterDir()): string[] {
	return keptEntries(dir).map(({ entry }) => entry.cwd);
}

/**
 * The conversations the rosters keep that work in `folder` or below it,
 * by session id. A hosted conversation's folder is its own, not its host
 * process's, so `/proc` never shows it working there: a clone in a
 * quest's scratch folder would look unused while one sat open in it.
 */
export function conversationsIn(
	folder: string,
	dir: string = rosterDir(),
): string[] {
	const real = realOr(folder);
	return keptEntries(dir)
		.filter(({ entry }) => {
			const cwd = realOr(entry.cwd);
			return cwd === real || cwd.startsWith(real + sep);
		})
		.map(({ entry }) => entry.sessionId);
}

/** What one reading of the rosters found. */
export interface RostersRead {
	/** Every conversation a roster that was read keeps, by session id to host key. */
	readonly holds: Map<string, string>;
	/**
	 * The rosters that are there and hold no roster this harness reads,
	 * by file name in order, or the folder itself where it is there and
	 * can't be listed.
	 */
	readonly unread: string[];
}

/**
 * What the rosters keep and which of them couldn't be read, from one
 * reading of each. A roster that can't be read keeps nothing to
 * `holds`, so where any is named, a conversation found on no roster
 * may still be on one; asked apart, a roster replaced between the two
 * readings could keep a conversation to neither. No folder, and a
 * roster gone since it was listed, are no roster at all.
 */
export function rostersRead(dir: string = rosterDir()): RostersRead {
	const holds = new Map<string, string>();
	let names: string[];
	try {
		names = readdirSync(dir).filter((name) => name.endsWith(ROSTER_SUFFIX));
	} catch (error) {
		// No folder: no host has kept anything on this machine.
		return { holds, unread: isGone(error) ? [] : [dir] };
	}
	const unread: string[] = [];
	for (const name of names.sort()) {
		const key = name.slice(0, -ROSTER_SUFFIX.length);
		let roster: ReturnType<typeof parseRoster>;
		try {
			roster = parseRoster(readFileSync(join(dir, name), "utf8"), key);
		} catch (error) {
			// Gone since it was listed: it keeps nothing now.
			if (!isGone(error)) unread.push(name);
			continue;
		}
		if (roster === undefined) unread.push(name);
		for (const entry of roster?.sessions ?? []) holds.set(entry.sessionId, key);
	}
	return { holds, unread };
}

/** A path with its links resolved, or as given once it is gone. */
function realOr(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// Gone, or never made: compared as written.
		return path;
	}
}

/** Every roster's entries, each with the key of the host keeping it. */
function keptEntries(
	dir: string,
): { readonly key: string; readonly entry: RosterEntry }[] {
	let names: string[];
	try {
		names = readdirSync(dir).filter((name) => name.endsWith(ROSTER_SUFFIX));
	} catch {
		// No folder: no host has kept anything on this machine.
		return [];
	}
	const kept: { readonly key: string; readonly entry: RosterEntry }[] = [];
	for (const name of names) {
		const key = name.slice(0, -ROSTER_SUFFIX.length);
		let text: string;
		try {
			text = readFileSync(join(dir, name), "utf8");
		} catch {
			// Gone or mid-replacement: the next read finds it.
			continue;
		}
		for (const entry of parseRoster(text, key)?.sessions ?? []) {
			kept.push({ key, entry });
		}
	}
	return kept;
}

/** The hold a host key makes. */
export function holdOf(key: string, open: boolean): HostHold {
	return { key, realm: key.replace(KIND, ""), open };
}

/**
 * The host holding a conversation: open in a running host, else kept on
 * a roster, parked where that host runs and its park marker stands, else
 * for resume, else none. A host parks one idle, and rests one parked once
 * its child ended, writing the marker either way (#2483), so the hold
 * says how a wake reaches it rather than waiting on a start that, with
 * its host running, never comes.
 */
export async function hostHold(
	sessionId: string,
	looking: HoldsLooking = {},
): Promise<HostHold | undefined> {
	const live = await liveHolder(sessionId, looking);
	if (live) return holdOf(live.key, true);
	const key = rosterHolds(looking.rosters).get(sessionId);
	if (key === undefined) return undefined;
	const kept = holdOf(key, false);
	const marker = readParked(sessionId, looking.parks);
	if (marker === undefined || !(await hostRunning(key, looking))) return kept;
	return { ...kept, parked: true, wake: marker.wake };
}

/**
 * The words that join a hosted conversation from a terminal here, as
 * mycelium's attach_here gives them. Realm and key are checked names and
 * the id a UUID, so they need no quoting.
 */
export function attachWords(hold: HostHold, sessionId: string): string[] {
	return [
		"mycelium",
		"--realm",
		hold.realm,
		"attach",
		"--host",
		hold.key,
		"--session",
		sessionId,
	];
}

/**
 * The exit code `mycelium attach --host` ends with when its host let the
 * conversation go back to plain pi, as a release does, rather than 0 for
 * any other leaving (mycelium's `hold::holder::RELEASED`).
 */
export const RELEASED_EXIT = 3;

/**
 * The flag node starts the join with in every window's words. This
 * package's TypeScript sits under a package.json that names no module
 * type, so node warned MODULE_TYPELESS_PACKAGE_JSON at each start; on 18
 * November six of Joel's windows showed those warnings between every
 * attach. Only that warning is kept out: any other still shows.
 */
export const JOIN_QUIET = "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON";

/**
 * The join beside this package's scripts, named through the install's
 * link where one names this version, so the words a window keeps outlast
 * the version that wrote them: on 19 November three windows closed as a
 * host died because their words named a version since removed.
 */
const JOIN_SCRIPT = fileURLToPath(
	new URL("../../../scripts/host-join.ts", import.meta.url),
);
const LASTING_JOIN_SCRIPT = lastingPath(JOIN_SCRIPT);

/**
 * Whether the join's path outlasts this tree: named through the
 * install's link, not a tree of its own, as a pi reloaded onto a
 * worktree runs from, which may be given back before anything reads
 * words kept past this process.
 */
const JOIN_LASTS = LASTING_JOIN_SCRIPT !== JOIN_SCRIPT;

/**
 * {@link viewWords}, for words kept past this process, as the restore
 * file a launcher reads after a crash: none where the join's path
 * doesn't outlast this tree (`lasts`), so the reader does what it did
 * without them rather than run a script that may be gone. It also keeps
 * the launcher, which runs these words outside any fence, from running a
 * script in a worktree a fenced session can write; the install's link
 * sits where the fence lets nothing write.
 */
export function lastingViewWords(
	session: string,
	plainPi: readonly string[],
	lasts: boolean = JOIN_LASTS,
): string[] | undefined {
	return lasts ? viewWords(session, plainPi) : undefined;
}

/**
 * The words a window on hosted conversation `session` runs: the join,
 * looking once (`--view`), which becomes its host's viewer while a host
 * holds the conversation and `plainPi` once none does, so a release
 * carries on in the window rather than closing it.
 */
export function viewWords(
	session: string,
	plainPi: readonly string[],
): string[] {
	return [
		process.execPath,
		JOIN_QUIET,
		LASTING_JOIN_SCRIPT,
		"--view",
		"--session",
		session,
		"--",
		...plainPi,
	];
}

/**
 * Set, to the exit code attach failed with, for the words a window
 * carries on as after its attach failed rather than being released; unset
 * after a release.
 */
export const ATTACH_FAILED_ENV = "PI_HOST_ATTACH_FAILED";

/**
 * The words a window runs to view a conversation `hold` holds. Should
 * attach end any way but 0, the window carries on as `after`: after a
 * release, with {@link ATTACH_FAILED_ENV} unset, and after a failure,
 * as when the host refused the attach, with it set to attach's exit code,
 * so the window stays rather than closing (QCXZEB's move in place, 11
 * November). Attach ending 0, as its person quitting does, ends them,
 * but for a host that closed the conversation for a carry, which left
 * its carried note (carried-note.ts): then the window runs the carried
 * join (`carrying`), which joins the session where it went. Each word
 * stays a word of its own, so `--session` and the id still sit side by
 * side, which is how mycelium's node knows the window is the
 * conversation's.
 */
export function viewingWords(
	hold: HostHold,
	sessionId: string,
	after: readonly string[],
	carrying: CarriedViewing = carriedViewingOf(sessionId),
): string[] {
	const attach = attachWords(hold, sessionId);
	const { note, join: carried } = carrying;
	const words = (count: number) =>
		Array.from({ length: count }, (_, at) => `"\${${at + 1}}"`).join(" ");
	const script = [
		`${words(attach.length)}; s=$?`,
		`shift ${attach.length}`,
		`if [ "$s" -eq 0 ] && [ -e "$1" ]; then shift 1; exec ${words(carried.length)}; fi`,
		`shift ${1 + carried.length}`,
		`[ "$s" -eq 0 ] && exit 0`,
		`[ "$#" -gt 0 ] || exit "$s"`,
		`if [ "$s" -eq ${RELEASED_EXIT} ]; then unset ${ATTACH_FAILED_ENV}; else export ${ATTACH_FAILED_ENV}="$s"; fi`,
		`exec "$@"`,
	].join("; ");
	return ["sh", "-c", script, "sh", ...attach, note, ...carried, ...after];
}

/** Where a view finds its conversation's carried note, and what joins it there. */
export interface CarriedViewing {
	/** The carried note, which its host's conversation leaves at a carry. */
	readonly note: string;
	/** The words that join the carried session, run once the note is there. */
	readonly join: readonly string[];
}

/**
 * The carried note of `sessionId` and the carried join that reads it,
 * named through the install's link, since the words may run hours on.
 */
export function carriedViewingOf(sessionId: string): CarriedViewing {
	const note = carriedNotePath(sessionId);
	return {
		note,
		join: [
			process.execPath,
			JOIN_QUIET,
			lastingPath(CARRIED_JOIN_SCRIPT),
			"--session",
			sessionId,
			"--noted",
			note,
		],
	};
}

/**
 * The words that look again for `session` carried to `to`, which a
 * carried join that gave up names as what its holder starts once the
 * window is woken. That may be hours on, so they name the script
 * through the install's link, as {@link carriedViewingOf} does, and the
 * machine itself: a note is fresh only around the carry's close, and a
 * join told to read one later would find nothing carried and close.
 */
export function carriedJoinWords(session: string, to: string): string[] {
	return [
		process.execPath,
		JOIN_QUIET,
		lastingPath(CARRIED_JOIN_SCRIPT),
		"--session",
		session,
		"--to",
		to,
	];
}

/** Writes a parked conversation's wake file, naming what asked; throws where it can't. */
export type WakeWriter = (file: string, sessionId: string, by: string) => void;

/**
 * Wake a conversation its running host holds parked, through its wake
 * file, as a sender's wake does (park.ts's askWake), so a spawn or reopen
 * answers it as one open there rather than refusing it (#2483). Answers
 * the hold it is open under, or nothing for one not parked or whose wake
 * couldn't be written, which stays parked.
 */
export function wakeHeld(
	sessionId: string,
	hold: HostHold,
	by: string,
	write: WakeWriter = writeWakeFile,
): HostHold | undefined {
	if (!hold.parked || hold.wake === undefined) return undefined;
	try {
		write(hold.wake, sessionId, by);
	} catch {
		// Unwritten, it stays parked, and its answer says how it wakes.
		return undefined;
	}
	const { parked: _parked, wake: _wake, ...held } = hold;
	return { ...held, open: true };
}

/** Write a wake file whole, never in place, since a host reads it as it appears. */
function writeWakeFile(file: string, sessionId: string, by: string): void {
	writeWhole(
		file,
		`${JSON.stringify({ session: sessionId, messageId: by, at: new Date().toISOString() })}\n`,
	);
}

/** What a reader says of a conversation a host holds, and how to reach it. */
export function heldByHost(sessionId: string, hold: HostHold): string {
	if (hold.stranded)
		// Not running, it hears no release, and has no presence to end: only
		// its host's next start, or a close sent to its socket, lets it go.
		// core.nix names each host's unit after its key.
		return `Session ${sessionId} is held but not running in the ${hold.key} host, since its last start or park failed, so nothing else was opened on its log, which would give it a second writer. The host tries it again as it next starts; systemctl --user restart pi-host-${hold.key}.service starts it now, and restarts every conversation it hosts.`;
	const where = hold.open
		? `is open in the ${hold.key} host`
		: hold.parked
			? `is parked in the ${hold.key} host, and wakes as anything is written to its wake file${hold.wake ? `, ${hold.wake}` : ""}, as a message to it, a key in its window, or a quest spawn or reopen of it writes`
			: `is kept by the ${hold.key} host, which takes it up again as it starts`;
	return `Session ${sessionId} ${where}, so nothing else was opened on its log, which would give it a second writer. Reach it through its host, with the launcher's Go To or: ${attachWords(hold, sessionId).join(" ")}`;
}
