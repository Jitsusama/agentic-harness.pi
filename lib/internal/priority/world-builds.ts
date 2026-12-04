/**
 * Where World builds: never on the person's own machine, whose cores
 * are his programs'. A word saying so didn't hold: on 3 December three
 * World builds ran on optimus by lanes that judged them light, taking
 * the load to 38 and the CPU pressure to 58% while the Nix daemon
 * compiled Rust on 3.4 cores (K205V7, WCJQSG 833a4e81). So the shell's
 * call is refused there, naming where it goes instead.
 */

import { type WorldBuild, worldBuildOf } from "./queue.ts";
import type { Where } from "./world-walk.ts";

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
