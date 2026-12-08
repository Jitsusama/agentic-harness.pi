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
import { ANY_BELOW, UNKNOWN_FOLDER } from "./bwrap-folder.ts";
import { devEnvOf, NAMED_ELSEWHERE } from "./dev-envs.ts";
import { NIX_FAST_BUILD, THERE_HERE } from "./needs.ts";
import { programsRun } from "./programs-run.ts";
import { MOST_SHELLS_DEEP, shellBodies } from "./shell-bodies.ts";
import {
	markedRunSteps,
	programPart,
	type RunStep,
	throughSubshells,
} from "./steps.ts";
import { OPENING, WORLD_FOLDER } from "./world-git-walks.ts";
import type { Where } from "./world-walk.ts";
import { movedFolders, wrappedPrograms } from "./wrapped-program.ts";

/** The programs that build World, read past any wrapper. */
const BUILDERS: ReadonlySet<string> = new Set([
	"nix",
	"nix-build",
	"nix-fast-build",
	"nom",
	"tec",
]);

/**
 * Tectonix's heavy verbs by program, read as the queue's TEC_BUILDS
 * reads a build: a build, an install or a test, never a query or a read.
 */
const TEC_HEAVY =
	/^\s*(?:\S*\/\.?bin\/)?tec(?=[ \t])(?![^\n|]*[ \t](?:--help|-h)(?![\w-]))(?:[ \t]+--?\w[\w-]*(?:=\S+|[ \t]+[^\s-]\S*)?)*[ \t]+(?:build|install|test)(?![\w/-])/;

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
	String.raw`(?:^|[\s:='"(<>])(?:~|\$HOME|\$\{HOME\})/${WORLD_FOLDER}(?=[/\s#'"]|$)`,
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
	// A folder anywhere below one may be in World where that one is, or
	// holds it (round 000036 on #2789, F4).
	const mayHoldWorld = (here: string, folder: string) => {
		const said = folder.slice(0, -ANY_BELOW.length);
		// One only the shell can name may hold it.
		if (/[$`]/.test(said.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/u, "")))
			return true;
		const top = movedTo(here, said, where.home);
		return inWorld(top) || world.startsWith(top === "/" ? top : `${top}/`);
	};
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
			// read here first. A dev environment is read in the step as
			// written too, wrappers the queue strips and all.
			const programs = [programPart(step), ...programsRun(step)];
			for (const program of [step, ...programs]) {
				const env = devEnvOf(program);
				if (
					env !== undefined &&
					((inWorldHere && env.here) ||
						(env.own !== undefined && namesWorld(env.own)))
				) {
					return [{ run: program.trim(), by: "dev" }, here] as const;
				}
			}
			// The queue strips only the wrappers it names bare, and may leave a
			// wrapper's option behind, so the step as written is read too, each
			// past every wrapper, by path and with options of its own. A
			// wrapper that moves the build into World, as `env -C ~/world/x` and
			// `systemd-run --working-directory=~/world/x` do, builds there
			// (round 000020 on #2764, C).
			const wrapped = [step, ...programs].flatMap((typed) => {
				const all = typed.trim().split(/\s+/);
				return wrappedPrograms(typed, BUILDERS).map((words) => {
					const before = all.slice(0, all.length - words.length);
					// The folder it is moved to, a relative one read from here, as
					// `cd` is (round 000001 on #2765, E); any other word naming World
					// moves nothing (G). One only the shell can work out moves it
					// there where it names World by home or by path (round 000015 on
					// #2768, B). A bwrap with no `--chdir` keeps where it stands. A
					// relative folder a bwrap mounts from a folder in doubt may be
					// anywhere, World too (round 000008 on #2776, C).
					const moved = movedFolders(before, here, where.home).some(
						(folder) =>
							folder === UNKNOWN_FOLDER ||
							(folder.endsWith(ANY_BELOW) && mayHoldWorld(here, folder)) ||
							inWorld(movedTo(here, folder, where.home)) ||
							namesWorld(folder),
					);
					return { words, moved };
				});
			});
			for (const { words, moved } of wrapped) {
				const program = words.join(" ");
				if (TEC_HEAVY.test(program)) {
					return [{ run: program.trim(), by: "tec" }, here] as const;
				}
				const builds = NIX_BUILDS.test(program) || NIX_FAST_BUILD.test(program);
				if (
					builds &&
					(((inWorldHere || moved) && buildsHere(program)) ||
						namesWorld(program))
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
 * December). An `elsewhere run` that would stay is refused on the same
 * machines (`elsewhere-here.ts`).
 */
export const BUILDS_SENT_FROM: ReadonlySet<string> = new Set(["optimus"]);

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
 * A call that is one plain `nix build` and nothing else: after a
 * `cd` to a folder written plainly, if any, its words free of quotes,
 * variables and patterns, and its errors joined to its output at
 * most. Anything else on the line would have to be carried round the
 * build that is sent, and is left refused.
 */
const PLAIN_NIX_BUILD =
	/^\s*(?<cd>cd[ \t]+[\w./~+@-]+[ \t]*&&[ \t]*)?nix[ \t]+build(?<words>(?:[ \t]+[\w./~+@:#=-]+)+)(?<both>[ \t]+2>&1)?\s*$/;

/** One attribute of one flake, as `nix build` is given it. */
const ONE_ATTRIBUTE = /^[\w./~+@:-]+#[\w.+-]+$/;

/**
 * The options of `nix build` a build sent away keeps, each as
 * `nix-offload there` takes it. `--no-link` is met by sending it: no
 * link is made. Any other option leaves the build refused, since what
 * it means there is not known here.
 */
const SENT_OPTIONS: ReadonlyMap<string, string | undefined> = new Map([
	["-L", "-L"],
	["--print-build-logs", "-L"],
	["--keep-going", "--keep-going"],
	["--print-out-paths", "--print-out-paths"],
	["--no-link", undefined],
]);

/**
 * `command` as it is sent to a lent builder in its place, or nothing
 * where it can't be sent for the session: it is no Nix build of World
 * on a machine that sends them away, or more than one plain
 * `nix build` of one attribute ({@link PLAIN_NIX_BUILD}).
 *
 * It goes by the form the refusal has named since it was written: the
 * attribute's derivation is evaluated here, which is a read, and the
 * derivation is handed to `nix-offload there` with every output asked
 * for. No lent builder can fetch World, so the flake itself is never
 * handed over. Where the evaluation fails nothing is sent.
 */
export function lentBuilderCall(
	command: string,
	where: MachineWhere,
): string | undefined {
	if (!BUILDS_SENT_FROM.has(where.machine)) return undefined;
	if (worldBuildOf(command, where)?.by !== "nix") return undefined;
	const plain = PLAIN_NIX_BUILD.exec(command)?.groups;
	if (plain === undefined) return undefined;
	const options = new Set<string>();
	const named: string[] = [];
	for (const word of (plain.words ?? "").trim().split(/[ \t]+/)) {
		if (!word.startsWith("-")) {
			named.push(word);
			continue;
		}
		if (!SENT_OPTIONS.has(word)) return undefined;
		const kept = SENT_OPTIONS.get(word);
		if (kept !== undefined) options.add(kept);
	}
	const [attribute] = named;
	if (named.length !== 1 || attribute === undefined) return undefined;
	if (!ONE_ATTRIBUTE.test(attribute)) return undefined;
	const sent = ["nix-offload there", ...options, '"$drv^*"'].join(" ");
	return `${plain.cd ?? ""}drv=$(nix eval --raw ${attribute}.drvPath) && ${sent}${plain.both === undefined ? "" : " 2>&1"}`;
}

/**
 * What a build sent to a lent builder says on its result, whether or
 * not it ended well: what was run in its place, and what that leaves
 * undone that the build as written would have done.
 */
export function sentToLentBuilder(command: string, machine: string): string {
	return `Run as a build on a lent builder, in place of \`${command.trim()}\`, which would have built World on ${machine}, the person's own machine: the attribute's derivation is evaluated here and handed to \`nix-offload there\`. Nothing is built here and no ./result link is made; \`--print-out-paths\` brings what was built into this machine's store and prints where.`;
}

/** How the refusal of a World build ends where a plain Nix build is sent away. */
export const WORLD_BUILD_GIVES =
	"What this gives: the person's own machine keeps its cores and its home line for their programs. A plain `nix build FLAKE#ATTRIBUTE` of one attribute is sent to a lent builder for you.";

/** How it ends where the guard is set to refuse every one. */
export const WORLD_BUILD_BLOCKED =
	"The guard is set to block, so nothing is sent for you. The person can set it with `/guards world-build-here redirect`, or turn it off.";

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
