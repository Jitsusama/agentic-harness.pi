/**
 * pi-carry takes: one line saying what this pi-carry's arrival takes
 * on the machine it is run on, which whoever lays a pi-carry on a room
 * writes into the room's declaration, so a machine a session would
 * leave is told before the session ends there.
 */

import { afterEach, describe, expect, it } from "vitest";
import { takesSaid } from "../../lib/internal/carry/arrival-takes.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import { linesOf, machineIn, piCarrySaid } from "./support/carry-machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("pi-carry takes", () => {
	it("prints one line a leaving side reads, and nothing else, and ends well", async () => {
		const one = machineIn(made, "room", folder(made, "cache"));

		const said = await piCarrySaid(one.env, "takes");

		expect(said.code).toBe(0);
		expect(said.stderr).toBe("");
		// The script reads the disk this test runs on, so it says of it
		// what the library says here, on one line.
		expect(said.stdout).toBe(`${takesSaid()}\n`);
	});

	it.each([
		["a quest", ["QEST-20260101-ABCDEF"]],
		["a machine", ["--to", "elsewhere-machine"]],
		["a session", ["--session", "01a19111-pi-takes"]],
		["a reason", ["--why", "it was asked"]],
	])("is asked wrongly with %s, saying how to ask", async (_what, words) => {
		const one = machineIn(made, "wrong", folder(made, "cache"));

		const said = await piCarrySaid(one.env, "takes", ...words);

		expect(said.code).toBe(64);
		expect(linesOf(said.stdout)).toEqual([
			{
				kind: "failed",
				why: "Say it alone: pi-carry takes.",
			},
		]);
	});
});
