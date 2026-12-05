/**
 * Looking for a carried session's arrival: the window that carried it
 * joins it only on the machine it went to, by the words that machine's
 * row gives, and gives up, saying why, once it waited its whole wait.
 * The clock here moves only when the look pauses, so nothing waits.
 */
import { describe, expect, it } from "vitest";
import {
	ARRIVAL_WAIT_MS,
	arrivalOf,
	sameMachine,
} from "../../../../lib/internal/carry/carried-join.ts";
import type { NodeSession } from "../../../../lib/mesh/node.ts";

const ATTACH = ["gcp-provider", "run", "kestrel", "--", "mycelium", "attach"];

/** A look whose node answers each row list in turn, the last for good. */
function looking(...answers: (readonly NodeSession[] | undefined)[]) {
	let clock = 0;
	let asked = 0;
	const said: string[] = [];
	const pauses: number[] = [];
	return {
		said,
		pauses,
		asked: () => asked,
		sessions: async () => {
			const answer = answers[Math.min(asked, answers.length - 1)];
			asked += 1;
			return answer;
		},
		say: (line: string) => said.push(line),
		now: () => clock,
		pause: async (ms: number) => {
			pauses.push(ms);
			clock += ms;
		},
	};
}

const here: NodeSession = { id: "01a1", machine: "osprey", state: "idle" };
const arrived: NodeSession = {
	id: "01a1",
	machine: "kestrel",
	state: "idle",
	attach: ATTACH,
};

describe("a carried session's arrival", () => {
	it("joins it at once by its words where it is there already", async () => {
		const look = looking([here, arrived]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(look.said, "nothing said of a wait").toEqual([]);
	});

	it("says once that it waits, then joins it once it arrives", async () => {
		const look = looking(undefined, [here], [here], [here, arrived]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(look.said).toEqual([
			"Carried to kestrel; this window joins it there once it arrives.",
		]);
		expect(look.pauses, "each wait longer than the last").toEqual([
			1000, 2000, 4000,
		]);
	});

	it("never joins a row on another machine, nor one with no words", async () => {
		const elsewhere = { ...arrived, machine: "skiff" };
		const unheld: NodeSession = {
			id: "01a1",
			machine: "kestrel",
			state: "idle",
		};
		const other = { ...arrived, id: "0b2c" };
		const look = looking([elsewhere, unheld, other]);

		const arrival = await arrivalOf(look, "01a1", "kestrel", 60_000);

		expect(arrival).toEqual({
			gaveUp:
				"It hadn't arrived on kestrel after 1 minute, so this window can't join it; `mycelium sessions` says where it is.",
		});
		expect(
			look.pauses.every((ms) => ms <= 15_000),
			"no wait past 15 s",
		).toBe(true);
	});

	it("gives up after its whole wait, and not before", async () => {
		const look = looking([here]);

		const arrival = await arrivalOf(look, "01a1", "kestrel");
		const waited = look.pauses.reduce((sum, ms) => sum + ms, 0);

		expect(arrival).toHaveProperty("gaveUp");
		expect(waited).toBeGreaterThanOrEqual(ARRIVAL_WAIT_MS);
		expect(waited - (look.pauses.at(-1) ?? 0)).toBeLessThan(ARRIVAL_WAIT_MS);
	});

	it("knows a machine by its name before the first dot, in any case", async () => {
		const look = looking([{ ...arrived, machine: "Kestrel.local" }]);

		expect(await arrivalOf(look, "01a1", "kestrel")).toEqual({
			attach: ATTACH,
		});
		expect(sameMachine("kestrel", "KESTREL"), "any case").toBe(true);
		expect(sameMachine("kestrel", "kestrel2"), "another name it begins").toBe(
			false,
		);
		expect(sameMachine("", ".local"), "no name before the dot").toBe(false);
	});
});
