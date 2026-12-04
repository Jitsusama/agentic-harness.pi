/**
 * Where World builds: never on the person's own machine, whose cores
 * are his programs'. A word saying so didn't hold: on 3 December three
 * World builds ran on optimus by lanes that judged them light, taking
 * the load to 38 and the CPU pressure to 58% while the Nix daemon
 * compiled Rust on 3.4 cores (K205V7, WCJQSG 833a4e81). So the shell's
 * call is refused there, naming where it goes instead.
 */

import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { NIX_FAST_BUILD, THERE_HERE } from "./needs.ts";
import { MOST_SHELLS_DEEP, programsRun, shellBodies } from "./queue.ts";
import {
	markedRunSteps,
	programPart,
	type RunStep,
	throughSubshells,
} from "./steps.ts";
import { OPENING, WORLD_FOLDER } from "./world-git-walks.ts";
import type { Where } from "./world-walk.ts";

/**
 * Tectonix's heavy verbs by program, read as the queue's TEC_BUILDS
 * reads a build: a build, an install or a test, never a query or a read.
 */
const TEC_HEAVY =
	/^\s*(?:\S*\/\.?bin\/)?tec(?=[ \t])(?![^\n|]*[ \t](?:--help|-h)(?![\w-]))(?:[ \t]+--?\w[\w-]*(?:=\S+|[ \t]+[^\s-]\S*)?)*[ \t]+(?:build|install|test)(?![\w-])/;

/**
 * A Nix build or check by program, past options of up to two words each
 * (`--option tarball-ttl 86400`), none of them the verb itself: nix's
 * own, nom's, which wraps it, and nix-build. One asking only for help
 * builds nothing.
 */
const NIX_BUILDS =
	/^\s*(?:\S*\/)?(?![^\n|]*[ \t](?:--help|-h)(?![\w-]))(?:(?:nix|nom)(?:[ \t]+-\S+(?:[ \t]+(?!build(?![\w-])|flake(?![\w-]))[^\s-]\S*){0,2})*[ \t]+(?:build|flake[ \t]+check)(?![\w-])|nix-build(?![\w.-]))/;

/**
 * Programs that run the program after them here, by name or by path,
 * with their options, assignments and durations: `/usr/bin/env --`,
 * `timeout 600`, `nice -n 5`, `jobs-broker run --`. The queue strips
 * only bare names, so these are read here too. Anything else before a
 * program (`make -C`, `ssh room`, `nix-offload there --run --`) makes
 * it another program's word, not one run here. A lone `--` is what the
 * queue leaves of `env --`.
 */
const WRAPPERS = String.raw`(?:--[ \t]+)?(?:(?:\S*\/)?(?:env|timeout|nice|nohup|ionice|stdbuf|time|command|exec|setsid|chrt|systemd-run|jobs-broker[ \t]+run)(?:[ \t]+(?:-\S+|[A-Za-z_]\w*=\S*|\d+(?:\.\d+)?[smhd]?))*[ \t]+)*`;

/**
 * A zone's `dev up`, which builds the zone's dev environment: from
 * optimus the Nix daemon sent it to a lent builder with its inputs,
 * about 580 MB over the home line for one zone on 4 December (K205V7,
 * WCJQSG 3c1bf535). It is read as the program run, past wrappers
 * ({@link WRAPPERS}) and options (`dev --verbose up`).
 */
const DEV_UP = new RegExp(
	String.raw`^\s*${WRAPPERS}(?:\S*\/)?dev(?:[ \t]+-\S+)*[ \t]+up(?![\w-])`,
);

/**
 * Nix's own ways into a dev environment, which build the same one:
 * `nix develop`, `nix print-dev-env` and `nix shell`, past wrappers and
 * options of up to two words each.
 */
const NIX_DEV_ENV = new RegExp(
	String.raw`^\s*${WRAPPERS}(?:\S*\/)?nix(?:[ \t]+-\S+(?:[ \t]+(?!develop(?![\w-])|print-dev-env(?![\w-])|shell(?![\w-]))[^\s-]\S*){0,2})*[ \t]+(?:develop|print-dev-env|shell)(?![\w-])`,
);

/** A program asking only how it is called, which builds nothing. */
const ASKS_HELP = /[ \t](?:--help|-h)(?![\w-])/;

/** Where a dev environment's own words end and what it runs begins. */
const RUNS_WITHIN = /[ \t](?:-c|--command)(?![\w-])/;

/**
 * A Nix dev environment's own words, before what it runs (`-c`), so a
 * `-h` or a World path given to the program within is not its own.
 */
function ownWords(program: string): string {
	const within = RUNS_WITHIN.exec(program);
	return within === null ? program : program.slice(0, within.index);
}

/** Whether `program` runs a zone's `dev up` here. */
function runsDevUp(program: string): boolean {
	return DEV_UP.test(program) && !ASKS_HELP.test(program);
}

/** `nix-offload there --here`, which builds on this machine after all. */
const BUILDS_HERE_AFTER_ALL = new RegExp(THERE_HERE);

/** A World folder named in a build's own words, by home or by its path. */
const NAMES_WORLD = new RegExp(
	String.raw`(?:^|[\s:='"(])(?:~|\$HOME|\$\{HOME\})/${WORLD_FOLDER}(?=[/\s#'"]|$)`,
);

/**
 * A step that is a `cd` or a `pushd`, past a subshell's or a group's
 * opening and an option, with the folder it names, if it names one. Its
 * redirects are taken away first ({@link REDIRECTS}).
 */
const CD = /^\s*(?:cd|pushd)(?:\s+-[LPe@]+)*(?:\s+(?<to>[^\s;&|)]+))?[\s)}]*$/;

/** A step's redirects, as `>/dev/null` and `2>&1`, which move nothing. */
const REDIRECTS = /\s+\d*(?:>>?|<|>&|<&)\s*(?:&?\d+|\S+)/g;

/** A word's quotes, which the shell takes away. */
const QUOTES = /^(['"])(?<within>.*)\1$/;

/** What builds World in a command, and with which tool. */
export interface WorldBuild {
	/** The program that builds, as written. */
	readonly run: string;
	readonly by: "tec" | "nix" | "dev";
}

/**
 * The build of World a command runs here, read as the queue reads
 * work: where the shell runs it, past prefixes, within `find -exec`, a
 * substitution and `bash -c`, never in quotes, a heredoc or a step
 * sent elsewhere (`nix-offload there`, `ssh`). Tectonix is World's, so
 * any build, install or test of it counts; a Nix build or check counts
 * where it runs in a World folder, by `cd` or by where the session
 * stands, or names one in its words. Nothing for anything else.
 */
export function worldBuildOf(
	command: string,
	where: Where = { home: homedir() },
): WorldBuild | undefined {
	return worldBuildWithin(command, where, 0);
}

/** {@link worldBuildOf}, read `depth` shells in. */
function worldBuildWithin(
	command: string,
	where: Where,
	depth: number,
): WorldBuild | undefined {
	const world = join(where.home, WORLD_FOLDER);
	const inWorld = (path: string) =>
		path === world || path.startsWith(`${world}/`);
	const namesWorld = (words: string) =>
		NAMES_WORLD.test(words) ||
		words.includes(`${world}/`) ||
		words.includes(`${world}#`);
	// Where each step runs, followed from step to step as each `cd`
	// moves it, so a build after a `cd` out of World is left alone and one
	// after a `cd` into it is not, wherever the session stands.
	// A subshell's cd moves only the steps within it.
	const found = throughSubshells<RunStep, string, WorldBuild | undefined>(
		markedRunSteps(command),
		where.cwd ?? where.home,
		({ step }, here) => {
			const moved = cdTo(step, here, where.home);
			if (moved !== undefined) return [undefined, moved] as const;
			const inWorldHere = inWorld(here);
			// Sent elsewhere by its words, and so never among the programs run
			// here, yet it builds here after all.
			if (
				BUILDS_HERE_AFTER_ALL.test(step) &&
				(inWorldHere || namesWorld(step))
			) {
				return [{ run: step.trim(), by: "nix" }, here] as const;
			}
			// The queue reads past a `nix develop -c`, so its own words are
			// read here first.
			for (const program of [programPart(step), ...programsRun(step)]) {
				if (TEC_HEAVY.test(program)) {
					return [{ run: program.trim(), by: "tec" }, here] as const;
				}
				if (inWorldHere && runsDevUp(program)) {
					return [{ run: program.trim(), by: "dev" }, here] as const;
				}
				const own = ownWords(program);
				if (
					NIX_DEV_ENV.test(own) &&
					!ASKS_HELP.test(own) &&
					((inWorldHere && devEnvHere(own)) || namesWorld(own))
				) {
					return [{ run: program.trim(), by: "dev" }, here] as const;
				}
				const builds = NIX_BUILDS.test(program) || NIX_FAST_BUILD.test(program);
				if (
					builds &&
					((inWorldHere && buildsHere(program)) || namesWorld(program))
				) {
					return [{ run: program.trim(), by: "nix" }, here] as const;
				}
			}
			return [undefined, here] as const;
		},
	).find((build): build is WorldBuild => build !== undefined);
	if (found !== undefined) return found;
	const here = standingAfter(command, where);
	if (depth >= MOST_SHELLS_DEEP) return undefined;
	// A step's quotes are blanked, so each shell's body is found in the
	// whole command, and run where the steps before it left the shell.
	let from = 0;
	for (const body of shellBodies(command)) {
		const at = command.indexOf(body, from);
		if (at >= 0) from = at + body.length;
		const cwd = at < 0 ? here : standingAfter(command.slice(0, at), where);
		const within = worldBuildWithin(body, { ...where, cwd }, depth + 1);
		if (within !== undefined) return within;
	}
	return undefined;
}

/**
 * A flake named by where it is, a path or a reference such as
 * `github:o/r`, which builds the same wherever the shell stands.
 */
const NAMED_ELSEWHERE =
	/^(?:(?:github|gitlab|sourcehut|flake|https?|git\+(?:https?|ssh)|tarball\+https?|file\+https?):|[A-Za-z][\w-]*(?:#|$)|(?:path:|git\+file:(?:\/\/)?)?(?:\/|~|\$HOME\b|\$\{HOME\}))/;

/**
 * Whether a Nix build builds the flake where the shell stands: naming
 * none, or one by `.` or `#`, rather than every one by its place.
 * nix-build reads the folder's default.nix, so it always does.
 */
function buildsHere(program: string): boolean {
	const words = program.trim().split(/\s+/);
	if (/(?:^|\/)nix-build$/.test(words[0] ?? "")) return true;
	const verb = words.findIndex((word) => word === "build" || word === "check");
	const named = words
		.slice(verb + 1)
		.filter((word) => !word.startsWith("-"))
		.map((word) => word.replace(/^['"]|['"]$/g, ""));
	return (
		named.length === 0 || named.some((word) => !NAMED_ELSEWHERE.test(word))
	);
}

/**
 * Nix's options that take words of their own, by how many, so a
 * `--override-input nixpkgs github:o/r` or a `--profile /tmp/p` is not
 * read as the flake built.
 */
const OPTION_WORDS: ReadonlyMap<string, number> = new Map([
	["--override-input", 2],
	["--option", 2],
	["--arg", 2],
	["--argstr", 2],
	["--redirect", 2],
	["--set-env-var", 2],
	["-s", 2],
	["--profile", 1],
	["--include", 1],
	["-I", 1],
	["--expr", 1],
	["--file", 1],
	["-f", 1],
	["--keep", 1],
	["-k", 1],
	["--unset", 1],
	["-u", 1],
	["--phase", 1],
	["--inputs-from", 1],
	["--update-input", 1],
	["--reference-lock-file", 1],
	["--output-lock-file", 1],
	["--store", 1],
	["--eval-store", 1],
	["--log-format", 1],
]);

/**
 * Whether a Nix dev environment, given its own words ({@link ownWords}),
 * is the flake's where the shell stands: naming none, or one not named
 * by its place ({@link NAMED_ELSEWHERE}). An option's own words
 * ({@link OPTION_WORDS}) name no flake.
 */
function devEnvHere(own: string): boolean {
	const words = own.trim().split(/\s+/);
	const verb = words.findIndex((word) =>
		["develop", "print-dev-env", "shell"].includes(word),
	);
	const named: string[] = [];
	for (let at = verb + 1; at < words.length; at++) {
		const word = words[at] ?? "";
		if (word.startsWith("-")) {
			at += OPTION_WORDS.get(word) ?? 0;
		} else {
			named.push(word.replace(/^['"]|['"]$/g, ""));
		}
	}
	return (
		named.length === 0 || named.some((word) => !NAMED_ELSEWHERE.test(word))
	);
}

/** Where a shell stands once the steps of `before` have run. */
function standingAfter(before: string, where: Where): string {
	const start = where.cwd ?? where.home;
	const stands = throughSubshells(
		markedRunSteps(before),
		start,
		({ step }, here) => {
			const moved = cdTo(step, here, where.home) ?? here;
			return [moved, moved] as const;
		},
	);
	return stands.at(-1) ?? start;
}

/** Where a `cd` step leaves a shell standing at `here`, or nothing for any other step. */
function cdTo(step: string, here: string, home: string): string | undefined {
	// The step itself, or the program it runs, as `X=$(cd dir` runs a cd.
	for (const said of [step, ...programsRun(step)]) {
		const bare = said.replace(REDIRECTS, "").trim().replace(OPENING, "");
		const cd = CD.exec(bare);
		if (cd !== null) return movedTo(here, cd.groups?.to, home);
	}
	return undefined;
}

/**
 * Where a `cd` to `to` leaves a shell standing at `here`: home when it
 * names nothing, and where it was when it names a folder only the shell
 * could work out, as `cd -` and `cd "$dir"` do.
 */
function movedTo(here: string, to: string | undefined, home: string): string {
	if (to === undefined) return home;
	const word = QUOTES.exec(to)?.groups?.within ?? to;
	const expanded = word.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/u, home);
	if (expanded === "-" || expanded.includes("$")) return here;
	return resolve(here, expanded);
}

/**
 * The machines that send World's builds away: the person's own, where
 * every build and test goes to a lent builder or a room (WCJQSG
 * f5de2af0, e6d4cd5d). Nothing here is exempt: the integration cell's
 * capped evaluation is of the machine's own system, and its builds run
 * inside scripts a unit starts, which this never reads (16V6F4, 4
 * December).
 */
const BUILDS_SENT_FROM: ReadonlySet<string> = new Set(["optimus"]);

/** The longest a refused build is quoted, cut past it. */
const MOST_QUOTED = 120;

/** Where a command is read, and on which machine. */
interface MachineWhere extends Where {
	/** The machine's host name. */
	readonly machine: string;
}

/** Why each kind of World build is refused here, ending its first sentence. */
const CORES =
	"whose cores are the person's own programs': on 3 December three World builds here took the load to 38 and the CPU pressure to 58%.";
const WHY: Readonly<Record<WorldBuild["by"], string>> = {
	dev: "whose Nix daemon sends a dev environment's build to a lent builder with its inputs, over the person's home line: on 4 December one zone's dev up sent about 580 MB.",
	tec: CORES,
	nix: CORES,
};

/** Where each kind of World build goes instead, in a sentence or two. */
const GOES: Readonly<Record<WorldBuild["by"], string>> = {
	dev: "Build, test and use the zone's dev environment in a cloud room, started with mesh_sprout, naming the zone. Its source can still be read and edited here.",
	tec: "A tec build, install or test runs in a cloud room, which holds World: start the work there with mesh_sprout, naming the zone, and run it in that session.",
	nix: "A Nix build or check of a zone goes to a lent builder from its tree: `cd <tree> && nix-offload there --changed` for the checks the tree's commits touch, or `nix-offload there <drv>^*` for one derivation, evaluated first with `nix eval --raw <flake>#<attribute>.drvPath`. Or run it in a cloud room, started with mesh_sprout.",
};

/**
 * Why `command` is refused on `where.machine`, or nothing: it builds
 * World ({@link worldBuildOf}) on a machine that sends World's builds
 * away. Reads, such as `tec query`, `nix eval` and `nix path-info`,
 * and anything sent elsewhere, go ahead.
 */
export function worldBuildRefusal(
	command: string,
	where: MachineWhere,
): string | undefined {
	if (!BUILDS_SENT_FROM.has(where.machine)) return undefined;
	const build = worldBuildOf(command, where);
	if (build === undefined) return undefined;
	const quoted =
		build.run.length > MOST_QUOTED
			? `${build.run.slice(0, MOST_QUOTED - 3)}...`
			: build.run;
	return `\`${quoted}\` builds World on ${where.machine}, ${WHY[build.by]} ${GOES[build.by]} Reads still run here: tec query, nix eval, nix path-info and nix derivation show.`;
}
