/**
 * A session's second look at a change within ten minutes starts a
 * watch for word of it, and each read is told so once word is promised.
 */
import { describe, expect, it } from "vitest";
import {
	countRead,
	takeUpRead,
} from "../../../extensions/change-read-interceptor/watching.ts";
import { WORD_WORK } from "../../../extensions/change-read-interceptor/word.ts";
import {
	APART_MS,
	newReadWatching,
	PROMISE_WAIT_MS,
	QUIET_MS,
	rearmWords,
	WATCHES_MOST,
	WITHIN_MS,
} from "../../../lib/mesh/read-watching.ts";
import { SETTLE_MS } from "../../../lib/mesh/unit-word.ts";
import {
	standInClock,
	standInJobs,
	standInWatcher,
} from "../../support/sense-stand-ins.ts";
import { moves, passes, READ, UNIT } from "./stand-ins.ts";

const OTHER = { unit: "changes/delta/shop/world/13", label: "shop/world#13" };
const THIRD = { unit: "changes/delta/shop/world/14", label: "shop/world#14" };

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
		/** Read a change as a look of its own, twenty seconds after the last. */
		read: (read = READ) => {
			clock.advance(APART_MS);
			return countRead(state, read, deps);
		},
		/** Read a change again in the same breath. */
		glance: (read = READ) => countRead(state, read, deps),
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

/** Read `read` twice, the node telling of it with its checks running. */
async function watched(stage: ReturnType<typeof session>, read = READ) {
	await stage.read(read);
	const second = stage.read(read);
	moves(latest(stage), { checks: "pending" });
	return second;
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
		stage.clock.advance(WITHIN_MS - APART_MS - 1);

		const second = stage.read();
		moves(latest(stage), { checks: "pending" });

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
		stage.clock.advance(WITHIN_MS - APART_MS);

		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
	});

	// A `view` and a `checks` in one turn are one look at the change.
	it("takes reads closer than twenty seconds as one look", async () => {
		const stage = session();
		await stage.read();
		stage.clock.advance(APART_MS - 1);

		expect(await stage.glance()).toBeUndefined();
		expect(await stage.glance()).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
		stage.clock.advance(1);
		void stage.glance();

		expect(stage.senses.watches).toHaveLength(1);
	});

	it("tells each later read the same while word is promised, saying no second sense", async () => {
		const stage = session();
		await watched(stage);

		expect(await stage.glance()).toContain("(job j1)");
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
		moves(latest(stage), { checks: "pending" });

		expect(await stage.read()).toContain("(job j1)");
	});

	it("holds a read's result no longer than the node's first word of its change", async () => {
		const stage = session();
		await stage.read();

		const second = stage.read();
		await passes(latest(stage), { checks: "passing" });

		expect(await second).toBeUndefined();
		expect(stage.waits).toEqual([PROMISE_WAIT_MS]);
	});

	it("watches each change by its own reads", async () => {
		const stage = session();
		await stage.read();

		expect(await stage.read(OTHER)).toBeUndefined();
		expect(stage.senses.watches).toEqual([]);
	});

	it("counts afresh once the session was told: two more reads before it watches again", async () => {
		const stage = session();
		await watched(stage);
		moves(latest(stage), { checks: "passing" });

		expect(await stage.read()).toBeUndefined();
		expect(stage.senses.watches).toHaveLength(1);
		const fourth = stage.read();
		moves(latest(stage), { checks: "pending" });

		expect(await fourth).toContain("(job j2)");
		expect(stage.senses.watches).toHaveLength(2);
	});

	// Stopped on purpose, a watch started again at the next two reads
	// would be the nag the stop was for.
	it("never watches again a change whose watch the person or the session stopped", async () => {
		const stage = session();
		await watched(stage);

		stage.jobs.stop("agent");
		await stage.read();
		expect(await stage.read()).toBeUndefined();
		stage.clock.advance(QUIET_MS);
		await stage.read();
		await stage.read();

		expect(stage.senses.watches).toHaveLength(1);
		await stage.read(OTHER);
		void stage.read(OTHER);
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

	// One change the node never reads says nothing of the others, once
	// the node has told this session of any.
	it("leaves alone only the change nothing told of, once the node has told of another", async () => {
		const stage = session();
		await watched(stage);
		await stage.read(OTHER);
		const second = stage.read(OTHER);
		stage.clock.advance(SETTLE_MS);

		expect(await second).toBeUndefined();
		await stage.read(OTHER);
		await stage.read(OTHER);
		expect(stage.senses.watches).toHaveLength(2);
		await stage.read(THIRD);
		void stage.read(THIRD);

		expect(stage.senses.watches).toHaveLength(3);
	});

	it("leaves alone only the change nothing told of, once the node told of one whose watch is over", async () => {
		const stage = session();
		await watched(stage);
		moves(latest(stage), { checks: "passing" });
		await stage.read(OTHER);
		void stage.read(OTHER);
		latest(stage).heard.lost("the node refused the want");

		await stage.read(THIRD);
		void stage.read(THIRD);

		expect(stage.senses.watches).toHaveLength(3);
	});

	it("leaves alone only the change the watcher refused, once the node has told of another", async () => {
		const stage = session();
		await watched(stage);
		stage.senses.refuses("this cell holds its most senses");
		await stage.read(OTHER);
		await stage.read(OTHER);
		stage.senses.refuses(undefined);

		await stage.read(OTHER);
		await stage.read(THIRD);
		void stage.read(THIRD);

		expect(stage.senses.watches.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
			`${THIRD.unit} on=checks,state,queue`,
		]);
	});

	it("leaves a change that stayed at rest alone for ten minutes, and still tries others", async () => {
		const stage = session();
		await stage.read();
		const second = stage.read();
		await passes(latest(stage), { checks: "passing" });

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
			moves(latest(stage), { checks: "pending", unit: read.unit });
		}

		expect(stage.senses.watches).toHaveLength(WATCHES_MOST);
		expect(stage.jobs.started).toHaveLength(WATCHES_MOST);
	});

	it("tries again in ten minutes a watch that ended as it was asked for", async () => {
		const stage = session();
		const watches: string[] = [];
		let lowered = 0;
		const deps = {
			...stage.deps,
			watcher: () => ({
				watch: (said: string, heard: { lost: (why: string) => void }) => {
					watches.push(said);
					heard.lost("no node answers here");
					return () => {
						lowered += 1;
					};
				},
				reads: () => false,
			}),
		};
		const read = () => {
			stage.clock.advance(APART_MS);
			return countRead(stage.state, READ, deps);
		};
		await read();

		expect(await read()).toBeUndefined();
		stage.clock.advance(QUIET_MS);
		await read();
		await read();

		expect(watches).toHaveLength(2);
		expect(lowered, "senses lowered").toBe(2);
	});
});

describe("a session's watches across a reload and a move", () => {
	it("has a new load's watcher take up each watch that stands", async () => {
		const stage = session();
		await watched(stage);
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
			{ kind: WORD_WORK, unit: UNIT, startedAt: stage.clock.now() },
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
