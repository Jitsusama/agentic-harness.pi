/**
 * The machines pi-carry's tests run it on, and the script run as
 * mycelium runs it: node running it as it stands, under one machine's
 * environment. Each machine is a home of its own in a temp folder,
 * sharing one quest scratch with the others, as mycelium's share would.
 */

import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	folder,
} from "../../lib/internal/carry/support/machines.ts";
import { git } from "../../support/git-fixture.ts";

const run = promisify(execFile);

/** The script as it stands. */
export const PI_CARRY = join(
	import.meta.dirname,
	"..",
	"..",
	"..",
	"scripts",
	"pi-carry.ts",
);

/**
 * One machine: a home, its XDG folders, and the quest scratch it
 * shares; its home is added to `made`, for the test to take out.
 */
export function machineIn(made: string[], name: string, cache: string) {
	const home = folder(made, name);
	const env: NodeJS.ProcessEnv = {
		PATH: process.env.PATH,
		HOME: home,
		XDG_STATE_HOME: join(home, ".local", "state"),
		XDG_DATA_HOME: join(home, ".local", "share"),
		XDG_CONFIG_HOME: join(home, ".config"),
		XDG_CACHE_HOME: cache,
	};
	return { home, env };
}

/** What pi-carry printed, on both streams, and exited with, under `env`. */
export function piCarrySaid(env: NodeJS.ProcessEnv, ...args: string[]) {
	return run(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", PI_CARRY, ...args],
		{ env },
	).then(
		(done) => ({ code: 0, stdout: done.stdout, stderr: done.stderr }),
		(failed: { code?: number; stdout?: string; stderr?: string }) => ({
			code: failed.code ?? -1,
			stdout: failed.stdout ?? "",
			stderr: failed.stderr ?? "",
		}),
	);
}

/** What pi-carry printed and exited with, run by node under `env`. */
export async function piCarryRaw(env: NodeJS.ProcessEnv, ...args: string[]) {
	const { code, stdout } = await piCarrySaid(env, ...args);
	return { code, stdout };
}

/** The lines pi-carry printed, each read as the JSON it is. */
export function linesOf(stdout: string): unknown[] {
	return stdout
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line));
}

/** pi-carry's lines and exit code, run by node under `env`. */
export async function piCarry(env: NodeJS.ProcessEnv, ...args: string[]) {
	const finished = await piCarryRaw(env, ...args);
	return { code: finished.code, lines: linesOf(finished.stdout) };
}

/**
 * The leaving machine: the session `session` of `quest`, which nobody
 * closed and no pi runs, holding a tree with a commit no remote has and
 * a change never made.
 */
export async function leavingWith(
	made: string[],
	cache: string,
	quest: string,
	session: string,
) {
	const origin = await bareOrigin(made);
	const one = machineIn(made, "leaving", cache);
	const tree = await cloneAt(origin, join(one.home, "src", "app"));
	await git(tree, "checkout", "-q", "-b", "topic");
	const head = await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	const state = join(one.home, ".local", "state", "pi", "agentic-harness.pi");
	const registry = join(state, "quest-workflow", "sessions");
	mkdirSync(registry, { recursive: true });
	writeFileSync(
		join(registry, `${session}.json`),
		JSON.stringify({
			sessionId: session,
			instanceId: "i-1",
			cwd: tree,
			quest,
			openedAt: "2026-11-07T20:00:00.000Z",
		}),
	);
	createTreeMemory(join(state, "work", "cut")).remember({
		identity: { key: "app", shareable: false },
		path: tree,
		providerId: "git",
		sessions: [session],
	});
	const sessions = join(one.home, ".pi", "agent", "sessions", "--src-app--");
	mkdirSync(sessions, { recursive: true });
	writeFileSync(
		join(sessions, `2026-11-07T20-00-00-000Z_${session}.jsonl`),
		`${JSON.stringify({ type: "session", id: session, cwd: tree })}\n`,
	);
	return { ...one, origin, head };
}
