/**
 * A session's second read of a change within ten minutes starts a
 * watch for word of it, and each read is told so once word is promised.
 */
import { describe, expect, it } from "vitest";
import {
	countRead,
	newReadWatching,
	PROMISE_WAIT_MS,
	QUIET_MS,
	rearmWords,
	takeUpRead,
	WATCHES_MOST,
	WITHIN_MS,
} from "../../../extensions/change-read-interceptor/watching.ts";
import {
	SETTLE_MS,
	WORD_WORK,
} from "../../../extensions/change-read-interceptor/word.ts";
import {
	moves,
	passes,
	READ,
	standInClock,
	standInJobs,
	standInWatcher,
	UNIT,
} from "./stand-ins.ts";

const OTHER = { unit: "changes/delta/shop/world/13", label: "shop/world#13" };

/** A session's reads over stand-ins. */
function session() {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const state = newReadWatching();
	const waits: number[] = [];
	/** Ends each wait a read's result is held for, as its time passing. */
	const passed: (() => void)[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => jobs.host,
		now: clock.now,
		later: clock.later,
		wait: (ms: number) => {
			waits.push(ms);
			return new Promise<void>((pass) => {
				passed.push(pass);
			});
		},
	};
	return {
		senses,
		jobs,
		clock,
		state,
		waits,
		deps,
		read: (read = READ) => countRead(state, read, deps),
		/** Let the time a read's result is held for pass. */
		gives: () => {
			for (const pass of passed.splice(0)) pass();
		},
	};
}

/** The latest watch a session's reads asked for. */
function latest(stage: ReturnType<typeof session>) {
	const watched = stage.senses.watches.at(-1);
	if (watched === undefined) throw new Error("no sense was said");
	return watched;
}

describe("counting a session's reads of a change", () => {
	it("says nothing of one read, and starts no watch", async () => {
		const stage = session();

		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
	});

	it("watches a change read twice within ten minutes, and says so beside the second read", async () => {
		const stage = session();
		await stage.read();
		stage.clock.advance(WITHIN_MS - 1);

		const second = stage.read();
		await passes(latest(stage), { checks: "pending" });

		expect(await second).toContain(
			"This session has read the state of shop/world#12 more than once in ten minutes.",
		);
		expect(stage.senses.watches.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
		]);
		expect(stage.waits).toEqual([PROMISE_WAIT_MS]);
	});

	it("takes a second read ten minutes on as a look of its own", async () => {
		const stage = session();
		await stage.read();
		stage.clock.advance(WITHIN_MS);

		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
	});

	it("tells each later read the same while the watch stands, saying no second sense", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		await passes(latest(stage), { checks: "pending" });
		await second;

		expect(await stage.read()).toContain("(job j1)");
		expect(stage.senses.watches).toHaveLength(1);
		expect(stage.jobs.started).toHaveLength(1);
	});

	it("holds a read's result no longer than three seconds, and tells a later read once word is promised", async () => {
		const stage = session();
		await stage.read();

		const second = stage.read();
		stage.gives();
		expect(await second).toBeUndefined();
		await passes(latest(stage), { checks: "pending" });

		expect(await stage.read()).toContain("(job j1)");
	});

	it("watches each change by its own reads", async () => {
		const stage = session();
		await stage.read();

		expect(await stage.read(OTHER)).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
	});

	it("counts afresh once the session was told: two more reads before it watches again", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		await passes(latest(stage), { checks: "pending" });
		await second;
		moves(latest(stage), { checks: "passing" });

		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toHaveLength(1);
		const fourth = stage.read();
		await passes(latest(stage), { checks: "pending" });

		expect(await fourth).toContain("(job j2)");
		expect(stage.senses.watches).toHaveLength(2);
	});
});

describe("where a try finds nothing to wait for", () => {
	// A room's node keeps no tray: one try says so, and a sense said at
	// every read after would only churn the session's presence.
	it("tries no change again for ten minutes once nothing here told", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		latest(stage).heard.lost("no node answers here");

		expect(await second).toBeUndefined();
		await stage.read();
		await stage.read(OTHER);
		await stage.read(OTHER);
		expect(stage.senses.watches).toHaveLength(1);
		stage.clock.advance(QUIET_MS);
		await stage.read(OTHER);
		void stage.read(OTHER);

		expect(stage.senses.watches).toHaveLength(2);
	});

	it("tries no change again for ten minutes once the watcher refused one", async () => {
		const stage = session();
		stage.senses.refuses("this cell holds its most senses");
		await stage.read();

		expect(await stage.read()).toBeUndefined();
		stage.senses.refuses(undefined);
		await stage.read();
		expect(stage.senses.watches).toEqual([]);
		stage.clock.advance(QUIET_MS);
		await stage.read();
		void stage.read();

		expect(stage.senses.watches).toHaveLength(1);
	});

	it("leaves a change that stayed at rest alone for ten minutes, and still tries others", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		await passes(latest(stage), { checks: "passing" });
		stage.gives();

		expect(await second).toBeUndefined();
		expect(await stage.read()).toBeUndefined();
		stage.clock.advance(SETTLE_MS);
		await stage.read();
		await stage.read();
		expect(stage.senses.watches).toHaveLength(1);
		await stage.read(OTHER);
		void stage.read(OTHER);

		expect(stage.senses.watches).toHaveLength(2);
	});
});

describe("a session's watches together", () => {
	it("are six at most, leaving the cell's other senses for what the session asks", async () => {
		const stage = session();
		for (let number = 20; number < 20 + WATCHES_MOST + 1; number += 1) {
			const read = {
				unit: `changes/delta/shop/world/${number}`,
				label: `shop/world#${number}`,
			};
			await stage.read(read);
			void stage.read(read);
		}

		expect(stage.senses.watches).toHaveLength(WATCHES_MOST);
	});

	it("tries again in ten minutes a watch that ended as it was asked for", async () => {
		const stage = session();
		const watches: string[] = [];
		const deps = {
			...stage.deps,
			watcher: () => ({
				watch: (said: string, heard: { lost: (why: string) => void }) => {
					watches.push(said);
					heard.lost("no node answers here");
					return () => {};
				},
			}),
		};
		await countRead(stage.state, READ, deps);

		expect(await countRead(stage.state, READ, deps)).toBeUndefined();
		stage.clock.advance(QUIET_MS);
		await countRead(stage.state, READ, deps);
		await countRead(stage.state, READ, deps);

		expect(watches).toHaveLength(2);
	});
});

describe("a session's watches across a reload and a move", () => {
	it("has a new load's watcher take up each watch that stands", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		await passes(latest(stage), { checks: "pending" });
		await second;
		const next = standInWatcher();

		rearmWords(stage.state, () => next.watcher);

		expect(next.watches.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
		]);
		expect(stage.senses.live()).toEqual([]);
	});

	it("tells a read of a change whose watch a move carried in, and counts afresh once that ends", async () => {
		const stage = session();
		const taking = takeUpRead(
			stage.state,
			{
				kind: WORD_WORK,
				unit: UNIT,
				label: "shop/world#12",
				startedAt: stage.clock.now(),
			},
			stage.deps,
		);
		taking?.start(stage.jobs.adopt("j9"));
		await passes(latest(stage), { checks: "pending" });

		expect(await stage.read()).toContain("(job j9)");
		moves(latest(stage), { checks: "passing" });
		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toHaveLength(1);
		void stage.read();
		expect(stage.senses.watches).toHaveLength(2);
	});

	it("takes up nothing that is no watch for word", () => {
		const stage = session();

		expect(
			takeUpRead(stage.state, { kind: "review-checks" }, stage.deps),
		).toBeUndefined();
	});
});
