/**
 * What a roster round reads of the machine it starts on, by platform,
 * for its answer to say: a Mac's reading of its memory, Linux's of its
 * memory and CPU less what each young round's reviewers will take. No
 * start waits on either since 4 December 2026.
 */

import { describe, expect, it } from "vitest";
import type { RunningRound } from "../../../../extensions/review-integration/round-running.ts";
import {
	roundRoom,
	startedShort,
	withSaid,
} from "../../../../extensions/review-integration/tools/ask-round.ts";
import type { RoundRoom } from "../../../../lib/core/review/ask/mac-room.ts";
import type { KeptBack } from "../../../../lib/internal/machine/room.ts";

const macRoom: RoundRoom = {
	short: async () => "a Mac's own reason",
	startedUnjudged: () => "started without a verdict",
	freePercent: async () => 95,
};

/** No roster round running on this machine. */
const none = async (): Promise<readonly RunningRound[]> => [];

/** One roster round running, `minutes` in. */
function oneFor(minutes: number): () => Promise<readonly RunningRound[]> {
	return async () => [
		{ runId: "council-x", reviewersRunning: 2, runningMs: minutes * 60_000 },
	];
}

describe("what a round reads of the machine it starts on", () => {
	it("is the Mac's own reading on a Mac, named as its memory", async () => {
		const room = roundRoom("darwin", () => macRoom, none);

		expect(await room.short()).toEqual({
			said: "a Mac's own reason",
			readings: ["the Mac's memory"],
			passable: false,
		});
		expect(room.startedUnjudged()).toBe("started without a verdict");
	});

	it("is nothing on a Mac whose reading finds room", async () => {
		const room = roundRoom(
			"darwin",
			() => ({ ...macRoom, short: async () => undefined }),
			none,
		);

		expect(await room.short()).toBeUndefined();
	});

	// A Mac held a start while another round ran there, by a count and by
	// its free memory, until the waiting was ruled out.
	it("reads nothing of the rounds running on a Mac, however many or young", async () => {
		let asked = 0;
		const room = roundRoom(
			"darwin",
			() => ({ ...macRoom, short: async () => undefined }),
			async () => {
				asked += 1;
				return oneFor(1)();
			},
		);

		expect(await room.short()).toBeUndefined();
		expect(asked, "the rounds running aren't read").toBe(0);
		expect(room.claimsStarts, "so no start is claimed for them").not.toBe(true);
	});

	it("is Linux's own reading off a Mac, which claims its starts", async () => {
		const held = { said: "short", readings: ["memory"], passable: false };
		const room = roundRoom(
			"linux",
			() => macRoom,
			none,
			async () => held,
		);

		expect(await room.short()).toBe(held);
		expect(room.startedUnjudged()).toBeUndefined();
		expect(
			room.claimsStarts,
			"each start is claimed, for the next one's reading",
		).toBe(true);
	});

	it("keeps back on Linux what each young round's reviewers will take", async () => {
		const kept: (KeptBack | undefined)[] = [];
		const read = async (keeps: KeptBack | undefined) => {
			kept.push(keeps);
			return undefined;
		};

		await roundRoom("linux", () => macRoom, oneFor(1), read).short();
		await roundRoom("linux", () => macRoom, oneFor(5), read).short();

		expect(kept).toEqual([
			{ gib: 4, for: "council-x, whose reviewers may not have loaded" },
			undefined,
		]);
	});
});

describe("what a start's answer says of how it started", () => {
	it("says a machine read short, and that nothing waits on it", () => {
		expect(
			startedShort({
				said: "MemAvailable was 3.1 GiB, under 8",
				readings: ["MemAvailable"],
				passable: false,
			}),
		).toBe(
			"It started though this machine read short: MemAvailable was 3.1 GiB, under 8. No round waits on that now; one whose reviewers should run elsewhere names a room in the review config.",
		);
	});

	it("adds each thing said after what the start already said", () => {
		const start = { said: "It read its change twice." };

		expect(withSaid(start, ["One.", undefined, "Two."]).said).toBe(
			"It read its change twice. One. Two.",
		);
	});

	it("says it alone when the start said nothing", () => {
		expect(withSaid({}, [undefined, "One."]).said).toBe("One.");
	});

	it("leaves the start as it was when there is nothing to say", () => {
		const start = { release: async () => undefined };

		expect(withSaid(start, [undefined, ""])).toBe(start);
	});
});
