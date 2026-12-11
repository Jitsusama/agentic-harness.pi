/**
 * Where the review tools' git and gh commands run.
 *
 * Unattended, not through pi's exec: pi's child shares pi's terminal, so a
 * git wanting a password or a gh wanting a login drew its prompt over pi's
 * interface and waited for keys that never reached it.
 *
 * One seam for the whole extension, bound late so the engine and the
 * providers, built once, still run through whatever is in place when a
 * command is issued. Only a test puts anything else there.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Exec } from "../../lib/core/exec/index.ts";
import { TRUNK_FETCH_MS } from "../../lib/core/review/upstream-base.ts";
import { BRANCH_END_MS } from "../../lib/core/work/merged-ending.ts";
import { UNATTENDED_HOST } from "../../lib/internal/sandbox/unattended-exec.ts";
import { keptArgs, noteIfSlow } from "./slow-calls.ts";

type Runner = Pick<ExtensionAPI, "exec">;

let runner: Runner = UNATTENDED_HOST;

/** Run the extension's commands through `host` instead, for a test. */
export function runCommandsWith(host: Runner | undefined): void {
	runner = host ?? UNATTENDED_HOST;
}

/**
 * One command through the runner in place, written down when it runs
 * past a few seconds (`slow-calls.ts`), as every seam here is.
 */
const timedRun: Runner["exec"] = async (command, args, options) => {
	const began = Date.now();
	const out = await runner.exec(command, args, options);
	await noteIfSlow({
		at: new Date(began).toISOString(),
		what: command,
		args: keptArgs(args),
		ms: Date.now() - began,
		code: out.code,
	});
	return out;
};

/** The extension's commands, in the shape of a host's exec. */
export const REVIEW_COMMANDS: Runner = { exec: timedRun };

/** The extension's commands, in the shape of the library's exec seam. */
export const reviewExec: Exec = async (command, args) => {
	const { code, stdout, stderr } = await timedRun(command, [...args]);
	return { code, stdout, stderr };
};

/**
 * The same seam, stopping a command after the trunk's fetch bound: a
 * range's base waits on that fetch, and a remote that hangs would hold
 * the round past any use.
 */
export const trunkFetchExec: Exec = async (command, args) => {
	const { code, stdout, stderr } = await timedRun(command, [...args], {
		timeout: TRUNK_FETCH_MS,
	});
	return { code, stdout, stderr };
};

/**
 * The same seam, stopping a command after the bound an ending keeps: a
 * merged change's branch is ended after the merge, and a remote that
 * hangs would hold the merge's answer.
 */
export const branchEndExec: Exec = async (command, args) => {
	const { code, stdout, stderr } = await timedRun(command, [...args], {
		timeout: BRANCH_END_MS,
	});
	return { code, stdout, stderr };
};
