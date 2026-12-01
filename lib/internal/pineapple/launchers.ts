/**
 * The options of the programs that run the command after their own, as
 * runs.ts reads them: those that take a value, so the command past them
 * is found. Each changes with its program alone, and each that
 * abbreviates was read against its own `--help`.
 */

import type { Options } from "./options.ts";

/** Words that run the command after them: their options, and how many words they take. */
export const WRAPPERS = new Map<string, Options & { readonly takes: number }>([
	["command", { letters: "", takes: 0 }],
	// A simple command after `coproc` runs as one; a named coproc is a
	// compound command, which the command model reads as such.
	["coproc", { letters: "", takes: 0 }],
	["builtin", { letters: "", takes: 0 }],
	["!", { letters: "", takes: 0 }],
	["exec", { letters: "a", takes: 0 }],
	["nohup", { letters: "", takes: 0 }],
	[
		"time",
		{
			letters: "fo",
			long: new Set(["--format", "--output"]),
			abbreviates: true,
			takes: 0,
		},
	],
	[
		"sudo",
		{
			letters: "CDghprRtTuU",
			long: new Set([
				"--chroot",
				"--user",
				"--group",
				"--prompt",
				"--chdir",
				"--host",
				"--role",
				"--type",
				"--other-user",
				"--close-from",
				"--command-timeout",
			]),
			abbreviates: true,
			takes: 0,
		},
	],
	[
		"run0",
		{
			letters: "uDg",
			long: new Set([
				"--user",
				"--group",
				"--nice",
				"--chdir",
				"--setenv",
				"--unit",
				"--property",
				"--description",
				"--slice",
				"--machine",
				"--background",
				"--area",
				"--lightweight",
				"--shell-prompt-prefix",
			]),
			abbreviates: true,
			takes: 0,
		},
	],
	[
		"timeout",
		{
			letters: "ks",
			long: new Set(["--kill-after", "--signal"]),
			abbreviates: true,
			takes: 1,
		},
	],
	["doas", { letters: "uC", takes: 0 }],
	[
		"ionice",
		{
			letters: "cnp",
			long: new Set(["--class", "--classdata", "--pid", "--pgid", "--uid"]),
			abbreviates: true,
			takes: 0,
		},
	],
	["caffeinate", { letters: "wt", takes: 0 }],
]);

/** env's options. */
export const ENV: Options = {
	letters: "uCSa",
	long: new Set([
		"--unset",
		"--chdir",
		"--split-string",
		"--argv0",
		"--env0-from",
	]),
	abbreviates: true,
};

/** env's option whose string it splits into the words it runs. */
export const SPLIT = new Set(["--split-string"]);

/**
 * Programs that run another command after their own options, those of
 * their options that take a value, so the command they run is found.
 */
export const LAUNCHERS = new Map<string, Options>([
	[
		"systemd-run",
		{
			letters: "upEMHC",
			long: new Set([
				"--unit",
				"--property",
				"--slice",
				"--setenv",
				"--description",
				"--working-directory",
				"--machine",
				"--host",
				"--uid",
				"--gid",
				"--nice",
				"--on-active",
				"--on-boot",
				"--on-startup",
				"--on-unit-active",
				"--on-unit-inactive",
				"--on-calendar",
				"--timer-property",
				"--path-property",
				"--socket-property",
				"--service-type",
				"--capsule",
				"--expand-environment",
				"--job-mode",
				"--json",
				"--root-directory",
				"--background",
			]),
			abbreviates: true,
		},
	],
	["setsid", { letters: "" }],
	[
		"nice",
		{ letters: "n", long: new Set(["--adjustment"]), abbreviates: true },
	],
	[
		"stdbuf",
		{
			letters: "ioe",
			long: new Set(["--input", "--output", "--error"]),
			abbreviates: true,
		},
	],
]);

/**
 * Programs that run a command after their options and one word of
 * their own, the cpus `taskset` pins it to or the priority `chrt` gives
 * it. Given `-p`, the word left is a running process's id, which
 * starts nothing. One whose word `mayLack` may be left out, as chrt's
 * priority is for a policy that takes none, is read both with it and
 * without.
 */
export const PINNERS = new Map<
	string,
	Options & { readonly mayLack?: boolean }
>([
	["taskset", { letters: "" }],
	[
		"chrt",
		{
			letters: "TPD",
			long: new Set(["--sched-runtime", "--sched-period", "--sched-deadline"]),
			abbreviates: true,
			mayLack: true,
		},
	],
]);

/** flock's options, before the file it locks. */
export const FLOCK: Options = {
	letters: "wE",
	long: new Set([
		"--timeout",
		"--wait",
		"--conflict-exit-code",
		"--start",
		"--length",
	]),
	abbreviates: true,
};

/** watch's options, before the command it runs again and again. */
export const WATCH: Options = {
	letters: "nqs",
	long: new Set(["--interval", "--equexit", "--shotsdir"]),
	abbreviates: true,
};

/** xargs's options. */
export const XARGS: Options = {
	letters: "adEILnPs",
	long: new Set([
		"--arg-file",
		"--delimiter",
		"--max-args",
		"--max-procs",
		"--max-chars",
		"--process-slot-var",
	]),
	abbreviates: true,
};
