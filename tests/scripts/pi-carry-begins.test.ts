/**
 * pi-carry begins: the folder a start made again begins a carried
 * session in, printed alone for a launcher's shell, and nothing where
 * a plain start reads its record or none can be told.
 */

import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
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
});
