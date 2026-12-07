/**
 * Running git and gh with nobody at the keyboard, in pi's exec's shape.
 *
 * Pi's exec shares pi's terminal with the child and tells it nothing, so a
 * git wanting a password or a gh wanting a login drew its prompt over pi's
 * interface and waited for keys that never reached it. Core's spawnExec
 * runs the child in a session of its own, tells git and gh not to ask,
 * and stops it with its signal or its clock; this is that, answering the
 * way pi's exec answers, so it goes wherever a host's exec did.
 *
 * Shared by the review and work integrations, which must not import each
 * other, so it lives here rather than in either.
 *
 * Its git runs outside any sandbox, so it is held to the folders whose
 * git a sandboxed command couldn't have set (`tree-git.ts`).
 *
 * Its git says its own English words whatever the person's language,
 * since what runs through it reads them: the work tool tells a refusal
 * of git's from a git that died by what it said.
 */

import type {
	ExecOptions,
	ExecResult,
	ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import {
	EXIT_ABORTED,
	EXIT_TIMED_OUT,
	type Exec,
	spawnExec,
} from "../../core/exec/index.ts";
import { gitRules } from "./sandbox.ts";
import { guardedExec } from "./tree-git.ts";

/**
 * How long one command may run when its caller names no clock.
 *
 * Ten minutes, shorter than forever: it ends a wait that will never
 * finish, it is not a budget on honest work. Honest work can take
 * longer: on 1 December a push of four commits starved of disk read for
 * over ten minutes. So the work tool's own git reads it as the longest
 * git may go reading and writing nothing (`broker.ts`).
 */
export const UNATTENDED_LIMIT_MS = 10 * 60 * 1000;

/**
 * What has git say its own words: a language it has no translation
 * for, which changes nothing else of the person's locale.
 */
const GIT_IN_ENGLISH: Readonly<Record<string, string>> = { LANGUAGE: "en" };

/**
 * The library's exec seam, run unattended: stopped by `signal` when one is
 * given, and by the unattended clock either way. With `fenced`, its git
 * holds to the fence's guard in every repository, as a fenced session's
 * does, whatever this process's own sandbox: for a process that runs git
 * in every session's repositories with no session's sandbox of its own.
 */
export function unattendedExec(
	signal?: AbortSignal,
	{ fenced = false }: { fenced?: boolean } = {},
): Exec {
	return guardedExec(
		spawnExec({
			...(signal ? { signal } : {}),
			timeoutMs: UNATTENDED_LIMIT_MS,
			env: GIT_IN_ENGLISH,
		}),
		fenced ? () => ({ ...gitRules(), fenced: true }) : gitRules,
	);
}

/** Run a command that cannot prompt, and cannot outlive its signal or clock. */
export async function execUnattended(
	command: string,
	args: string[],
	options: ExecOptions = {},
): Promise<ExecResult> {
	const exec = guardedExec(
		spawnExec({
			...(options.signal ? { signal: options.signal } : {}),
			...(options.cwd ? { cwd: options.cwd } : {}),
			timeoutMs: options.timeout ?? UNATTENDED_LIMIT_MS,
			env: GIT_IN_ENGLISH,
		}),
		gitRules,
		options.cwd,
	);
	const result = await exec(command, args);
	return {
		...result,
		killed: result.code === EXIT_ABORTED || result.code === EXIT_TIMED_OUT,
	};
}

/** A host whose exec is `execUnattended`, for what takes a host to ask. */
export const UNATTENDED_HOST: Pick<ExtensionAPI, "exec"> = {
	exec: execUnattended,
};
