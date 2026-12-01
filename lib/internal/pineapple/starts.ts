/**
 * Which commands start more agents: pi itself, a host of conversations
 * or a carried session; systemctl starting a host's unit; a script that
 * starts a host or moves conversations into one; `pi-packages update`;
 * or a mycelium verb that starts a session. A stop on a quest, a realm or
 * everything holds these, so a session it parks can't start more agents
 * to carry on for it. Kept apart from the other writes, since what counts
 * as a start changes with the programs that start agents, not with git.
 */

import type { WriteCall } from "./writes.ts";

/**
 * systemctl's verbs that start a unit or make it start. Stopping, killing
 * or disabling one only takes agents away, which a stop never holds back.
 */
const START_VERBS = new Set([
	"start",
	"restart",
	"try-restart",
	"reload-or-restart",
	"try-reload-or-restart",
	"enable",
	"reenable",
]);

/** systemctl's options that take a value, so it isn't read as the verb. */
const SYSTEMCTL_VALUED = new Set([
	"-H",
	"--host",
	"-M",
	"--machine",
	"-p",
	"--property",
	"-t",
	"--type",
	"--state",
	"-s",
	"--signal",
	"--kill-whom",
	"-n",
	"--lines",
	"-o",
	"--output",
	"--root",
	"--job-mode",
]);

/** The units a pi host or a hosted conversation runs as, globs included. */
const HOST_UNIT = /^(?:pi-host|pi-conversation|mycelium-pi)[-*@]|^pi-\*/;

/** The harness's scripts that start a host or move conversations into one. */
const HOST_SCRIPT =
	/(?:^|\/)(?:host-(?:cutover|drain|release|take-up|join)|pi-host|pi-carry)\.(?:ts|mjs)$/;

/** Programs that start pi, a host of conversations, or a carried session. */
const PI_PROGRAMS = new Set(["pi", "pi-host", "pi-carry"]);

/** What a pi program is asked that starts nothing. */
const PI_ASKS = new Set(["--version", "-v", "--help", "-h"]);

/**
 * pi's commands and modes that start no agent, as its CLI documents
 * them: its packages and settings, listing its models and exporting a
 * session.
 */
const PI_TOOLS = new Set([
	"install",
	"remove",
	"uninstall",
	"update",
	"list",
	"config",
]);
const PI_MODES = new Set(["--list-models", "--export"]);

/** pi's own package, as a package runner names it, with any version. */
const PI_PACKAGE = /^pi-coding-agent(?:@.*)?$/;

/** pi's command-line program, run as a script from its package. */
const PI_CLI = /(?:^|\/)pi-coding-agent\/(?:.*\/)?[^/]+\.[cm]?js$/;

/**
 * mycelium's verbs that start a session: carrying a quest's sessions to
 * another machine, starting a program held there, or sprouting one.
 */
const MYCELIUM_STARTS = new Set(["carry", "start", "sprout"]);

/**
 * A command that starts agents: pi itself, a host or a carried session;
 * systemctl starting or restarting a host's unit; a script that starts a
 * host or moves conversations, run as the program; or `pi-packages
 * update`, which restarts every host onto the install it moves; or a
 * mycelium verb that starts a session. A script only named, as `cat` or
 * `git diff` name one, starts nothing.
 */
export function startIn(name: string, args: string[]): WriteCall | undefined {
	if (name === "systemctl") return unitStart(args);
	if (name === "mycelium") return myceliumStart(args);
	if (name === "pi-packages" && args.includes("update")) {
		return { action: "pi-packages update", kind: "start" };
	}
	const program = PI_PACKAGE.test(name) ? "pi" : name;
	if (PI_PROGRAMS.has(program)) {
		if (args.length > 0 && args.every((word) => PI_ASKS.has(word))) {
			return undefined;
		}
		if (program === "pi" && startsNoAgent(args)) return undefined;
		return { action: program, kind: "start" };
	}
	const valued = RUNNER_VALUED.get(name);
	const at =
		valued === undefined
			? -1
			: scriptAt(args, valued, RUNNER_FLAGS.get(name) ?? new Set());
	const preloaded =
		valued === undefined
			? []
			: loadedFirst(
					at === -1 || testsIn(name, args.slice(0, at))
						? args
						: args.slice(0, at),
				);
	if (preloaded.some((module) => PI_CLI.test(module))) {
		return { action: "pi", kind: "start" };
	}
	const host = preloaded.find((module) => HOST_SCRIPT.test(module));
	if (host !== undefined) return hostStart(host);
	const script = valued === undefined ? name : args[at];
	if (script !== undefined && PI_CLI.test(script)) {
		const after = args.slice(args.indexOf(script) + 1);
		return startsNoAgent(after) ? undefined : { action: "pi", kind: "start" };
	}
	if (script === undefined || !HOST_SCRIPT.test(script)) return undefined;
	return hostStart(script);
}

/** The start of the host or move `script`, one of `HOST_SCRIPT`'s. */
function hostStart(script: string): WriteCall {
	const moves =
		script
			.split("/")
			.at(-1)
			?.replace(/\.(?:ts|mjs)$/, "") ?? script;
	return { action: `pi ${moves}`, kind: "start" };
}

/** Whether pi, given `args`, runs one of its commands or modes that start no agent. */
function startsNoAgent(args: string[]): boolean {
	return PI_TOOLS.has(args[0] ?? "") || args.some((word) => PI_MODES.has(word));
}

/** node's options whose value is the next word, a path among them. */
const NODE_VALUED = [
	"--import",
	"--require",
	"-r",
	"--loader",
	"--experimental-loader",
	"--env-file",
	"--env-file-if-exists",
	"--watch-path",
	"--test-reporter",
	"--test-reporter-destination",
	"--title",
	"-C",
	"--conditions",
	"--redirect-warnings",
	"--report-filename",
	"--cpu-prof-name",
	"--heap-prof-name",
	"--localstorage-file",
];

/**
 * Each runner's options whose value is the next word, so that word
 * isn't taken for the script it runs. Each runner has its own, since
 * one option means two things: node's `-r` loads a module, deno's
 * reloads and takes no value. A long one listed here changes nothing
 * held, since `scriptAt` reads past any long option it doesn't know as
 * well; a short one does, and the list keeps the reading exact.
 */
const RUNNER_VALUED = new Map<string, Set<string>>([
	["node", new Set(NODE_VALUED)],
	[
		"tsx",
		new Set([
			...NODE_VALUED,
			"--tsconfig",
			"--include",
			"--exclude",
			"--ignore",
		]),
	],
	["bun", new Set(["--preload", "-r", "--require", "--env-file", "--cwd"])],
	[
		"deno",
		new Set([
			"--import-map",
			"--config",
			"-c",
			"--cert",
			"--location",
			"--preload",
		]),
	],
]);

/** node's long options that take no value, which tsx's take too. */
const NODE_FLAGS = [
	"--test",
	"--test-only",
	"--watch",
	"--watch-preserve-output",
	"--no-warnings",
	"--no-deprecation",
	"--trace-warnings",
	"--trace-deprecation",
	"--throw-deprecation",
	"--pending-deprecation",
	"--experimental-strip-types",
	"--no-experimental-strip-types",
	"--experimental-transform-types",
	"--experimental-vm-modules",
	"--experimental-test-coverage",
	"--enable-source-maps",
	"--expose-gc",
	"--inspect",
	"--inspect-brk",
	"--inspect-wait",
	"--preserve-symlinks",
	"--preserve-symlinks-main",
	"--abort-on-uncaught-exception",
	"--disable-sigusr1",
	"--frozen-intrinsics",
	"--no-addons",
];

/**
 * Each runner's long options that take no value, so the word after one
 * may be the script it runs, not that option's value.
 */
const RUNNER_FLAGS = new Map<string, ReadonlySet<string>>([
	["node", new Set(NODE_FLAGS)],
	["tsx", new Set([...NODE_FLAGS, "--no-cache"])],
	["bun", new Set(["--watch", "--hot", "--smol", "--bun", "--silent"])],
	[
		"deno",
		new Set([
			"--allow-all",
			"--allow-read",
			"--allow-write",
			"--allow-net",
			"--allow-env",
			"--allow-run",
			"--allow-ffi",
			"--allow-sys",
			"--no-check",
			"--no-prompt",
			"--watch",
			"--quiet",
			"--unstable",
		]),
	],
]);

/**
 * Whether the runner `name`, given `before` ahead of its first script,
 * runs tests: then it runs every file it is named, not only the first.
 */
function testsIn(name: string, before: string[]): boolean {
	if (name === "deno" || name === "bun") return before[0] === "test";
	return before.includes("--test");
}

/**
 * Whether `word` is a long option no list knows, giving no value after
 * `=`, so the next word may be its value rather than the script. A
 * runner's own flags take none.
 */
function mayTakeNext(
	word: string,
	valued: Set<string>,
	flags: ReadonlySet<string>,
): boolean {
	return (
		word.startsWith("--") &&
		!word.includes("=") &&
		!valued.has(word) &&
		!flags.has(word)
	);
}

/** A word naming a script a runner can run or load. */
const SCRIPT = /\.[cm]?[jt]s$/;

/**
 * Where in `args` the script a runner runs is: its first word named as
 * a script but no valued option's value, so `--env-file x` and the
 * module `--import start.mjs` loads first aren't taken for it. A script
 * named just after a long option no list knows may be that option's
 * value, so the next script is taken instead and the one before read as
 * loaded first: a start is held rather than missed. -1 when it runs
 * none.
 */
function scriptAt(
	args: string[],
	valued: Set<string>,
	flags: ReadonlySet<string>,
): number {
	const isScript = (word: string, at: number): boolean =>
		!word.startsWith("-") &&
		!valued.has(args[at - 1] ?? "") &&
		SCRIPT.test(word);
	let found = args.findIndex(isScript);
	while (found > 0 && mayTakeNext(args[found - 1] ?? "", valued, flags)) {
		const from = found + 1;
		const next = args
			.slice(from)
			.findIndex((word, at) => isScript(word, at + from));
		if (next === -1) break;
		found = from + next;
	}
	return found;
}

/**
 * The scripts named before the one a runner runs, `before`, as a word
 * or after an option's `=`. Each is read as a start in its own right,
 * whatever option names it: a module loaded first runs in full, and an
 * option no list here knows, giving its value after `=`, is still read.
 * Words after the script are its own arguments, which the runner loads
 * nothing from, unless it runs tests, which it runs every one of.
 */
function loadedFirst(before: string[]): string[] {
	return before.flatMap((word) => {
		const named = word.startsWith("-") ? word.split(/[=](.*)/su)[1] : word;
		return named !== undefined && SCRIPT.test(named) ? [named] : [];
	});
}

/** `mycelium [--realm name] <verb>` starting a session somewhere. */
function myceliumStart(args: string[]): WriteCall | undefined {
	const words = args.filter(
		(word, at) => !word.startsWith("-") && args[at - 1] !== "--realm",
	);
	const verb = words[0];
	if (verb === undefined || !MYCELIUM_STARTS.has(verb)) return undefined;
	return { action: `mycelium ${verb}`, kind: "start" };
}

/** `systemctl [options] <verb> <unit...>` starting a host's unit. */
function unitStart(args: string[]): WriteCall | undefined {
	const found: string[] = [];
	for (let at = 0; at < args.length; at += 1) {
		const word = args[at] ?? "";
		if (SYSTEMCTL_VALUED.has(word)) at += 1;
		else if (!word.startsWith("-")) found.push(word);
	}
	const [verb, ...units] = found;
	if (verb === undefined || !START_VERBS.has(verb)) return undefined;
	if (!units.some((unit) => HOST_UNIT.test(unit))) return undefined;
	return { action: `pi host ${verb}`, kind: "start" };
}
