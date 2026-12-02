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
 * keeps where it is (NEVER_HANDED_OFF). Where the hold can't be had, the
 * wake loads it in the host as before, so a wake never fails for it.
 */

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import type { RosterEntry } from "../../lib/core/session/roster.ts";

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

/** What a host's wake asks before it loads a parked conversation. */
export interface WakeHandOff {
	/** Why `entry` stays in the host when woken, or undefined to hand it off. */
	staysBecause(entry: RosterEntry): string | undefined;
	/** Start `entry` in a hold of its own; rejects with why none was had. */
	start(entry: RosterEntry): Promise<void>;
}

/** Runs a command, settling once it exits; rejects when it fails. */
export type RunCommand = (
	command: string,
	args: readonly string[],
	options: { readonly cwd: string; readonly timeoutMs: number },
) => Promise<void>;

/** Run a command with node's execFile, rejecting with what it said on a failure. */
const runCommand: RunCommand = (command, args, options) =>
	new Promise((resolve, reject) => {
		execFile(
			command,
			[...args],
			{ cwd: options.cwd, timeout: options.timeoutMs },
			(error, _stdout, stderr) => {
				if (!error) {
					resolve();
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
 * needs no restart.
 */
export function wakeHandOff(options: {
	readonly key: string;
	readonly switchFile: string;
	readonly run?: RunCommand;
}): WakeHandOff {
	const realm = options.key.replace(/-(?:attended|background)$/, "");
	const run = options.run ?? runCommand;
	return {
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
		start: (entry) =>
			run(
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
			),
	};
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
