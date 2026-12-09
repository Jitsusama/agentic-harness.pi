/**
 * An arrival that came whole but couldn't tell its session who carried
 * it. By then its work is in place and home has been told it is whole,
 * so it ends as whole, saying what it couldn't write: ending as failed
 * there would have the node read a carry that arrived as one that didn't.
 * Its record says the word failed, where it would else read as given.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { STEER_INBOXES_VARIABLE } from "../../lib/mesh/worker-socket.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY5";
const SESSION = "01a19111-pi-untold";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("pi-carry, arriving whole where it can't tell the session who carried it", () => {
	it("ends as whole, saying on its error stream and in its record what it couldn't tell", {
		timeout: 60_000,
	}, async () => {
		const cache = folder(made, "cache");
		const from = await leavingWith(made, cache, QUEST, SESSION);
		const to = machineIn(made, "arriving", cache);
		// A file where the steer inboxes would go: no inbox can be made in it.
		const inboxes = join(to.home, "inboxes");
		writeFileSync(inboxes, "");
		const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");

		const arrived = await piCarrySaid(
			{ ...to.env, [STEER_INBOXES_VARIABLE]: inboxes },
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
			"--by",
			"WCJQSG",
			"--why",
			"its camera work needs the Mac",
		);

		expect(carried.code, "it left whole").toBe(0);
		expect(
			linesOf(arrived.stdout).at(-1),
			"its work is in place, its session's file placed",
		).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: join(to.home, "src", "app") }],
		});
		expect(arrived.stderr).toMatch(
			/^pi-carry: couldn't tell the session who carried it: .+\n$/,
		);
		expect(arrived.code).toBe(0);
		const record = join(
			cache,
			"pi",
			"agentic-harness.pi",
			"quest-workspace",
			QUEST,
			"arrivals",
			`${SESSION}.json`,
		);
		expect(JSON.parse(readFileSync(record, "utf8")).carried).toEqual({
			by: "WCJQSG",
			why: "its camera work needs the Mac",
			steer: "failed",
		});
	});
});
