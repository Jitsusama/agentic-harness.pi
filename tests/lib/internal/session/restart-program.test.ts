/**
 * The program a holder starts a session again with: the pi its node
 * names by path, else plain pi, for another agent, words of its own or
 * a node that never answers.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	holderCommand,
	restartCommand,
} from "../../../../lib/internal/session/park.ts";
import {
	learnRestartProgram,
	restartProgram,
} from "../../../../lib/internal/session/restart-program.ts";

const WINDOWED =
	"/nix/store/vngi61n4q514bci7njvahzn9fbq3m7sp-pi-windowed-1.6.1/bin/pi";

/** A node naming `agent` for `machine`. */
const naming =
	(agent: string, machine = "optimus") =>
	async () =>
		new Map([[machine, agent]]);

afterEach(() => learnRestartProgram(async () => undefined, "optimus"));

describe("the program a holder starts a session again with", () => {
	it("is the pi its node names by path", async () => {
		await learnRestartProgram(naming(WINDOWED), "optimus");

		expect(restartCommand("/s/a.jsonl", ["--model", "m"])).toEqual([
			WINDOWED,
			"--session",
			"/s/a.jsonl",
			"--model",
			"m",
		]);
		expect(holderCommand("/s/a.jsonl", [], {})[0], "for a holder too").toBe(
			WINDOWED,
		);
	});

	// On 7 December a hold started the session its pi began with, days
	// after that pi had moved to another log: no command of the
	// harness's names anything but the log it is given.
	it("names the log it is given, never the session, the fork or the quest its own start named", () => {
		const started = [
			"--fork",
			"/s/before.jsonl",
			"--session-id",
			"01a2",
			"--session",
			"01a1",
			"--model",
			"m",
		];

		expect(
			holderCommand("/s/now.jsonl", started, {
				QUEST_WORKFLOW_AUTOLOAD_ID: "QEST-20261107-CARRY1",
			}),
		).toEqual([restartProgram(), "--session", "/s/now.jsonl", "--model", "m"]);
	});

	const KEPT_PI = [
		["plain pi", "pi"],
		["another agent in pi's place", "/bin/pi-claude"],
		["a command with words of its own", `${WINDOWED} --offline`],
		["a path relative to where the holder stands", "bin/pi"],
	] as const;

	it.each(KEPT_PI)("is plain pi where the node names %s", async (_, agent) => {
		await learnRestartProgram(naming(agent), "optimus");

		expect(restartProgram(), agent).toBe("pi");
	});

	it("is plain pi where the node names another machine's", async () => {
		await learnRestartProgram(naming(WINDOWED, "equilibrius"), "optimus");

		expect(restartProgram()).toBe("pi");
	});

	it("is plain pi where no node answers", async () => {
		await learnRestartProgram(naming(WINDOWED), "optimus");
		await learnRestartProgram(async () => undefined, "optimus");

		expect(restartProgram()).toBe("pi");
	});
});
