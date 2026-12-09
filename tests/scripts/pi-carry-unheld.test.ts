/**
 * An arrival whose tree the work tool's records couldn't be written
 * for. The tree still arrives, and a carry onward from there leaves it
 * behind: its line says so on a stream nothing reads once the hold
 * that ran the arrival ends, so the session that arrived is told too.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { sessionAddress } from "../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../lib/mesh/steer.ts";
import { STEER_INBOXES_VARIABLE } from "../../lib/mesh/worker-socket.ts";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";
import {
	leavingWith,
	linesOf,
	machineIn,
	piCarry,
	piCarrySaid,
} from "./support/carry-machines.ts";

const QUEST = "QEST-20261107-CARRY6";
const SESSION = "01a19111-pi-unheld";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("pi-carry, arriving where the work tool's records can't be written", () => {
	it("tells the session which tree a carry onward leaves behind, and still arrives whole", {
		timeout: 60_000,
	}, async () => {
		const cache = folder(made, "cache");
		const from = await leavingWith(made, cache, QUEST, SESSION);
		const to = machineIn(made, "arriving", cache);
		const inboxes = folder(made, "inboxes");
		// A file where the records' folder goes: none can be written in it.
		const work = join(
			to.home,
			".local",
			"state",
			"pi",
			"agentic-harness.pi",
			"work",
		);
		mkdirSync(work, { recursive: true });
		writeFileSync(join(work, "cut"), "");
		const carried = await piCarry(from.env, QUEST, "--to", "elsewhere-machine");

		const arrived = await piCarrySaid(
			{ ...to.env, [STEER_INBOXES_VARIABLE]: inboxes },
			"arrive",
			QUEST,
			"--from",
			thisMachine(),
			"--session",
			SESSION,
		);

		expect(carried.code, "it left whole").toBe(0);
		const tree = join(to.home, "src", "app");
		expect(linesOf(arrived.stdout)).toContainEqual(
			expect.objectContaining({
				kind: "tree",
				path: tree,
				unheld: expect.stringMatching(/^The work tool's records couldn't be/),
			}),
		);
		const steers = takeSteers(
			inboxOf(inboxes, sessionAddress(SESSION)),
			"1",
		).steers;
		expect(steers.map(({ from, by }) => ({ from, by }))).toEqual([
			{ from: "machine", by: "pi-carry" },
		]);
		expect(steers[0]?.text).toMatch(
			new RegExp(
				`^This session arrived on this machine with 1 tree the work tool's records don't name it on\\. .* "${tree}": The work tool's records couldn't be written to say this session holds it, `,
			),
		);
		expect(arrived.code, "it arrived whole").toBe(0);
	});
});
