/**
 * The program a holder starts a session again with. A holder runs it in
 * its own environment, the node's, where a bare `pi` may be another
 * build than the one the session runs: on 3 December, 7 of the desktop's
 * 46 sessions had been started by holders on tec's stock pi 1.7.0, whose
 * starts rewrote the windowed pi's links. A machine whose node names pi
 * by its path (`declared.agents`) is started again by that path.
 */

import { hostname } from "node:os";
import { basename } from "node:path";

/** This process's machine's pi by path, once its node has said it. */
let declared: string | undefined;

/** The program a restart names: the node's pi by path, else `pi`. */
export function restartProgram(): string {
	return declared ?? "pi";
}

/**
 * Ask the node once what this machine starts its agent sessions with,
 * and keep it for {@link restartProgram} where it is pi by a path alone.
 * Another agent in pi's place, or a command with words of its own, takes
 * flags of its own, so a restart keeps `pi`; so does a node that doesn't
 * answer.
 */
export async function learnRestartProgram(
	ask: () => Promise<ReadonlyMap<string, string> | undefined>,
	machine: string = hostname().split(".")[0] ?? "",
): Promise<void> {
	const agent = (await ask())?.get(machine)?.trim();
	declared =
		agent?.startsWith("/") && !/\s/.test(agent) && basename(agent) === "pi"
			? agent
			: undefined;
}
