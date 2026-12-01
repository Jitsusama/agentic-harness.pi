/**
 * A start a Mac gives a roster round is claimed for that round until
 * its folder comes, so the next start counts it. These pin which starts
 * claim (those a machine's room counts, never a room's or a stopped
 * one's), that
 * giving the start back drops the claim, that the round names its claim
 * for its run once whatever its reviewers, and that a claim that can't
 * be written gives the start back rather than starting unclaimed.
 */

import { describe, expect, it } from "vitest";
import type { ClaimedStart } from "../../../../extensions/review-integration/round-running.ts";
import {
	askNamingItsStart,
	claimed,
	namesItsStart,
} from "../../../../extensions/review-integration/tools/ask-round.ts";
import type { CouncilStart } from "../../../../lib/core/review/ask/start-spacing.ts";

const MAC = { claimsStarts: true };

/** A claim that records what its round did with it. */
function recorded(): { said: string[]; claim: () => Promise<ClaimedStart> } {
	const said: string[] = [];
	return {
		said,
		claim: async () => {
			said.push("claimed");
			return {
				drop: async () => {
					said.push("dropped");
				},
				named: async (runId) => {
					said.push(`named ${runId}`);
				},
			};
		},
	};
}

/** A start that records being given back. */
function givenBack(
	said: string[],
	more: Partial<CouncilStart> = {},
): CouncilStart {
	return {
		...more,
		release: async () => {
			said.push("released");
		},
	};
}

describe("which starts are claimed for their round", () => {
	it("claims a Mac's start, which names its run and drops on release", async () => {
		const { said, claim } = recorded();

		const start = await claimed(givenBack(said), "a#1", MAC, claim);
		await start.named?.("council-1");
		await start.release?.();

		expect(said).toEqual(["claimed", "named council-1", "dropped", "released"]);
	});

	it("claims nothing where the room counts no young rounds", async () => {
		const { said, claim } = recorded();
		const start = givenBack(said);

		expect(await claimed(start, "a#1", {}, claim)).toBe(start);
		expect(said).toEqual([]);
	});

	it("claims nothing for a round whose reviewers run on a room", async () => {
		const { said, claim } = recorded();
		const start = givenBack(said);

		expect(await claimed(start, "a#1", { ...MAC, away: true }, claim)).toBe(
			start,
		);
		expect(said).toEqual([]);
	});

	it("claims nothing for a start stopped while it waited", async () => {
		const { said, claim } = recorded();
		const start = givenBack(said, { cancelled: "It was stopped." });

		expect(await claimed(start, "a#1", MAC, claim)).toBe(start);
		expect(said).toEqual([]);
	});

	it("gives the start back and says why when the claim can't be written", async () => {
		const said: string[] = [];
		const failing = async (): Promise<ClaimedStart> => {
			throw new Error("no space left on device");
		};

		await expect(claimed(givenBack(said), "a#1", MAC, failing)).rejects.toThrow(
			"The round couldn't claim its start on this machine, so it gave the start back: no space left on device",
		);
		expect(said).toEqual(["released"]);
	});
});

describe("a round naming its claim for its run", () => {
	it("names it once, however many reviewers it asks", async () => {
		const runs: string[] = [];
		const name = namesItsStart({
			named: async (runId) => {
				runs.push(runId);
			},
		});

		await name("council-1");
		await name("council-1");
		await name("council-1");

		expect(runs).toEqual(["council-1"]);
	});

	it("goes on with the round when the claim can't be named", async () => {
		const name = namesItsStart({
			named: async () => {
				throw new Error("gone");
			},
		});

		await expect(name("council-1")).resolves.toBeUndefined();
	});

	it("names it before the first reviewer is asked", async () => {
		const said: string[] = [];
		const ask = askNamingItsStart(
			async (
				participant: string,
				_prompt: string,
				context: { runId: string },
			) => {
				said.push(`asked ${participant} in ${context.runId}`);
				return participant;
			},
			{
				named: async (runId) => {
					said.push(`named ${runId}`);
				},
			},
		);

		await ask("hawk", "prompt", { runId: "council-1" });
		await ask("owl", "prompt", { runId: "council-1" });

		expect(said).toEqual([
			"named council-1",
			"asked hawk in council-1",
			"asked owl in council-1",
		]);
	});
});
