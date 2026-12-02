/**
 * A wake that hands a parked background conversation to a mycelium hold
 * of its own, rather than loading its log back into the shared host.
 *
 * WCJQSG, 1 December (d675fece, babe4600): a woken background
 * conversation should leave the host, so the host stops growing with
 * every conversation a message wakes. Its proof that day ended a hosted
 * conversation and started `mycelium holds add --detached --folder
 * <cwd> -- pi --session <log>`: the session came back under its own id
 * and address, its quest loaded and its inbox answering. A wake here
 * does the same in the host's own turn for the conversation, so no
 * close can land between them (backend.ts).
 *
 * It is off unless the switch's first line says `on`, since every
 * conversation it hands off runs in a pi of its own from then on. Only
 * a wake a message asked for: a window attaching resumes it here, for
 * the window to show. Never one opened for a window (attended), one whose open gave it an environment
 * of its own (a hold would start it without), or one the overnight rule
 * keeps where it is (NEVER_HANDED_OFF). Where the hold surely wasn't had,
 * since mycelium's list of holds names none on its log, the wake loads it
 * in the host as before; where that can't be told, it is left to the hold
 * it may have, never loaded beside it (council 000097, B).
 *
 * A record of each hand-off is written before the roster lets the
 * conversation go, and goes once the hold is known to run it, so a host
 * killed between the two finds it at its next start (`settleHandOffs`)
 * rather than losing the conversation (council 000097, A).
 */

import { execFile } from "node:child_process";
import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RosterEntry } from "../../lib/core/session/roster.ts";
import type { HostRoster } from "./roster.ts";

/**
 * Conversations no wake hands off, whatever the switch says. 8VBQXO's
 * background conversation sits on Joel's workspace, which the overnight
 * rule keeps exactly where it is (WCJQSG a8e03b8c, 1 December; OSPHT4
 * asked for this check by name, 5a3a98be).
 */
const NEVER_HANDED_OFF: ReadonlySet<string> = new Set([
	"01a1f737-9ce2-7041-a457-090c7dad4cd8",
]);

/**
 * The switch's name in the host service's state folder: `on` as its
 * first line hands woken background conversations off, anything else
 * or nothing keeps them here.
 */
export const WAKE_TO_HOLD_SWITCH = "wake-to-hold";

/** How long `mycelium holds add` may take to say it started the hold. */
const HOLD_START_MS = 30_000;

/** How long `mycelium held` may take to list the holds. */
const HELD_READ_MS = 20_000;

/** What a host's wake asks before it loads a parked conversation. */
export interface WakeHandOff {
	/** Why `entry` stays in the host when woken, or undefined to hand it off. */
	staysBecause(entry: RosterEntry): string | undefined;
	/**
	 * Note `entry` as being handed off, before the roster lets it go, so a
	 * host killed meanwhile finds it at its next start.
	 */
	note(entry: RosterEntry): void;
	/** Start `entry` in a hold of its own; rejects with why none was had. */
	start(entry: RosterEntry): Promise<void>;
	/**
	 * Whether a hold runs `entry`'s log now, as mycelium lists its holds:
	 * undefined where the list can't be read, which proves nothing either
	 * way.
	 */
	runs(entry: RosterEntry): Promise<boolean | undefined>;
	/** Its hand-off is settled, held here again or by a hold of its own. */
	settled(sessionId: string): void;
	/** Every hand-off noted and never settled, as a host killed mid-way left them. */
	unsettled(): RosterEntry[];
}

/** Runs a command, settling with what it printed once it exits; rejects when it fails. */
export type RunCommand = (
	command: string,
	args: readonly string[],
	options: { readonly cwd: string; readonly timeoutMs: number },
) => Promise<string>;

/** Run a command with node's execFile, rejecting with what it said on a failure. */
export const runCommand: RunCommand = (command, args, options) =>
	new Promise((resolve, reject) => {
		execFile(
			command,
			[...args],
			{ cwd: options.cwd, timeout: options.timeoutMs },
			(error, stdout, stderr) => {
				if (!error) {
					resolve(String(stdout));
					return;
				}
				const said = String(stderr).trim();
				reject(new Error(said === "" ? error.message : said));
			},
		);
	});

/**
 * The hand-off for the host keyed `key` (such as work-background), its
 * switch read at `switchFile` on each wake, so turning it on or off
 * needs no restart, and its records kept in `records`.
 */
export function wakeHandOff(options: {
	readonly key: string;
	readonly switchFile: string;
	readonly records: string;
	readonly run?: RunCommand;
}): WakeHandOff {
	const realm = options.key.replace(/-(?:attended|background)$/, "");
	const run = options.run ?? runCommand;
	const recordOf = (sessionId: string) =>
		join(options.records, `${sessionId}.json`);
	return {
		note(entry) {
			mkdirSync(options.records, { recursive: true, mode: 0o700 });
			const path = recordOf(entry.sessionId);
			const writing = `${path}.writing`;
			writeFileSync(writing, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
			renameSync(writing, path);
		},
		settled(sessionId) {
			rmSync(recordOf(sessionId), { force: true });
		},
		unsettled() {
			return recordsIn(options.records);
		},
		async runs(entry) {
			let listed: string;
			try {
				listed = await run("mycelium", ["--realm", realm, "held"], {
					cwd: tmpdir(),
					timeoutMs: HELD_READ_MS,
				});
			} catch {
				// No list read: nothing says whether a hold runs it.
				return undefined;
			}
			return heldNames(listed, entry);
		},
		staysBecause(entry) {
			if (NEVER_HANDED_OFF.has(entry.sessionId))
				return "the overnight rule keeps it in this host";
			if (entry.attended) return "it was opened for a window";
			if (entry.launch && Object.keys(entry.launch).length > 0)
				return "its open gave it an environment a hold would start it without";
			return switchedOn(options.switchFile)
				? undefined
				: "wakes hand nothing off while the switch is off";
		},
		async start(entry) {
			await run(
				"mycelium",
				[
					"--realm",
					realm,
					"holds",
					"add",
					"--detached",
					"--folder",
					entry.cwd,
					"--",
					"pi",
					"--session",
					entry.file,
				],
				// Started from a folder that stands, whatever became of its own.
				{ cwd: tmpdir(), timeoutMs: HOLD_START_MS },
			);
		},
	};
}

/**
 * Whether mycelium's list of holds, a JSON line a hold, names a hold
 * running `entry`'s log: one whose `--session` or `--session-id` is its
 * path or its session's id, as a word or inside a shell's line, never a
 * word that merely holds the id, such as a note or a fork's source
 * (council 000085, A). A hold that is gone, running no pi and not
 * parked, owns nothing, so it is passed over (council 000037, A).
 * Undefined where a line can't be parsed, which may be the one; a line
 * that parses with no command starts no pi, so it is passed over
 * (council 000085, E).
 */
export function heldNames(
	listed: string,
	entry: RosterEntry,
): boolean | undefined {
	for (const line of listed.split("\n")) {
		if (line.trim() === "") continue;
		let hold: unknown;
		try {
			hold = JSON.parse(line);
		} catch {
			// A line it can't read may be the hold that runs it.
			return undefined;
		}
		if (typeof hold !== "object" || hold === null) continue;
		const command = "command" in hold ? hold.command : undefined;
		if (!Array.isArray(command) || gone(hold)) continue;
		const session = sessionNamed(command);
		if (
			session === entry.file ||
			session === entry.sessionId ||
			// Its log by another path, as pi names a log for its session.
			session?.endsWith(`_${entry.sessionId}.jsonl`) === true
		)
			return true;
	}
	return false;
}

/** A `--session` or `--session-id` and its value, as one word or two. */
const SESSION_FLAG = /^--session(?:-id)?(?:=(.*))?$/;

/** The same inside a shell's line, as a held `sh -c` start carries it. */
const SESSION_IN_LINE = /(?:^|\s)--session(?:-id)?(?:=|\s+)(\S+)/;

/** Whether a listed hold is gone: no pi runs under it, and it isn't parked. */
function gone(hold: object): boolean {
	const pid = "pid" in hold ? hold.pid : undefined;
	const parked = "parked" in hold ? hold.parked : undefined;
	return pid === 0 && parked !== true;
}

/** What a held command names as its session, in any of its forms, if any. */
function sessionNamed(command: readonly unknown[]): string | undefined {
	for (const [at, word] of command.entries()) {
		if (typeof word !== "string") continue;
		const flag = SESSION_FLAG.exec(word);
		if (flag) {
			if (flag[1] !== undefined) return flag[1];
			const value = command[at + 1];
			return typeof value === "string" ? value : undefined;
		}
		const inLine = word.includes(" ") ? SESSION_IN_LINE.exec(word) : null;
		if (inLine?.[1] !== undefined) return unquoted(inLine[1]);
	}
	return undefined;
}

/** A shell word with the quotes around it taken off. */
function unquoted(word: string): string {
	return word.replace(/^(['"])(.*)\1$/, "$2");
}

/** Every record in `folder` that reads as a roster entry; a torn one is skipped. */
function recordsIn(folder: string): RosterEntry[] {
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		// No folder: nothing was ever handed off here.
		return [];
	}
	const entries: RosterEntry[] = [];
	for (const name of names.sort()) {
		if (!name.endsWith(".json")) continue;
		try {
			const entry: unknown = JSON.parse(
				readFileSync(join(folder, name), "utf8"),
			);
			if (isEntry(entry)) entries.push(entry);
		} catch {
			// Written whole by rename, so only a stranger's file reads torn.
		}
	}
	return entries;
}

/** Whether `value` has what a hand-off needs of a roster entry. */
function isEntry(value: unknown): value is RosterEntry {
	return (
		typeof value === "object" &&
		value !== null &&
		"sessionId" in value &&
		typeof value.sessionId === "string" &&
		"file" in value &&
		typeof value.file === "string" &&
		"cwd" in value &&
		typeof value.cwd === "string"
	);
}

/**
 * Settle what a host killed mid-hand-off left, as the next one starts and
 * before it resumes its roster: one a hold runs is that hold's; one the
 * roster holds again is settled; one no hold is listed for yet is
 * answered, still noted, for the host to look at again a recheck on,
 * since the hold its killed start asked for may show yet (council
 * 000037, B); one it can't tell is left noted and named, never resumed
 * beside a hold it may have, and answered too, so the host keeps looking
 * while it runs (council 000121, A). It never fails the host's start: a record
 * it can't settle is said and left for the next, and once mycelium's
 * holds can't be read no other record waits on asking again (council
 * 000085, G).
 */
export async function settleHandOffs(
	handOff: WakeHandOff,
	roster: HostRoster,
	say?: (line: string) => void,
): Promise<RosterEntry[]> {
	const lookAgain: RosterEntry[] = [];
	let unread = false;
	for (const entry of handOff.unsettled()) {
		try {
			const runs = unread ? undefined : await handOff.runs(entry);
			if (runs === undefined) {
				unread = true;
				say?.(
					`${entry.sessionId}: its hand-off to a hold of its own was never settled, and mycelium's holds can't be read, so it is left noted and looked at again in a minute`,
				);
				lookAgain.push(entry);
				continue;
			}
			if (
				!runs &&
				!roster.entries().some((held) => held.sessionId === entry.sessionId)
			) {
				lookAgain.push(entry);
				say?.(
					`${entry.sessionId}: no hold is listed on its log after a hand-off this host never settled, so it is looked at again in a minute before it is held here again`,
				);
				continue;
			}
			handOff.settled(entry.sessionId);
		} catch (error) {
			say?.(
				`${entry.sessionId}: its unsettled hand-off couldn't be settled (${error instanceof Error ? error.message : String(error)}), so it is left noted and looked at again in a minute`,
			);
			lookAgain.push(entry);
		}
	}
	return lookAgain;
}

/** Whether the switch's first line says `on`; a missing or unreadable one is off. */
function switchedOn(file: string): boolean {
	try {
		return readFileSync(file, "utf8").split("\n", 1)[0]?.trim() === "on";
	} catch {
		// No switch, or none readable: nothing is handed off.
		return false;
	}
}
