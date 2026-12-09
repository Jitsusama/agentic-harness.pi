/**
 * A session's reads of one kind, counted: a second look within ten
 * minutes starts a watch, and no more units are watched at once than
 * the kind is given.
 */
import { describe, expect, it } from "vitest";
import {
	APART_MS,
	countUnitRead,
	newReadWatching,
	type ReadWatching,
	rearmWords,
	WATCHES_MOST,
	WITHIN_MS,
} from "../../../lib/mesh/read-watching.ts";
import type { Word, WordEnd } from "../../../lib/mesh/unit-word.ts";
import { standInClock } from "../../support/sense-stand-ins.ts";

/** Reads counted over a clock, each watch a stand-in that never tells. */
function counting(state: ReadWatching = newReadWatching()) {
	const clock = standInClock();
	const begun: string[] = [];
	const rearmed: string[] = [];
	const ends = new Map<string, (why: WordEnd) => void>();
	const deps = {
		watcher: () => undefined,
		jobs: () => undefined,
		now: clock.now,
		later: clock.later,
		wait: () => Promise.resolve(),
	};
	const watch =
		(unit: string) =>
		(ended: (why: WordEnd) => void): Word => {
			begun.push(unit);
			ends.set(unit, ended);
			return {
				unit,
				promised: Promise.resolve(true),
				note: () => `watched: ${unit}`,
				ended: () => false,
				heard: () => true,
				carry: { what: () => undefined, handed: () => {} },
				rearm: () => {
					rearmed.push(unit);
				},
			};
		};
	/** One look at `unit`, twenty seconds after the last. */
	const look = (unit: string) => {
		clock.advance(APART_MS);
		return countUnitRead(state, unit, deps, watch(unit));
	};
	return { state, clock, begun, rearmed, ends, look };
}

describe("a session's reads of one unit", () => {
	it("watches at the second look within ten minutes, saying the watch's note", async () => {
		const stage = counting();

		expect(await stage.look("a")).toBeUndefined();
		expect(await stage.look("a")).toBe("watched: a");
		expect(await stage.look("a")).toBe("watched: a");

		expect(stage.begun).toEqual(["a"]);
	});

	it("takes looks more than ten minutes apart as no wait", async () => {
		const stage = counting();
		await stage.look("a");
		stage.clock.advance(WITHIN_MS);

		expect(await stage.look("a")).toBeUndefined();
		expect(stage.begun).toEqual([]);
	});

	it("starts no watch again for one stopped on purpose", async () => {
		const stage = counting();
		await stage.look("a");
		await stage.look("a");

		stage.ends.get("a")?.("stopped");
		await stage.look("a");
		await stage.look("a");

		expect(stage.begun).toEqual(["a"]);
	});

	it("has a new load's watcher take each standing watch up", async () => {
		const stage = counting();
		await stage.look("a");
		await stage.look("a");
		await stage.look("b");

		rearmWords(stage.state, () => undefined);

		expect(stage.rearmed).toEqual(["a"]);
	});
});

describe("how many units of a kind are watched at once", () => {
	/** Look twice at each of `count` units; which were watched. */
	async function watchedOf(stage: ReturnType<typeof counting>, count: number) {
		for (let at = 0; at < count; at += 1) {
			await stage.look(`u${at}`);
			await stage.look(`u${at}`);
		}
		return stage.begun;
	}

	it("is six where the kind says no other", async () => {
		const watched = await watchedOf(counting(), WATCHES_MOST + 2);

		expect(WATCHES_MOST).toBe(6);
		expect(watched).toHaveLength(6);
	});

	it("is the count the kind was given", async () => {
		const watched = await watchedOf(counting(newReadWatching(4)), 6);

		expect(watched).toEqual(["u0", "u1", "u2", "u3"]);
	});

	it("has room again once a watch is over", async () => {
		const stage = counting(newReadWatching(1));
		await watchedOf(stage, 2);

		stage.ends.get("u0")?.("told");
		await stage.look("u1");

		expect(stage.begun).toEqual(["u0", "u1"]);
	});
});
