/**
 * A runner the sprout tests answer through, shared by both sprout test
 * files: a sprout in general and one asked from a worker's session.
 */

import type { Ran, RunProgram } from "../../../../lib/mesh/sprout.ts";

/** What a runner was asked to run. */
export interface Asked {
	readonly program: string;
	readonly args: readonly string[];
	readonly cwd: string;
	readonly timeoutMs: number;
}

/** A runner that answers `ran` and keeps what it was asked. */
export function answering(ran: Ran): { run: RunProgram; asked: Asked[] } {
	const asked: Asked[] = [];
	return {
		asked,
		run: async (program, args, options) => {
			asked.push({
				program,
				args,
				cwd: options.cwd,
				timeoutMs: options.timeoutMs,
			});
			return ran;
		},
	};
}

/** A runner that answers each of `rans` in turn and keeps what it was asked. */
export function inTurn(rans: readonly Ran[]): {
	run: RunProgram;
	asked: Asked[];
} {
	const asked: Asked[] = [];
	return {
		asked,
		run: async (program, args, options) => {
			asked.push({
				program,
				args,
				cwd: options.cwd,
				timeoutMs: options.timeoutMs,
			});
			return rans[asked.length - 1] ?? { code: 1, stdout: "", stderr: "" };
		},
	};
}

/** What a session at its own node is answered: where the cell started. */
export const STARTED = JSON.stringify({
	Ok: {
		Started: {
			machine: "skiff",
			held: "01JHELD",
			folder: "/home/joel/src/core.nix",
			attach: ["mycelium", "attach", "01JHELD"],
		},
	},
});
