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
import { markedRunSteps } from "./steps.ts";
import { WORLD_FOLDER } from "./world-git-walks.ts";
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

/** `nix-offload there --here`, which builds on this machine after all. */
const BUILDS_HERE_AFTER_ALL = new RegExp(THERE_HERE);

/** A World folder named in a build's own words, by home or by its path. */
const NAMES_WORLD = new RegExp(
	String.raw`(?:^|[\s:='"(])(?:~|\$HOME|\$\{HOME\})/${WORLD_FOLDER}(?=[/\s#'"]|$)`,
);

/** A step that is a `cd`, with the folder it names, if it names one. */
const CD = /^\s*cd(?:\s+(?<to>\S+))?\s*$/;

/** A word's quotes, which the shell takes away. */
const QUOTES = /^(['"])(?<within>.*)\1$/;

/** What builds World in a command, and with which tool. */
export interface WorldBuild {
	/** The program that builds, as written. */
	readonly run: string;
	readonly by: "tec" | "nix";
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
	let here = where.cwd ?? where.home;
	for (const { step } of markedRunSteps(command)) {
		const cd = CD.exec(step);
		if (cd !== null) {
			here = movedTo(here, cd.groups?.to, where.home);
			continue;
		}
		const inWorldHere = inWorld(here);
		// Sent elsewhere by its words, and so never among the programs run
		// here, yet it builds here after all.
		if (BUILDS_HERE_AFTER_ALL.test(step) && (inWorldHere || namesWorld(step))) {
			return { run: step.trim(), by: "nix" };
		}
		for (const program of programsRun(step)) {
			if (TEC_HEAVY.test(program)) return { run: program.trim(), by: "tec" };
			const builds = NIX_BUILDS.test(program) || NIX_FAST_BUILD.test(program);
			if (
				builds &&
				((inWorldHere && buildsHere(program)) || namesWorld(program))
			) {
				return { run: program.trim(), by: "nix" };
			}
		}
	}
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
const NAMED_ELSEWHERE = /^(?:[a-z][\w+-]*:|\/|~|\$HOME|\$\{HOME\})/;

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

/** Where a shell stands once the steps of `before` have run. */
function standingAfter(before: string, where: Where): string {
	let here = where.cwd ?? where.home;
	for (const { step } of markedRunSteps(before)) {
		const cd = CD.exec(step);
		if (cd !== null) here = movedTo(here, cd.groups?.to, where.home);
	}
	return here;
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

/** Where each kind of World build goes instead, in a sentence or two. */
const GOES: Readonly<Record<WorldBuild["by"], string>> = {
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
	return `\`${quoted}\` builds World on ${where.machine}, whose cores are the person's own programs': on 3 December three World builds here took the load to 38 and the CPU pressure to 58%. ${GOES[build.by]} Reads still run here: tec query, nix eval, nix path-info and nix derivation show.`;
}
