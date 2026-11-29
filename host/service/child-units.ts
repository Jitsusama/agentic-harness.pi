/**
 * Where each child runs: a systemd unit of its own, and a slot of files.
 *
 * A conversation's child is an instance of the template unit core's
 * host.nix writes for the host's key, `pi-conversation-KEY@SLOT.service`,
 * so a host restart stops no conversation and systemd accounts each
 * one's memory alone. The template carries the host's environment, so
 * nothing secret passes through this code or a transient unit's record.
 *
 * A slot names one child's files in the host's runtime folder,
 * `pi-host/KEY.d/`: SLOT.json, written before the unit starts, holds
 * the roster entry of the conversation it resumes (none for a new
 * open), and is written again with what the host last held for it,
 * so a host taking the child up knows which id to replace. SLOT.sock is
 * where the child listens, and SLOT.d/ is the child's own, for its life,
 * which nothing here reads. The slot is the conversation's id for a
 * resume and a fresh one for an open; the child names its conversation
 * when it is watched, so routes go by that, never by the slot. A warm
 * spare's slot (spare.ts) is a fresh one too, its file `{"spare": true}`
 * until a take names what it resumes, with SLOT.warm or SLOT.taken
 * beside it.
 */

import { execFile } from "node:child_process";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { constants } from "node:os";
import { isAbsolute, join } from "node:path";
import {
	isHostKey,
	isRosterEntry,
	isSessionId,
	type RosterEntry,
} from "../../lib/core/session/roster.ts";
import { removeTreeOff } from "../../lib/internal/files/remove-tree.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { MAX_SOCKET_PATH_BYTES } from "./address.ts";
import { spareMarks } from "./spare.ts";

/** Where one child's files are, and the unit it runs as. */
export interface Slot {
	readonly name: string;
	readonly socket: string;
	readonly file: string;
	readonly folder: string;
	readonly unit: string;
}

/** How the supervisor asks systemd about its children's units. */
export interface Units {
	/** Start a unit, settling once systemd has taken the job. */
	start(unit: string): Promise<void>;
	/**
	 * Whether a unit has gone: stopped or failed, with nothing queued
	 * for it, rather than starting, running or stopping.
	 */
	gone(unit: string): Promise<boolean>;
	/** Stop a unit, settling once systemd has taken the job. */
	stop(unit: string): Promise<void>;
	/**
	 * Have systemd forget a unit that has gone, so one that failed isn't
	 * left listed as failed: each open's child is a unit of its own,
	 * never started again. Never throws, since nothing waits on it.
	 */
	forget(unit: string): Promise<void>;
	/**
	 * The CPU time a unit has spent, in whole ms, or undefined when
	 * systemd keeps no account of it or won't say. Never throws, since an
	 * answer it can't give only leaves a child to the wall clock.
	 */
	cpuSpentMs(unit: string): Promise<number | undefined>;
	/**
	 * How a unit that has gone last ended, as systemd says it, or
	 * undefined when it won't say: read before the unit is forgotten,
	 * which loses it. Never throws, since an ending it can't read only
	 * leaves the child's conversation resting.
	 */
	ending(unit: string): Promise<UnitEnding | undefined>;
}

/** How systemd says a unit's last run ended. */
export interface UnitEnding {
	/**
	 * systemd's `Result`: `success`, `exit-code`, `signal`, `core-dump`,
	 * `oom-kill`, `timeout` or another it names.
	 */
	readonly result: string;
	/** The signal that ended its main process, as `SIGKILL`, when one did. */
	readonly signal?: string;
	/**
	 * The processes in its unit the kernel's OOM killer and systemd-oomd
	 * killed, as systemd counts them from 259 on, when it counted any.
	 */
	readonly oomKills?: number;
}

/** The folder a host's children keep their slots in. */
export function slotFolder(runtimeDir: string, key: string): string {
	if (!isAbsolute(runtimeDir))
		throw new Error("Children need an absolute runtime folder");
	return join(runtimeDir, "pi-host", `${key}.d`);
}

/** The slot `name` names in `folder`, for the host keyed `key`. */
export function slotOf(folder: string, key: string, name: string): Slot {
	// A conversation's id, so it names no path or unit but its own.
	if (!isSessionId(name)) throw new Error(`Not a slot's name: ${name}`);
	if (!isHostKey(key)) throw new Error(`Not a host's key: ${key}`);
	const socket = join(folder, `${name}.sock`);
	if (Buffer.byteLength(socket) > MAX_SOCKET_PATH_BYTES)
		throw new Error(`A child's socket would be too long a path: ${socket}`);
	return {
		name,
		socket,
		file: join(folder, `${name}.json`),
		folder: join(folder, `${name}.d`),
		unit: `pi-conversation-${key}@${name}.service`,
	};
}

/**
 * Write what the child in `slot` resumes, before its unit starts:
 * `woken` when a park's wake asked for it, so the child keeps the wake
 * rather than resting parked again; `was` when its child became
 * `session` from another, which the next host replaces in the roster
 * if this one ended first. Written aside and renamed into place, so a
 * host killed mid-write leaves the last whole file, which names the id
 * the next host replaces.
 */
export async function writeSlot(
	slot: Slot,
	session: RosterEntry | undefined,
	woken = false,
	was?: string,
): Promise<void> {
	const held = session
		? {
				session,
				...(woken ? { woken } : {}),
				...(was !== undefined ? { was } : {}),
			}
		: {};
	await writeHeld(slot, held);
}

/** Write `slot` as a warm spare's, before its unit starts: it names nothing yet. */
export async function writeSpareSlot(slot: Slot): Promise<void> {
	await writeHeld(slot, { spare: true });
}

/** Whether `slot`'s file says a warm spare waits in it, untaken. */
export async function slotSpare(slot: Slot): Promise<boolean> {
	try {
		const held: unknown = JSON.parse(await readFile(slot.file, "utf8"));
		return isRecord(held) && held.spare === true;
	} catch {
		// Gone or half written: nothing says a spare waits there.
		return false;
	}
}

/**
 * The conversation `slot`'s file says its child became what it names
 * from, or undefined when it says none or can't be read.
 */
export async function slotWas(slot: Slot): Promise<string | undefined> {
	try {
		const held: unknown = JSON.parse(await readFile(slot.file, "utf8"));
		const was = isRecord(held) ? held.was : undefined;
		return typeof was === "string" && isSessionId(was) ? was : undefined;
	} catch {
		// Gone or half written: nothing says what it became from.
		return undefined;
	}
}

/**
 * Mark `slot`'s file forsaken, so a host taking the slot up stops its
 * child rather than watching it: one whose stop hadn't taken when its
 * host ended would otherwise be taken up, and might win the
 * conversation it claimed from the child that runs it. The mark keeps
 * `runs`, the conversation the child ran when forsaken, so that host
 * holds a start of it back until the child has gone.
 */
export async function forsakeSlot(slot: Slot, runs: string): Promise<void> {
	await writeHeld(slot, { forsaken: true, runs });
}

/** What a host that forsook a slot's child said of it. */
export interface Forsaken {
	/** The conversation the child ran, when its mark says one. */
	readonly runs: string | undefined;
}

/**
 * What `slot`'s file says of a child a host forsook, or undefined when
 * it says no host did.
 */
export async function slotForsaken(slot: Slot): Promise<Forsaken | undefined> {
	try {
		const held: unknown = JSON.parse(await readFile(slot.file, "utf8"));
		if (!isRecord(held) || held.forsaken !== true) return undefined;
		const { runs } = held;
		const named = typeof runs === "string" && isSessionId(runs);
		return { runs: named ? runs : undefined };
	} catch {
		// Gone or half written: nothing says it was forsaken.
		return undefined;
	}
}

/** Write `held` as `slot`'s file, aside and then renamed into place. */
async function writeHeld(slot: Slot, held: object): Promise<void> {
	await mkdir(join(slot.file, ".."), { recursive: true, mode: 0o700 });
	const aside = asideOf(slot);
	await writeFile(aside, `${JSON.stringify(held)}\n`, { mode: 0o600 });
	await rename(aside, slot.file);
}

/** Where `slot`'s file is written before it is renamed into place. */
function asideOf(slot: Slot): string {
	// Ends in none of a slot's suffixes, so `slotsIn` names no slot by it.
	return `${slot.file}.writing`;
}

/**
 * The conversation `slot`'s file says the host last held for its child,
 * or undefined when it names none or can't be read.
 */
export async function slotHolds(slot: Slot): Promise<string | undefined> {
	try {
		const held: unknown = JSON.parse(await readFile(slot.file, "utf8"));
		const session = isRecord(held) ? held.session : undefined;
		return isRosterEntry(session) ? session.sessionId : undefined;
	} catch {
		// Gone or half written: the child's answer says what it runs.
		return undefined;
	}
}

/** Remove a slot's files, once its child has gone. */
export async function clearSlot(slot: Slot): Promise<void> {
	await rm(slot.file, { force: true });
	await rm(asideOf(slot), { force: true });
	const marks = spareMarks(slot.file);
	await rm(marks.warm, { force: true });
	await rm(marks.taken, { force: true });
	await rm(slot.socket, { force: true });
	await removeTreeOff(slot.folder);
}

/**
 * The slots in `folder`, each named by any of its files, so one a child
 * left half cleared is found too.
 */
export async function slotsIn(folder: string, key: string): Promise<Slot[]> {
	let names: string[];
	try {
		names = await readdir(folder);
	} catch (error) {
		// No folder yet: no child has ever started under this key.
		if (error instanceof Error && Reflect.get(error, "code") === "ENOENT")
			return [];
		throw error;
	}
	const named = new Set(
		names
			.map((name) => name.replace(/\.(json|sock|d)$/, ""))
			.filter((name) => isSessionId(name)),
	);
	return [...named].map((name) => slotOf(folder, key, name));
}

/** What `systemctl --user` said: its exit code, what it printed and why. */
export interface Said {
	readonly code: number;
	readonly out: string;
	readonly err?: string;
}

/** Runs `systemctl --user` with these arguments. */
export type Systemctl = (args: readonly string[]) => Promise<Said>;

/**
 * How long `systemctl --user` may take to answer: it only queues a job
 * or reads a state, so one past this has a user manager that hangs,
 * and a slot waiting on it would otherwise wait for good.
 */
export const SYSTEMCTL_WITHIN_MS = 10_000;

const systemctl: Systemctl = (args) =>
	new Promise((resolve, reject) => {
		execFile(
			"systemctl",
			["--user", ...args],
			{ timeout: SYSTEMCTL_WITHIN_MS },
			(error, out, err) => {
				if (!error) return resolve({ code: 0, out, err });
				const code = Reflect.get(error, "code");
				if (typeof code === "number") return resolve({ code, out, err });
				if (error.killed)
					return reject(
						new Error(
							`systemctl --user ${args.join(" ")} gave no answer within ${SYSTEMCTL_WITHIN_MS} ms`,
						),
					);
				reject(error);
			},
		);
	});

/** What systemd said a refusal was for, after `what`, or `what` alone. */
function refused(what: string, { err }: Said): Error {
	const why = err?.trim();
	return new Error(why ? `${what}: ${why}` : what);
}

/** What systemd shows for a count it keeps no account of. */
const UNSET_COUNT = "18446744073709551615";

/** How many nanoseconds make the millisecond a CPU time is said in. */
const NS_PER_MS = 1_000_000n;

/** The value of `property` in what `systemctl show` printed, if any. */
function shown(out: string, property: string): string | undefined {
	const row = out.split("\n").find((line) => line.startsWith(`${property}=`));
	return row?.slice(property.length + 1).trim();
}

/**
 * What systemd's `ExecMainCode` says of a main process a signal ended,
 * killed or dumping core, as waitid's CLD_KILLED and CLD_DUMPED.
 */
const ENDED_BY_SIGNAL: ReadonlySet<string> = new Set(["2", "3"]);

/**
 * The signal numbered `status`, by name, or undefined for one unknown.
 * Where two names share a number, node lists the one the crash table
 * reads first, SIGABRT before SIGIOT and SIGIO before SIGPOLL, and the
 * first is taken; child-units.test.ts pins each crash signal's name (F8
 * on #2423).
 */
function signalNamed(status: string | undefined): string | undefined {
	if (!status || !/^\d+$/.test(status)) return undefined;
	const number = Number(status);
	return Object.entries(constants.signals).find(
		([, value]) => value === number,
	)?.[0];
}

/**
 * The OOM kills systemd counted in a unit, the kernel's and
 * systemd-oomd's summed, or undefined for none or none it keeps.
 */
function oomKilled(out: string): number | undefined {
	let kills = 0;
	for (const property of ["OOMKills", "ManagedOOMKills"]) {
		const count = shown(out, property);
		if (count && count !== UNSET_COUNT && /^\d+$/.test(count))
			kills += Number(count);
	}
	return kills > 0 ? kills : undefined;
}

/** The states a unit with nothing queued for it has gone in. */
const GONE = new Set(["inactive", "failed"]);

/**
 * A child's units as `run` asks systemd for them: started and stopped
 * without waiting on the job, so a unit whose start waits on a
 * readiness it never signals holds no one, and gone only once
 * stopped or failed with no job left, since a unit still activating,
 * or deactivating with a start queued behind it, is no unit gone.
 */
export function unitsOver(run: Systemctl): Units {
	return {
		async start(unit) {
			const said = await run(["start", "--no-block", unit]);
			if (said.code !== 0)
				throw refused(`systemd would not start ${unit}`, said);
		},
		async gone(unit) {
			const shown = await run(["show", "--property=ActiveState,Job", unit]);
			const { code, out } = shown;
			if (code !== 0)
				throw refused(`systemd would not say how ${unit} is`, shown);
			const said = new Map(
				out
					.split("\n")
					.filter((row) => row.includes("="))
					.map((row) => [
						row.slice(0, row.indexOf("=")),
						row.slice(row.indexOf("=") + 1),
					]),
			);
			return GONE.has(said.get("ActiveState") ?? "") && !said.get("Job");
		},
		async stop(unit) {
			const said = await run(["stop", "--no-block", unit]);
			if (said.code !== 0)
				throw refused(`systemd would not stop ${unit}`, said);
		},
		async forget(unit) {
			try {
				// Refused for a unit not failed, which has nothing to forget.
				await run(["reset-failed", unit]);
			} catch {
				// A user manager that hangs keeps a failed unit listed, no worse.
			}
		},
		async cpuSpentMs(unit) {
			try {
				const said = await run(["show", "--property=CPUUsageNSec", unit]);
				if (said.code !== 0) return undefined;
				const ns = shown(said.out, "CPUUsageNSec");
				if (!ns || ns === UNSET_COUNT || !/^\d+$/.test(ns)) return undefined;
				return Number(BigInt(ns) / NS_PER_MS);
			} catch {
				// A user manager that hangs leaves the child to the wall clock.
				return undefined;
			}
		},
		async ending(unit) {
			try {
				const said = await run([
					"show",
					"--property=Result,ExecMainCode,ExecMainStatus,OOMKills,ManagedOOMKills",
					unit,
				]);
				if (said.code !== 0) return undefined;
				const result = shown(said.out, "Result");
				if (!result) return undefined;
				const code = shown(said.out, "ExecMainCode") ?? "";
				const signal = ENDED_BY_SIGNAL.has(code)
					? signalNamed(shown(said.out, "ExecMainStatus"))
					: undefined;
				// A systemd before 259 shows neither count, so says no kills.
				const oomKills = oomKilled(said.out);
				return {
					result,
					...(signal ? { signal } : {}),
					...(oomKills ? { oomKills } : {}),
				};
			} catch {
				// A user manager that hangs says nothing of how the unit ended.
				return undefined;
			}
		},
	};
}

/** The user's systemd, as it runs each child's unit. */
export const systemdUnits: Units = unitsOver(systemctl);
