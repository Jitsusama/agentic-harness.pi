/**
 * What a command runs of another command, read from its words alone: the
 * program past any wrapper, and the command a launcher, a shell or a
 * runner of its own kind hands on. The write guard (writes.ts) judges
 * what is found here as it judges any command, so a start of agents is
 * seen however many programs stand in front of it.
 *
 * A runner that hands its command on some way this can't follow to the
 * letter (on another host, in a terminal or a multiplexer, once per
 * input, or from a package) is named as `opaque`, and only the starts in
 * what it runs are kept, without a directory, since where it runs isn't
 * known.
 *
 * The programs known here are a closed list, so one it doesn't know
 * hands its command on unseen: this reads the usual ways a command runs
 * another, and is no wall against a session set on getting past it.
 */

import {
	ENV,
	FLOCK,
	LAUNCHERS,
	PINNERS,
	SPLIT,
	WATCH,
	WRAPPERS,
	XARGS,
} from "./launchers.ts";
import {
	everyReading,
	givenLine,
	type LineOptions,
	named,
	type Options,
	optionsEnd,
	shortened,
	shortenedAt,
	takesNext,
} from "./options.ts";
import { splitWords } from "./split-string.ts";

/**
 * What a command runs: its words, a line a shell reads, or, where its
 * words read more than one way and which one runs isn't known from
 * them, each reading, every one of which is judged.
 */
export type Runs =
	| { readonly argv: string[]; readonly opaque?: string }
	| { readonly line: string; readonly opaque?: string }
	| { readonly either: readonly Runs[]; readonly opaque?: string };

/** Shells, whose `-c` runs a line of its own. */
export const SHELLS = new Set(["sh", "bash", "zsh", "dash"]);

/** A shell's options word that holds `-c`, alone or among others. */
const RUNS_LINE = /^-[A-Za-z]*c[A-Za-z]*$/;

/** `command`'s options that look a name up rather than run it. */
const LOOKS_UP = /^-[A-Za-z]*[vV]/;

/** ssh's options. */
export const SSH: Options = { letters: "BbcDEeFIiJLlmOoPpQRSWw" };

/** Programs that run a script, and the harness's own that runs a program after its `--`. */
const SCRIPT_RUNNERS = new Set(["node", "tsx", "bun", "deno"]);
const FENCE = /(?:^|\/)pi-fence\.[cm]?[jt]s$/;

/** npx's options. */
const NPX: Options = {
	letters: "pc",
	long: new Set([
		"--package",
		"--call",
		"--cache",
		"--registry",
		"--userconfig",
		"--prefix",
	]),
};

/** pnpm's options, and the verbs that run a program by name. */
const PNPM: Options = {
	letters: "CF",
	long: new Set([
		"--dir",
		"--filter",
		"--workspace-dir",
		"--reporter",
		"--loglevel",
		"--package",
	]),
};
const PNPM_RUNS = new Set(["exec", "dlx", "x"]);

/**
 * tmux's own options, and the verbs that run a command, by the options
 * of each that take a value, as its manual gives them.
 */
const TMUX: Options = { letters: "cfLST" };
const TMUX_RUNS = new Map<string, Options>(
	(
		[
			[["new-session", "new"], "cefFnstxy"],
			[["new-window", "neww"], "ceFnt"],
			[["split-window", "splitw"], "celtF"],
			[["respawn-pane", "respawnp", "respawn-window", "respawnw"], "cet"],
			[["run-shell", "run"], "cdt"],
			[["send-keys", "send"], "cNt"],
			[["display-popup", "popup"], "bcdehsStTwxy"],
		] as const
	).flatMap(([verbs, letters]) =>
		verbs.map((verb): [string, Options] => [verb, { letters }]),
	),
);

/** screen's options, and those that only reach a session already there. */
const SCREEN: Options = { letters: "SctehpTsX" };
const SCREEN_REACHES = new Set([
	"-r",
	"-R",
	"-x",
	"-D",
	"-ls",
	"-list",
	"-wipe",
	"-Q",
	"-X",
]);

/**
 * Privilege wrappers that open a shell of their own, reading stdin, when
 * left with no command: given one of these options, or, for `run0`, any.
 */
const OPENS_SHELL = new Map<string, RegExp>([
	// Of its long options, `--lo` starts only --login and `--sh` only --shell.
	["sudo", /^(-[A-Za-z]*[is][A-Za-z]*|--lo(g(in?)?)?|--sh(e(ll?)?)?)$/],
	["doas", /^-[A-Za-z]*s[A-Za-z]*$/],
	["run0", /^/],
]);

/** The shell a wrapper with no command opens, standing for any. */
const OPENED = ["sh"];

/** su's options: `-s /bin/zsh` takes a value, `--command` a line. */
const SU: LineOptions = {
	letters: "sgGw",
	long: new Set([
		"--shell",
		"--group",
		"--supp-group",
		"--whitelist-environment",
	]),
	lines: new Set(["--command", "--session-command"]),
	abbreviates: true,
};

/** util-linux script's options: `-O log` takes a value, `--command` a line. */
const SCRIPT: LineOptions = {
	letters: "BIOTmEo",
	long: new Set([
		"--log-in",
		"--log-out",
		"--log-io",
		"--log-timing",
		"--logging-format",
		"--echo",
		"--output-limit",
	]),
	lines: new Set(["--command"]),
	abbreviates: true,
};

/**
 * BSD's and macOS's script's options, `-t 0` taking a value, read with
 * util-linux's: past them, its file and the words it runs.
 */
const SCRIPT_WORDS: Options = {
	letters: `${SCRIPT.letters}t`,
	long: SCRIPT.long,
	abbreviates: true,
};

/**
 * The line su runs: its own `-c`, as `givenLine` reads it, or else the
 * one its shell is given. getopt moves su's options before its other
 * words, and every word past `--` is one of those: a leading `-`, the
 * user, then the shell's own words.
 */
function suLine(args: string[]): string | undefined {
	const given = givenLine(args, SU);
	if (given !== undefined) return given;
	const positional: string[] = [];
	for (let at = 0; at < args.length; at += 1) {
		const word = args[at] ?? "";
		if (word === "--") {
			positional.push(...args.slice(at + 1));
			break;
		}
		if (!word.startsWith("-") || word === "-") positional.push(word);
		else if (takesNext(word, SU)) at += 1;
	}
	const shell = positional.slice(positional[0] === "-" ? 2 : 1);
	const { end, line } = shellOptions(shell);
	return line ? shell[end] : undefined;
}

/**
 * Words from the program they run, past any wrapper; none when a wrapper
 * only looks the program up, as `command -v` does. A wrapper opening a
 * shell with no command, as `sudo -i` and `su` do, runs a shell reading
 * stdin.
 */
export function unwrapped(argv: string[]): string[] {
	let words = argv;
	let at = 0;
	while (at < words.length) {
		// A wrapper given by its path (/usr/bin/env, /run/wrappers/bin/sudo)
		// is the same wrapper, as everything after this reads it.
		const word = (words[at] ?? "").split("/").at(-1) ?? "";
		if (word === "command" && LOOKS_UP.test(words[at + 1] ?? "")) return [];
		if (word === "env") {
			const env = at;
			at += 1;
			while (at < words.length) {
				const next = words[at] ?? "";
				const split = splitString(next, words[at + 1]);
				if (split !== undefined) {
					// env reads the words it splits as its own, options first.
					words = [
						...words.slice(0, at),
						...split.words,
						...words.slice(at + split.takes),
					];
					continue;
				}
				// Read each way by `runs`.
				if (shortened(next, ENV)) return words.slice(env);
				if (next.startsWith("-")) at += takesNext(next, ENV) ? 2 : 1;
				// env sets any word holding `=` before its program, as
				// `a.b=1`, which no shell would take for an assignment.
				else if (next.includes("=")) at += 1;
				else break;
			}
			continue;
		}
		if (word === "direnv" && words[at + 1] === "exec") {
			at += 3;
			continue;
		}
		if (word === "su")
			return suLine(words.slice(at + 1)) === undefined &&
				shortenedAt(words, SU, at + 1, true) === undefined
				? OPENED
				: words.slice(at);
		const wrapper = WRAPPERS.get(word);
		if (wrapper === undefined) break;
		if (shortenedAt(words, wrapper, at + 1) !== undefined) break;
		const end = optionsEnd(words, wrapper, at + 1) + wrapper.takes;
		const opens = OPENS_SHELL.get(word);
		if (
			end >= words.length &&
			opens !== undefined &&
			(word === "run0" ||
				words.slice(at + 1, end).some((option) => opens.test(option)))
		)
			return OPENED;
		at = end;
	}
	return words.slice(at);
}

/**
 * The words `env -S` splits its string into, when this is that option,
 * as getopt_long reads it: `-S` ending a cluster or holding the rest of
 * it, or `--split-string` or a start of it, and how many words it takes.
 * A string GNU env refuses is split on blanks alone, as another env may
 * run it so.
 */
function splitString(
	word: string,
	next: string | undefined,
): { words: string[]; takes: number } | undefined {
	const valued = (value: string | undefined, takes: number) =>
		value === undefined
			? undefined
			: {
					words: splitWords(value) ?? value.split(/\s+/).filter(Boolean),
					takes,
				};
	if (word.startsWith("--")) {
		const equals = word.indexOf("=");
		if (!named(equals < 0 ? word : word.slice(0, equals), SPLIT, ENV))
			return undefined;
		return equals < 0 ? valued(next, 2) : valued(word.slice(equals + 1), 1);
	}
	if (!word.startsWith("-")) return undefined;
	const at = [...word.slice(1)].findIndex((letter) =>
		ENV.letters.includes(letter),
	);
	if (at < 0 || word[at + 1] !== "S") return undefined;
	const rest = word.slice(at + 2);
	return rest === "" ? valued(next, 2) : valued(rest, 1);
}

/** A shell's long options that take the next word as their value. */
const SHELL_VALUED = new Set(["--rcfile", "--init-file"]);

/**
 * Where a shell's options end, as it reads them: past `-o` and `-O` and
 * their value, alone or in a cluster, each taking the next word in turn,
 * as in `-euo pipefail` or `-oc pipefail 'line'`, its long
 * options that take one, and a lone `-` or `--`. Whether `-c` was among
 * them, and whether `-s` was, come with it.
 */
export function shellOptions(args: string[]): {
	end: number;
	line: boolean;
	stdin: boolean;
} {
	let line = false;
	let stdin = false;
	for (let at = 0; at < args.length; at += 1) {
		const word = args[at] ?? "";
		if (word === "--" || word === "-") return { end: at + 1, line, stdin };
		if (/^[-+][A-Za-z]+$/.test(word)) {
			line ||= RUNS_LINE.test(word);
			stdin ||= word.startsWith("-") && word.includes("s");
			at += word.slice(1).replace(/[^oO]/g, "").length;
		} else if (SHELL_VALUED.has(word)) at += 1;
		else if (!word.startsWith("--")) return { end: at, line, stdin };
	}
	return { end: args.length, line, stdin };
}

/**
 * The programs whose long options are read from any start of their
 * names, and those that read their options among their other words.
 * script reads its own in its runner, since BSD's reads its words as
 * they stand.
 */
const ABBREVIATING = new Map<string, Options>(
	(
		[
			...WRAPPERS,
			["env", ENV],
			...LAUNCHERS,
			...PINNERS,
			["flock", FLOCK],
			["watch", WATCH],
			["xargs", XARGS],
			["su", SU],
		] satisfies [string, Options][]
	).filter(([, options]) => options.abbreviates === true),
);
const PERMUTES = new Set(["su"]);

/**
 * A program given a shortened valued option (`shortenedAt`) read each
 * way it may be, every reading judged; none when it is given none.
 */
function eachWay(name: string, args: string[]): Runs | undefined {
	const options = ABBREVIATING.get(name);
	if (options === undefined) return undefined;
	const permutes = PERMUTES.has(name);
	if (shortenedAt(args, options, 0, permutes) === undefined) return undefined;
	const readings = everyReading(args, options, permutes);
	return readings === undefined
		? unread(name)
		: eitherOf(readings.map((read) => ({ argv: [name, ...read] })));
}

/**
 * What a program whose words read too many ways to judge each runs, as
 * far as the guard can tell: a pi start, named by the program, and a
 * shell reading what is piped in, so the call is held whatever it runs.
 */
function unread(name: string): Runs {
	return { either: [{ argv: OPENED }, { argv: ["pi"], opaque: name }] };
}

/** What a command runs of another command, if it runs one. */
export function runs(name: string, args: string[]): Runs | undefined {
	const read = eachWay(name, args);
	if (read !== undefined) return read;
	if (SHELLS.has(name)) {
		// The line is the first word past the options, wherever `-c` sat.
		const { end, line } = shellOptions(args);
		const given = line ? args[end] : undefined;
		return given === undefined ? undefined : { line: given };
	}
	if (name === "su") {
		const given = suLine(args);
		return given === undefined ? undefined : { line: given };
	}
	if (name === "eval")
		return args.length === 0 ? undefined : { line: args.join(" ") };
	// jobs-broker is what a fenced session is told to run in place of
	// systemd-run, and like mycelium it runs only what follows `--`.
	if (
		name === "mycelium" ||
		name === "jobs-broker" ||
		(SCRIPT_RUNNERS.has(name) && args.some((word) => FENCE.test(word)))
	) {
		const after = args.indexOf("--");
		return after < 0 ? undefined : { argv: args.slice(after + 1) };
	}
	const ran = LINE_RUNNERS.get(name)?.(args);
	if (ran !== undefined) return ran;
	if (name === "nix") return nixRuns(args);
	if (name === "nix-shell") {
		const flag = args.findIndex(
			(word) => word === "--run" || word === "--command",
		);
		const line = flag < 0 ? undefined : args[flag + 1];
		return line === undefined ? undefined : { line };
	}
	const opaque = OPAQUE.get(name);
	if (opaque !== undefined) {
		const ran = opaque(args);
		return ran === undefined ? undefined : { ...ran, opaque: name };
	}
	const pinner = PINNERS.get(name);
	if (pinner !== undefined) {
		const end = optionsEnd(args, pinner);
		return eitherOf([
			argvFrom(args.slice(end + 1)),
			pinner.mayLack ? argvFrom(args.slice(end)) : undefined,
		]);
	}
	const launcher = LAUNCHERS.get(name);
	return launcher === undefined
		? undefined
		: { argv: args.slice(optionsEnd(args, launcher)) };
}

/** Programs that run a command of their own, after a lock or again and again. */
const LINE_RUNNERS = new Map<string, (args: string[]) => Runs | undefined>([
	[
		"flock",
		(args) => {
			// Past its options comes the file it locks, then what runs.
			const rest = args.slice(optionsEnd(args, FLOCK) + 1);
			if (rest[0] === "-c" || rest[0] === "--command")
				return rest[1] === undefined ? undefined : { line: rest[1] };
			return argvFrom(rest[0] === "--" ? rest.slice(1) : rest);
		},
	],
	[
		"watch",
		(args) => {
			const at = optionsEnd(args, WATCH);
			const rest = args.slice(at);
			if (rest.length === 0) return undefined;
			const exec = args
				.slice(0, at)
				.some((word) => word === "--exec" || /^-[A-Za-z]*x/.test(word));
			// Without -x, watch hands its words to a shell as one line.
			return exec ? { argv: rest } : { line: rest.join(" ") };
		},
	],
	[
		"script",
		(args) => {
			// util-linux's runs the line a -c gives it, wherever the -c sits;
			// BSD's has no -c and runs the words after its file, a -c among
			// them that command's own. Which script this is isn't known from
			// its words, so both readings are judged. A reading given no command
			// opens a shell, which reads what is piped in. util-linux's reads
			// a shortened option each way, and past a few is held outright;
			// BSD's has no long options. BSD's refuses a -c among its own
			// options, running nothing.
			const readings = everyReading(args, SCRIPT, true);
			if (readings === undefined) return unread("script");
			const lines = readings.map((read) => givenLine(read, SCRIPT));
			const end = optionsEnd(args, SCRIPT_WORDS);
			const words = argvFrom(args.slice(end + 1));
			if (lines.every((line) => line === undefined) && words === undefined)
				return { argv: OPENED };
			return eitherOf([
				...lines.map((line) =>
					line === undefined ? { argv: OPENED } : { line },
				),
				refusesLine(args, end) ? undefined : (words ?? { argv: OPENED }),
			]);
		},
	],
]);

/**
 * Whether BSD's script refuses its options, the words before `end`: one
 * is util-linux's line option, not the value of one before it.
 */
function refusesLine(args: string[], end: number): boolean {
	for (let at = 0; at < end; at += 1) {
		const word = args[at] ?? "";
		if (ownLine(word)) return true;
		if (takesNext(word, SCRIPT_WORDS)) at += 1;
	}
	return false;
}

/**
 * Whether one of script's option words is util-linux's line option: a
 * start of `--command`, or a `-c` in a cluster before any letter that
 * takes the rest as its value.
 */
function ownLine(word: string): boolean {
	if (word.startsWith("--"))
		return named(word.split("=")[0] ?? word, SCRIPT.lines, SCRIPT);
	for (const letter of word.slice(1)) {
		if (letter === "c") return true;
		if (SCRIPT_WORDS.letters.includes(letter)) return false;
	}
	return false;
}

/** `nix shell …` and `nix develop …`, whose `-c` runs the words after it. */
function nixRuns(args: string[]): Runs | undefined {
	if (args[0] !== "shell" && args[0] !== "develop") return undefined;
	const flag = args.findIndex((word) => word === "-c" || word === "--command");
	return flag < 0 ? undefined : { argv: args.slice(flag + 1) };
}

/** Each opaque runner, and how it hands on what it runs. */
const OPAQUE = new Map<string, (args: string[]) => Runs | undefined>([
	[
		"ssh",
		(args) => {
			// Past ssh's options comes the host, then what runs there, which
			// ssh reads more options and a `--` ahead of, as its own source does.
			const host = optionsEnd(args, SSH);
			const rest = args.slice(optionsEnd(args, SSH, host + 1));
			return rest.length === 0 ? undefined : { line: rest.join(" ") };
		},
	],
	["xargs", (args) => argvFrom(args.slice(optionsEnd(args, XARGS)))],
	[
		"npx",
		(args) => {
			const call = args.findIndex((word) => word === "-c" || word === "--call");
			const line = call < 0 ? undefined : args[call + 1];
			if (line !== undefined) return { line };
			return argvFrom(args.slice(optionsEnd(args, NPX)));
		},
	],
	[
		"pnpm",
		(args) => {
			const verbAt = optionsEnd(args, PNPM);
			const verb = args[verbAt];
			if (verb === undefined) return undefined;
			// pnpm runs a program by name where no script or verb has it.
			if (!PNPM_RUNS.has(verb)) return { argv: args.slice(verbAt) };
			return argvFrom(args.slice(optionsEnd(args, PNPM, verbAt + 1)));
		},
	],
	[
		"tmux",
		(args) => {
			const verbAt = optionsEnd(args, TMUX);
			const shell = args.findIndex((word, at) => at < verbAt && word === "-c");
			if (shell >= 0 && args[shell + 1] !== undefined)
				return { line: args[shell + 1] ?? "" };
			const options = TMUX_RUNS.get(args[verbAt] ?? "");
			if (options === undefined) return undefined;
			const said: string[] = [];
			for (let at = verbAt + 1; at < args.length; at += 1) {
				const word = args[at] ?? "";
				if (word.startsWith("-") && word !== "-") {
					if (takesNext(word, options)) at += 1;
					continue;
				}
				said.push(word);
			}
			return said.length === 0 ? undefined : { line: said.join(" ") };
		},
	],
	[
		"screen",
		(args) => {
			if (args.some((word) => SCREEN_REACHES.has(word))) return undefined;
			return argvFrom(args.slice(optionsEnd(args, SCREEN)));
		},
	],
	...terminals(),
]);

/**
 * The terminals the harness opens sessions in, each running the command
 * after its `--` or `-e`, or after its own options: kitty, and its
 * remote control's `launch`; wezterm's `start` and `cli spawn`; ghostty,
 * alacritty, foot, xterm and konsole; zellij and niri, past their verbs;
 * and macOS's `open`, past its `--args`.
 */
function terminals(): [string, (args: string[]) => Runs | undefined][] {
	const KITTY: Options = {
		letters: "cdoT",
		long: new Set([
			"--config",
			"--override",
			"--directory",
			"--title",
			"--class",
			"--name",
			"--session",
			"--listen-on",
			"--start-as",
			"--watcher",
		]),
	};
	const LAUNCH: Options = {
		letters: "m",
		long: new Set([
			"--match",
			"--to",
			"--title",
			"--tab-title",
			"--type",
			"--cwd",
			"--env",
			"--var",
			"--location",
			"--next-to",
			"--os-window-title",
			"--os-window-name",
			"--os-window-class",
			"--os-window-state",
			"--color",
			"--spacing",
			"--watcher",
			"--marker",
			"--stdin-source",
			"--source-window",
			"--bias",
			"--logo",
			"--remote-control-password",
		]),
	};
	const WEZTERM: Options = {
		letters: "",
		long: new Set([
			"--cwd",
			"--class",
			"--workspace",
			"--position",
			"--domain",
			"--domain-name",
			"--pane-id",
			"--window-id",
			"--config-file",
			"--config",
		]),
	};
	const FOOT: Options = { letters: "coftTawWDpd" };
	// kitty, or its remote control's launch, past its own options.
	const kitty = (args: string[]): Runs | undefined => {
		if (args[0] === "@") {
			const launch = args.indexOf("launch");
			return launch < 0
				? undefined
				: argvFrom(args.slice(optionsEnd(args, LAUNCH, launch + 1)));
		}
		return argvFrom(args.slice(optionsEnd(args, KITTY)));
	};
	// What follows `-e` or `--`, as most terminals take it.
	const after = (args: string[], flags: string[]): Runs | undefined => {
		const flag = args.findIndex((word) => flags.includes(word));
		return flag < 0 ? undefined : argvFrom(args.slice(flag + 1));
	};
	return [
		["kitty", kitty],
		["kitten", kitty],
		[
			"wezterm",
			(args) => {
				const verb = args.findIndex(
					(word) => word === "start" || word === "spawn",
				);
				return verb < 0
					? undefined
					: argvFrom(args.slice(optionsEnd(args, WEZTERM, verb + 1)));
			},
		],
		["ghostty", (args) => after(args, ["-e"])],
		["alacritty", (args) => after(args, ["-e", "--command"])],
		["xterm", (args) => after(args, ["-e"])],
		["konsole", (args) => after(args, ["-e"])],
		["gnome-terminal", (args) => after(args, ["--"])],
		["foot", (args) => argvFrom(args.slice(optionsEnd(args, FOOT)))],
		["zellij", (args) => after(args, ["--"])],
		[
			"niri",
			(args) => {
				const sh = args.indexOf("spawn-sh");
				if (sh >= 0) {
					const line = args.slice(sh + 1).filter((word) => word !== "--");
					return line.length === 0 ? undefined : { line: line.join(" ") };
				}
				return after(args, ["--"]);
			},
		],
		[
			"open",
			(args) => {
				const passed = args.indexOf("--args");
				return passed < 0
					? undefined
					: after(args.slice(passed + 1), ["-e", "--"]);
			},
		],
	];
}

/** The words a runner runs, or nothing when there are none. */
function argvFrom(argv: string[]): Runs | undefined {
	return argv.length === 0 ? undefined : { argv };
}

/** What a command runs read each of `readings`' ways, those that run something. */
function eitherOf(readings: (Runs | undefined)[]): Runs | undefined {
	const found = readings.filter((ran) => ran !== undefined);
	return found.length < 2 ? found[0] : { either: found };
}
