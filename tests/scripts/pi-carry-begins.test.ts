/**
 * pi-carry begins: the folder a start made again begins a carried
 * session in, printed alone for a launcher's shell, and nothing where
 * a plain start reads its record or none can be told.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { sessionFolderOf } from "../../lib/internal/quest/reopening/carried.ts";
import { askBegins } from "../../lib/internal/reload/begins-asked.ts";
import { START_MISSES, startMisses } from "../../lib/internal/reload/laid.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	PI_CARRY,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY6";
const SESSION = "01a19111-pi-begins";

const made: string[] = [];
afterEach(() => removeAll(made));

/** Asks pi-carry where a start made again begins `words`. */
const begins = (env: NodeJS.ProcessEnv, ...words: string[]) =>
	piCarrySaid(env, "begins", ...words);

/**
 * A machine holding a record of the session as a carry lays one: in
 * the folder pi keeps for a tree that is there, beneath its sessions
 * folder.
 */
function arrivedOn(name: string) {
	const one = machineIn(made, name, folder(made, "cache"));
	const home = realpathSync(one.home);
	const sessions = join(home, ".pi", "agent", "sessions");
	const tree = join(home, "a-tree");
	mkdirSync(tree);
	const lay = (lies: string, file = `${SESSION}.jsonl`) => {
		mkdirSync(lies, { recursive: true });
		const record = join(lies, file);
		writeFileSync(
			record,
			`${JSON.stringify({ type: "session", id: SESSION, cwd: tree })}\n`,
		);
		return record;
	};
	const lies = sessionFolderOf(sessions, tree);
	return { ...one, sessions, tree, lies, lay, record: lay(lies) };
}

/**
 * A folder holding a program named pi-carry, as a room's PATH names
 * its own: a shell's lines that `does` gives.
 */
function programThat(does: string): string {
	const bin = folder(made, "bin");
	writeFileSync(join(bin, "pi-carry"), `#!/bin/sh\n${does}\n`);
	chmodSync(join(bin, "pi-carry"), 0o755);
	return bin;
}

/** What `asked` gives with `bin` first on this process's PATH. */
function withFirstOnPath<T>(bin: string, asked: () => T): T {
	const path = process.env.PATH;
	process.env.PATH = `${bin}:${path}`;
	try {
		return asked();
	} finally {
		process.env.PATH = path;
	}
}

describe("pi-carry begins", () => {
	it("names the folder an arrived session's start made again begins in, as where named it", {
		timeout: 60_000,
	}, async () => {
		const cache = folder(made, "cache");
		const from = await leavingWith(made, cache, QUEST, SESSION);
		const to = machineIn(made, "arriving", cache);
		const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");
		const arriving = ["--from", thisMachine(), "--session", SESSION];
		const arrived = await piCarry(to.env, "arrive", QUEST, ...arriving);
		const where = await piCarrySaid(to.env, "where", QUEST, ...arriving);

		const said = await begins(to.env, "--session", SESSION);

		expect(carried.code, "it left whole").toBe(0);
		expect(arrived.code, "it arrived whole").toBe(0);
		expect(where.stdout).not.toBe("");
		expect(said).toEqual({
			code: 0,
			stdout: `${realpathSync(where.stdout.trimEnd())}\n`,
			stderr: "",
		});
	});

	it("prints nothing, and ends well, for a session whose record a plain start reads", async () => {
		const one = machineIn(made, "plain", folder(made, "cache"));
		const sessions = join(one.home, ".pi", "agent", "sessions");
		mkdirSync(sessions, { recursive: true });
		writeFileSync(
			join(sessions, `${SESSION}.jsonl`),
			`${JSON.stringify({ type: "session", id: SESSION, cwd: one.home })}\n`,
		);

		expect(await begins(one.env, "--session", SESSION)).toEqual({
			code: 0,
			stdout: "",
			stderr: "",
		});
	});

	it("prints nothing, and ends well, on a machine that holds no record of it", async () => {
		const one = machineIn(made, "empty", folder(made, "cache"));

		expect(await begins(one.env, "--session", SESSION)).toEqual({
			code: 0,
			stdout: "",
			stderr: "",
		});
	});

	it.each([
		["no session", []],
		["a session by no name", ["--session", "../a/record.jsonl"]],
		["a quest too", [QUEST, "--session", SESSION]],
		["a machine too", ["--session", SESSION, "--from", "elsewhere-machine"]],
	])("is asked wrongly with %s, saying how to ask", async (_what, words) => {
		const one = machineIn(made, "wrong", folder(made, "cache"));

		const said = await begins(one.env, ...words);

		expect(said.code).toBe(64);
		expect(linesOf(said.stdout)).toEqual([
			{
				kind: "failed",
				why: "Say which session's start made again it is, alone: pi-carry begins --session <id>.",
			},
		]);
	});

	it("says why, and ends as with no beginning, where two records of it lie beneath", async () => {
		const one = arrivedOn("twice");
		one.lay(join(one.sessions, "--another--"));

		const said = await begins(one.env, "--session", SESSION);

		expect(said.code).toBe(65);
		expect(said.stdout.startsWith("/"), "no line a launcher takes").toBe(false);
		expect(linesOf(said.stdout)).toEqual([
			{
				kind: "failed",
				why: `No start made again is led to ${SESSION}: 2 records of it lie beneath pi's sessions folder, and a start is led to one alone.`,
			},
		]);
	});

	it("answers still where a pipe nothing writes to bears a record's name beside it", {
		timeout: 30_000,
	}, () => {
		const one = arrivedOn("piped");
		execFileSync("mkfifo", [join(one.lies, "a-pipe.jsonl")]);
		execFileSync("mkfifo", [join(one.sessions, "a-pipe.jsonl")]);

		// Stopped at twenty seconds, so one that waits on the pipe ends too.
		const said = spawnSync(
			"node",
			[
				"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
				PI_CARRY,
				"begins",
				"--session",
				SESSION,
			],
			{ env: one.env, encoding: "utf8", timeout: 20_000 },
		);

		expect({ code: said.status, stdout: said.stdout }).toEqual({
			code: 0,
			stdout: `${one.tree}\n`,
		});
	});

	describe("asked by a seat, as its room's launcher asks it", () => {
		/** The script as it stands, run for the machine `env` is. */
		const asItStands = (env: NodeJS.ProcessEnv) =>
			programThat(
				[
					`HOME='${env.HOME}'`,
					`XDG_STATE_HOME='${env.XDG_STATE_HOME}'`,
					`XDG_DATA_HOME='${env.XDG_DATA_HOME}'`,
					`XDG_CONFIG_HOME='${env.XDG_CONFIG_HOME}'`,
					`XDG_CACHE_HOME='${env.XDG_CACHE_HOME}'`,
					"export HOME XDG_STATE_HOME XDG_DATA_HOME XDG_CONFIG_HOME XDG_CACHE_HOME",
					`exec node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON '${PI_CARRY}' "$@"`,
				].join("\n"),
			);
		const seat = { session: SESSION, asks: askBegins };

		it("finds its conversation where the room's program is this one", {
			timeout: 30_000,
		}, () => {
			const one = arrivedOn("asked");
			const bin = asItStands(one.env);

			const misses = withFirstOnPath(bin, () =>
				startMisses(one.record, one.sessions, seat),
			);

			expect(misses).toBeUndefined();
		});

		it("misses it where the room's program is an older one that knows no such question", () => {
			const one = arrivedOn("older");
			const bin = programThat(
				[
					`printf '%s\\n' '{"kind":"failed","why":"Say what to carry."}'`,
					"exit 64",
				].join("\n"),
			);

			const misses = withFirstOnPath(bin, () =>
				startMisses(one.record, one.sessions, seat),
			);

			expect(misses).toBe(START_MISSES);
		});

		it("misses it where this one says why it names no folder", {
			timeout: 30_000,
		}, () => {
			const one = arrivedOn("asked-twice");
			one.lay(join(one.sessions, "--another--"));
			const bin = asItStands(one.env);

			const misses = withFirstOnPath(bin, () =>
				startMisses(one.record, one.sessions, seat),
			);

			expect(misses).toBe(START_MISSES);
		});
	});
});
