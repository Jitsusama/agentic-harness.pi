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
 * (`--option tarball-ttl 86400`), none of them the verb itself.
 */
const NIX_BUILDS =
	/^\s*(?:\S*\/)?(?:nix(?:[ \t]+-\S+(?:[ \t]+(?!build(?![\w-])|flake(?![\w-]))[^\s-]\S*){0,2})*[ \t]+(?:build|flake[ \t]+check)(?![\w-])|nix-build(?![\w.-]))/;

/** A World folder named in a build's own words, by home or by its path. */
const NAMES_WORLD = new RegExp(
	String.raw`(?:^|[\s:='"(])(?:~|\$HOME|\$\{HOME\})/${WORLD_FOLDER}(?=[/\s#'"]|$)`,
);

/** A `cd` a command makes, with the folder it names. */
const CDS = /(?:^|[\n;&|(])\s*cd\s+(\S+)/g;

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
	const inWorld = (path: string) => {
		const full = resolve(
			where.cwd ?? where.home,
			path.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/u, where.home),
		);
		return full === world || full.startsWith(`${world}/`);
	};
	const inWorldHere =
		(where.cwd !== undefined && inWorld(where.cwd)) ||
		[...command.matchAll(CDS)].some((cd) => inWorld(cd[1] ?? ""));
	for (const { step } of markedRunSteps(command)) {
		for (const program of programsRun(step)) {
			if (TEC_HEAVY.test(program)) return { run: program.trim(), by: "tec" };
			if (
				NIX_BUILDS.test(program) &&
				(inWorldHere ||
					NAMES_WORLD.test(program) ||
					program.includes(`${world}/`) ||
					program.includes(`${world}#`))
			) {
				return { run: program.trim(), by: "nix" };
			}
		}
	}
	if (depth >= MOST_SHELLS_DEEP) return undefined;
	for (const body of shellBodies(command)) {
		const within = worldBuildWithin(body, where, depth + 1);
		if (within !== undefined) return within;
	}
	return undefined;
}

/**
 * The machines that send World's builds away: the person's own, where
 * every build, test and evaluation but its integration cell's capped
 * one goes to a lent builder or a room (WCJQSG f5de2af0, e6d4cd5d).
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
