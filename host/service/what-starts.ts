/**
 * What a host would run if it started now, beside what it runs: the
 * harness code its own process loads, and the unit systemd starts it by.
 *
 * A running host keeps both for its life. Its conversations follow the
 * install between their runs (reload-workflow's follower), but the host
 * program, and the code under host/ it loads once, move only when the
 * process does; the unit is `X-SwitchMethod=keep-old`, so a switch that
 * gives it a new pi leaves the old one running too (OSPHT4's found loss,
 * 10 November). Each is read as one fingerprint, so a host compares two
 * strings: a version whose host code is byte for byte the same as its
 * own, or a unit file no switch rewrote, asks for nothing.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { RolledCode } from "../../lib/core/session/host.ts";
import { dependenciesReady } from "../../lib/internal/reload/follow.ts";
import { headFromFiles } from "../../lib/internal/reload/head.ts";
import { installOfVersion } from "../../lib/internal/reload/loaded.ts";

/**
 * The host program, from a version's root: the entry a unit starts,
 * which starts the stripped-source cache before it runs the program,
 * and the program itself, which a unit written before that entry
 * starts directly.
 */
export const HOST_ENTRIES = [
	"scripts/pi-host.mjs",
	"scripts/pi-host.ts",
] as const;

/**
 * What a host loads beside its own modules: the third-party packages it
 * imports, which these two decide.
 */
const DEPENDENCY_FILES = ["package.json", "pnpm-lock.yaml"] as const;

/** How long one git call may take before its answer counts as no step back. */
const GIT_TIMEOUT_MS = 5_000;

/** How long one systemctl call may take before the unit counts as unread. */
const SYSTEMCTL_TIMEOUT_MS = 5_000;

/**
 * A module's relative imports, each a static import or re-export that
 * isn't type-only, a side-effect import, or a dynamic import of a
 * literal. Type-only imports vanish as node strips types, so a change to
 * a module only they reach changes nothing the host runs.
 */
const IMPORTS = [
	/(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?[^;'"]*?\sfrom\s*["'](\.{1,2}\/[^"']+)["']/g,
	/(?:^|[\n;])\s*import\s*()["'](\.{1,2}\/[^"']+)["']/g,
	/\bimport\(\s*()["'](\.{1,2}\/[^"']+)["']\s*\)/g,
] as const;

/**
 * The fingerprint of the harness code a host started from `root` loads
 * itself: every module its program reaches through relative imports,
 * by path and content, and the files that decide its packages. A module
 * that can't be read is fingerprinted as missing, so a version that lost
 * one differs from one that has it.
 */
export async function hostCodeOf(root: string): Promise<string> {
	const hash = createHash("sha256");
	for (const file of await hostModules(root)) {
		hash.update(`${relative(root, file)}\0`);
		hash.update(await contentOf(file));
		hash.update("\0");
	}
	for (const name of DEPENDENCY_FILES) {
		hash.update(`${name}\0`);
		hash.update(await contentOf(join(root, name)));
		hash.update("\0");
	}
	return hash.digest("hex");
}

/**
 * How a process started from the version at `root` asks whether its
 * install has moved on to other host code: each ask answers why, or
 * nothing while the install's `current` still names the same host code,
 * its packages are still installing, or `root` lies outside an install,
 * such as a tree. A version's code never changes under its name, so
 * each is read once, its own only at the first ask, as a child starts
 * on a loaded machine and reads nothing it doesn't need to listen.
 */
export function installMovesFrom(
	root: string,
): () => Promise<string | undefined> {
	const look = installLooksFrom(root);
	return async () => (await look()).moved;
}

/**
 * As `installMovesFrom`, but an ask that can't tell throws rather than
 * answering nothing: the install's `current` can't be read, or names a
 * version still installing, or one whose install failed. A child's roll
 * asks this way, so not knowing never reads as its code found current
 * again, which would drop what it waited for.
 */
export function installMovesOrThrowsFrom(
	root: string,
): () => Promise<string | undefined> {
	const look = installLooksFrom(root);
	return async () => {
		const { moved, unsure } = await look();
		if (unsure !== undefined) throw new Error(unsure);
		return moved;
	};
}

/**
 * How a child started from the version at `root` asks whether its
 * install's `current` has stepped back to a version older than its own:
 * one whose commit is an ancestor of its own. The install records
 * order only so: pi-packages names each version by its commit and builds
 * it as a clone of the install's mirror, detached there, so each
 * version's HEAD names its commit and its history holds every commit
 * before it. A move forward, onto a commit beside its own history, or
 * onto a rebuild of its own commit is no step back, nor is what can't be
 * read: a link, a version's HEAD, or git's answer. Each version is asked
 * of once git answers, since its commit never changes under its name; a
 * git that timed out or couldn't start answered nothing, so the next look
 * asks again.
 */
export function installStepsBackFrom(root: string): () => Promise<boolean> {
	const install = installOfVersion(root);
	if (install === undefined) return async () => false;
	const link = join(install, "current");
	const asked = new Map<string, boolean>();
	return async () => {
		const now = await realpath(link).catch(() => undefined);
		if (now === undefined) return false;
		const settled = asked.get(now);
		if (settled !== undefined) return settled;
		const back = await isBefore(now, root);
		if (back === undefined) return false;
		asked.set(now, back);
		return back;
	};
}

/**
 * Whether the commit `version` runs came before, and isn't, the one `root`
 * runs, as `root`'s history says; undefined when git gave no answer.
 */
async function isBefore(
	version: string,
	root: string,
): Promise<boolean | undefined> {
	const theirs = headFromFiles(version);
	const own = headFromFiles(root);
	if (theirs === undefined || own === undefined || theirs === own) return false;
	return new Promise<boolean | undefined>((done) => {
		execFile(
			"git",
			["-C", root, "merge-base", "--is-ancestor", theirs, own],
			{ timeout: GIT_TIMEOUT_MS },
			// It exits 0 for an ancestor, 1 for none, and fails for a commit
			// its history lacks, as one after its own. A git killed at its
			// timeout, or one that never started, said neither.
			(error) => done(error === null ? true : gitAnswered(error)),
		);
	});
}

/** false when git itself exited with a code, undefined when it was killed or never ran. */
function gitAnswered(error: {
	readonly code?: unknown;
	readonly killed?: boolean;
}): false | undefined {
	return typeof error.code === "number" && error.killed !== true
		? false
		: undefined;
}

/**
 * The code a child started from `root` rolls from and onto, each by its
 * version's name: `root`'s own, and the one its install's `current`
 * names now. Nothing for a version outside an install, or an install
 * whose `current` can't be read, which then names no code to roll onto.
 */
export function rolledCodeFrom(root: string): () => RolledCode | undefined {
	const install = installOfVersion(root);
	return () => {
		if (install === undefined) return undefined;
		try {
			return {
				from: basename(root),
				onto: basename(realpathSync(join(install, "current"))),
			};
		} catch {
			// Unreadable now: the roll goes on, naming no code to roll onto.
			return undefined;
		}
	};
}

/** What one ask of an install found: why it moved, or why it can't tell. */
interface InstallLook {
	readonly moved?: string;
	readonly unsure?: string;
}

/** Ask the install of the version at `root` what it now names, as `installMovesFrom` describes. */
function installLooksFrom(root: string): () => Promise<InstallLook> {
	const install = installOfVersion(root);
	if (install === undefined) return async () => ({});
	const link = join(install, "current");
	let code: Promise<string> | undefined;
	const codeOf = new Map<string, Promise<string>>();
	return async () => {
		code ??= hostCodeOf(root);
		const now = await realpath(link).catch(() => undefined);
		if (now === undefined)
			return { unsure: `the install's ${link} can't be read` };
		if (now === root) return {};
		if (!dependenciesReady(now))
			return {
				unsure: `the install's ${basename(now).slice(0, 12)} hasn't finished installing`,
			};
		let next = codeOf.get(now);
		if (!next) {
			next = hostCodeOf(now);
			codeOf.set(now, next);
		}
		if ((await next) === (await code)) return {};
		return {
			moved: `the install's ${basename(now).slice(0, 12)} changes the host's own code`,
		};
	};
}

/**
 * Ask, for any version a process runs, whether its install has moved on
 * to other host code, as `installMovesFrom` does for one: each version's
 * ask is kept, so a version is read once however often it is asked of.
 */
export function versionsMove(): (root: string) => Promise<string | undefined> {
	const asks = new Map<string, () => Promise<string | undefined>>();
	return (root) => {
		let ask = asks.get(root);
		if (!ask) {
			ask = installMovesFrom(root);
			asks.set(root, ask);
		}
		return ask();
	};
}

/** Every module the host program under `root` reaches, in a stable order. */
export async function hostModules(root: string): Promise<string[]> {
	const seen = new Set<string>();
	const waiting = HOST_ENTRIES.map((entry) => resolve(root, entry));
	for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
		if (seen.has(file)) continue;
		seen.add(file);
		let text: string;
		try {
			text = await readFile(file, "utf8");
		} catch {
			// A module the program names but the version lacks: kept in the
			// list, so its absence is part of the fingerprint.
			continue;
		}
		for (const specifier of relativeImports(text))
			waiting.push(resolve(dirname(file), specifier));
	}
	return [...seen].sort();
}

/** The relative specifiers a module imports at runtime. */
export function relativeImports(text: string): string[] {
	const found: string[] = [];
	for (const pattern of IMPORTS)
		for (const match of text.matchAll(pattern)) {
			const [, typeOnly, specifier] = match;
			if (!typeOnly && specifier) found.push(specifier);
		}
	return found;
}

async function contentOf(file: string): Promise<Buffer | string> {
	try {
		return await readFile(file);
	} catch {
		// Missing reads as a marker no file's bytes can be, as a whole.
		return "\u0000missing";
	}
}

/**
 * The systemd unit this process runs in, from its cgroup, or nothing
 * outside one: a host run by hand, or by a test.
 */
export async function ownUnit(
	cgroupFile = "/proc/self/cgroup",
): Promise<string | undefined> {
	let text: string;
	try {
		text = await readFile(cgroupFile, "utf8");
	} catch {
		// No cgroup file: not Linux, or no /proc, so no unit to speak of.
		return undefined;
	}
	const unified = text.split("\n").find((line) => line.startsWith("0::"));
	const unit = unified?.split("/").pop();
	return unit?.endsWith(".service") ? unit : undefined;
}

/** What says whether launchd runs a process as a job of its own. */
export interface LaunchdFacts {
	readonly platform: NodeJS.Platform;
	/** Its parent's pid, launchd's being 1. */
	readonly ppid: number;
	/** XPC_SERVICE_NAME, which launchd sets to a job's Label. */
	readonly service: string | undefined;
}

/**
 * The Label of the launchd job this process is, or nothing: a Mac's host
 * whose parent is launchd and whose Label names a pi host, as core's
 * darwin.nix starts it, through sh and env, each exec'd into the next.
 * A host started in a terminal carries the terminal's own name, and one
 * left behind by an exited parent has launchd as its parent too, so the
 * Label must name a pi host as well. The host keeps its Label from its
 * conversations (program.ts's HOST_ONLY), so a pi-host a tool starts
 * never carries it.
 */
export function ownLaunchdJob(
	facts: LaunchdFacts = processLaunchdFacts(),
): string | undefined {
	if (facts.platform !== "darwin" || facts.ppid !== LAUNCHD_PID)
		return undefined;
	const label = facts.service;
	return label !== undefined && PI_HOST_LABEL.test(label) ? label : undefined;
}

/** This process's facts for {@link ownLaunchdJob}, its Label read from `env`. */
export function processLaunchdFacts(
	env: NodeJS.ProcessEnv = process.env,
): LaunchdFacts {
	return {
		platform: process.platform,
		ppid: process.ppid,
		service: env.XPC_SERVICE_NAME,
	};
}

/** launchd's pid, every job's parent. */
const LAUNCHD_PID = 1;

/** A launchd Label naming a pi host: its last part starts `pi-host-`. */
const PI_HOST_LABEL = /(^|\.)pi-host-[^.]+$/;

/** Runs `systemctl --user` with these arguments, answering what it printed. */
export type Systemctl = (args: readonly string[]) => Promise<string>;

/** The machine's systemctl, for the login's own manager. */
export const userSystemctl: Systemctl = (args) =>
	new Promise((done, fail) => {
		execFile(
			"systemctl",
			["--user", ...args],
			{ timeout: SYSTEMCTL_TIMEOUT_MS },
			(error, stdout) => (error ? fail(error) : done(stdout)),
		);
	});

/**
 * Whether `pid` is the main process of `unit`, so a restart of the unit
 * restarts it: a host a test starts inside some other unit's cgroup, such
 * as a hosted conversation running the host tests, is never it.
 */
export async function isUnitMain(
	unit: string,
	pid: number,
	systemctl: Systemctl = userSystemctl,
): Promise<boolean> {
	try {
		const said = await systemctl(["show", unit, "--property=MainPID"]);
		return said.trim() === `MainPID=${pid}`;
	} catch {
		// systemd didn't answer: nothing shows this process is the unit's.
		return false;
	}
}

/**
 * Where `systemctl --user set-property` keeps what it sets: a resource
 * control systemd applies to the running unit at once, which never changes
 * what the unit starts. A jobs sorter writes and takes back such drop-ins
 * as it starts and stops, so counting them restarted every host at a
 * switch that added one (03:00, 27 Nov). The host asks the user manager,
 * which never reads the system's system.control, so only user.control is
 * left out. It trusts the folder, not what is in it: a drop-in put there
 * by hand, an ExecStart= or Environment= one too, goes unfollowed, as
 * systemd keeps that folder for set-property and nothing here writes to it.
 */
const SET_PROPERTY_FOLDER = /\/systemd\/user\.control\//;

/**
 * The fingerprint of the unit as systemd would start it now: where its
 * file and drop-ins resolve, which a switch moves to new store paths as it
 * rewrites them, leaving out what `systemctl set-property` wrote. Nothing
 * while systemd hasn't read a changed file yet, since a restart then would
 * start the old unit again; nor when systemd can't be asked.
 */
export async function unitDefinition(
	unit: string,
	systemctl: Systemctl = userSystemctl,
): Promise<string | undefined> {
	let said: string;
	try {
		said = await systemctl([
			"show",
			unit,
			"--property=NeedDaemonReload,FragmentPath,DropInPaths",
		]);
	} catch {
		// systemd didn't answer: nothing is known to have changed.
		return undefined;
	}
	const properties = new Map<string, string>();
	for (const line of said.split("\n")) {
		const at = line.indexOf("=");
		if (at > 0) properties.set(line.slice(0, at), line.slice(at + 1));
	}
	if (properties.get("NeedDaemonReload") !== "no") return undefined;
	const fragment = properties.get("FragmentPath") ?? "";
	if (fragment === "") return undefined;
	const files = [fragment, ...(properties.get("DropInPaths") ?? "").split(" ")];
	const resolved = await Promise.all(
		files
			.filter((file) => file !== "" && !SET_PROPERTY_FOLDER.test(file))
			.map((file) => realpath(file).catch(() => file)),
	);
	return resolved.join("\n");
}

/**
 * What moved between two of a unit's definitions, as the files systemd now
 * reads and those it no longer reads, so a restart says which file changed
 * rather than leaving it to be pieced together from the journal. Files are
 * counted, not just named, so one that two drop-ins now resolve to is said
 * as read a new number of times rather than as a new order, and one that
 * comes or goes says how many times it is read where that is more than
 * once. The clauses are joined with "; ", since a restart's reason joins
 * its own with ", and ", and each recounted file is a clause of its own,
 * since each already holds ", not ". A heap restart's line also joins
 * what it ends with "; ", but before its "as", so the two never meet.
 */
export function definitionMoves(before: string, now: string): string {
	const was = counted(before);
	const is = counted(now);
	const named = (counts: Map<string, number>, file: string) => {
		const count = counts.get(file) ?? 1;
		return count === 1 ? file : `${file} ${times(count)}`;
	};
	const came = [...is.keys()]
		.filter((file) => !was.has(file))
		.map((file) => named(is, file));
	const went = [...was.keys()]
		.filter((file) => !is.has(file))
		.map((file) => named(was, file));
	const recounted = [...is].flatMap(([file, count]) => {
		const had = was.get(file);
		return had === undefined || had === count
			? []
			: [`it reads ${file} ${times(count)}, not ${times(had)}`];
	});
	const moves = [
		...(came.length > 0 ? [`it now reads ${came.join(", ")}`] : []),
		...(went.length > 0 ? [`it no longer reads ${went.join(", ")}`] : []),
		...recounted,
	];
	return moves.length > 0
		? moves.join("; ")
		: "it reads the same files in a new order";
}

/** How many times a definition names each of its files. */
function counted(definition: string): Map<string, number> {
	const counts = new Map<string, number>();
	for (const file of definition.split("\n"))
		counts.set(file, (counts.get(file) ?? 0) + 1);
	return counts;
}

/** A count of reads, in words. */
function times(count: number): string {
	if (count === 1) return "once";
	if (count === 2) return "twice";
	return `${count} times`;
}
