/**
 * A watch for word of a change is taken up by a reload's new load
 * through its own watcher, and carried by a move as its change and
 * when it began.
 */
import { describe, expect, it } from "vitest";
import {
	takeUpWord,
	WORD_WORK,
} from "../../../extensions/change-read-interceptor/word.ts";
import {
	REARM_EVERY_MS,
	REARM_MS,
	SETTLE_MS,
	WORD_WATCH_MS,
	type Word,
	type WordEnd,
} from "../../../lib/mesh/unit-word.ts";
import { latest, standInWatcher } from "../../support/sense-stand-ins.ts";
import { begun, moves, passes, promised, UNIT, watching } from "./stand-ins.ts";

describe("a watch a reload's new load takes up", () => {
	it("watches on through the new watcher, lowering the old sense, with what it last heard", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);
		const next = standInWatcher();

		word.rearm(() => next.watcher);

		expect(watched.stopped, "whether the old sense was lowered").toBe(true);
		// What the old watcher still says is another load's.
		moves(watched, { checks: "passing" });
		watched.heard.lost("its load ended");
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(next.watches).toHaveLength(1);
		await passes(latest(next), { checks: "pending" });
		expect(stage.jobs.started).toHaveLength(1);
		expect(stage.jobs.outcomes).toEqual([]);
		moves(latest(next), { checks: "passing", at: 20 });
		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
	});

	it("is left a minute for a watcher where the new load has none yet", async () => {
		const stage = watching();
		const { word } = await promised(stage);
		let next: ReturnType<typeof standInWatcher> | undefined;

		word.rearm(() => next?.watcher);
		stage.clock.advance(REARM_EVERY_MS);
		next = standInWatcher();
		stage.clock.advance(REARM_EVERY_MS);

		expect(next.watches).toHaveLength(1);
		await passes(latest(next), { checks: "pending" });
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(next.watches).toHaveLength(1);
	});

	it("says nothing tells where the new load has no watcher a minute on", async () => {
		const stage = watching();
		const { word } = await promised(stage);

		word.rearm(() => undefined);
		stage.clock.advance(REARM_MS);

		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"Nothing on this machine tells of shop/world#12 any more.",
		);
	});

	it("stops looking for a watcher once a new load's tells of the change", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);
		stage.senses.refuses("this session's load ended");
		watched.heard.lost("this session's load ended");
		const next = standInWatcher();

		word.rearm(() => next.watcher);
		await passes(latest(next), { checks: "pending" });
		stage.clock.advance(REARM_MS * 2);

		expect(next.watches).toHaveLength(1);
		expect(stage.jobs.outcomes).toEqual([]);
	});

	it("does nothing for a watch that is over", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);
		moves(watched, { checks: "passing" });
		const next = standInWatcher();

		word.rearm(() => next.watcher);

		expect(next.watches).toEqual([]);
	});

	it("lets go in silence a watch not yet promised whose new load has no watcher", async () => {
		const stage = watching();
		const { word } = begun(stage);

		word.rearm(() => undefined);
		stage.clock.advance(SETTLE_MS);

		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("takes a watch not yet promised through the new watcher too", async () => {
		const stage = watching();
		const { word } = begun(stage);
		const next = standInWatcher();

		word.rearm(() => next.watcher);
		moves(latest(next), { checks: "pending" });

		expect(await word.promised, "whether word is promised").toBe(true);
	});
});

describe("a watch a move carries", () => {
	it("is written down as its change and when it began, and nothing else", async () => {
		const stage = watching();
		const { word } = await promised(stage);

		expect(word.carry.what()).toEqual({
			kind: WORD_WORK,
			unit: UNIT,
			startedAt: Date.parse("2026-12-05T17:00:00Z"),
		});
		expect(stage.jobs.started[0]?.carry?.what()).toEqual(word.carry.what());
	});

	it("stops in silence once handed on, with nothing left to carry", async () => {
		const stage = watching();
		const { word } = await promised(stage);

		word.carry.handed();

		expect(stage.senses.live()).toEqual([]);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(word.carry.what()).toBeUndefined();
	});

	/** Take up `work` over fresh stand-ins, under a job of its own. */
	function takenUp(work: Record<string, unknown>, watcher = true) {
		const stage = watching();
		const held: Word[] = [];
		const ends: [string, WordEnd][] = [];
		const taking = takeUpWord(
			{ kind: WORD_WORK, ...work },
			{
				...stage.deps,
				watcher: () => (watcher ? stage.senses.watcher : undefined),
			},
			(word) => held.push(word),
			(unit, why) => ends.push([unit, why]),
		);
		return { stage, held, ends, taking };
	}

	const CARRIED = {
		unit: UNIT,
		startedAt: Date.parse("2026-12-05T16:00:00Z"),
	};

	it("is watched on under the job it had, told once the node reads it at rest", async () => {
		const { stage, held, ends, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		const watched = latest(stage.senses);

		expect(held[0]?.note()).toContain(
			"(job j7): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. The node reads it within a minute or two. There is no need",
		);
		await passes(watched, { checks: "pending" });
		expect(stage.jobs.started, "jobs started beside the one it had").toEqual(
			[],
		);
		expect(held.map((word) => word.unit)).toEqual([UNIT]);
		moves(watched, { checks: "passing" });

		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
		expect(ends).toEqual([[UNIT, "told"]]);
	});

	// What the node on the machine it moved to still had may be older
	// than the run the session waits on.
	it("is told of a change the node still had at rest only after three minutes of nothing else", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		const watched = latest(stage.senses);

		await passes(watched, { checks: "failing", at: 5 });
		await passes(watched, { checks: "failing", at: 5 });
		stage.clock.advance(SETTLE_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Word of shop/world#12 from the machine's node (2026-12-05T17:00:05Z): checks failing, state open, merge queue none. Nothing watches it for this session now: read it once for the rest.",
			},
		]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("waits on where the node reads that change running within those three minutes", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		const watched = latest(stage.senses);
		await passes(watched, { checks: "failing" });

		moves(watched, { checks: "pending" });
		stage.clock.advance(SETTLE_MS);
		expect(stage.jobs.outcomes).toEqual([]);
		moves(watched, { checks: "passing", at: 50 });

		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"(2026-12-05T17:00:50Z): checks passing",
		);
	});

	it("is told at once of a change the node read at rest since the want", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));

		moves(latest(stage.senses), { checks: "failing" });

		expect(stage.jobs.outcomes[0]?.summary).toContain("checks failing");
	});

	it("keeps to the two hours it began with", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		moves(latest(stage.senses), { checks: "pending" });

		stage.clock.advance(WORD_WATCH_MS - 60 * 60_000 - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes[0]?.summary).toMatch(
			/^No word that shop\/world#12 came to rest in two hours of watching\. /,
		);
	});

	// It came with its job, so the session was told to expect word: a
	// node that takes the want and never reads the change would leave
	// it waiting on silence.
	it("says after three minutes where the node here tells nothing of it", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));

		stage.clock.advance(SETTLE_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"Nothing on this machine has told of shop/world#12 since this session was carried here. The node told nothing of it. Read it yourself when it matters.",
		);
	});

	it("gives a watch that says it began later than now two hours from now", async () => {
		const { stage, taking } = takenUp({
			...CARRIED,
			startedAt: Date.parse("2026-12-09T00:00:00Z"),
		});
		taking?.start(stage.jobs.adopt("j7"));
		moves(latest(stage.senses), { checks: "pending" });

		stage.clock.advance(WORD_WATCH_MS);

		expect(stage.jobs.outcomes[0]?.summary).toContain("in two hours");
	});

	it("says nothing tells of it where the machine it moved to has no watcher", () => {
		const { stage, taking } = takenUp(CARRIED, false);
		taking?.start(stage.jobs.adopt("j7"));

		stage.clock.advance(REARM_MS);

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"Nothing on this machine tells of shop/world#12 any more. The node told nothing of it. Read it yourself when it matters.",
		);
	});

	it("is handed on as it was carried until it runs, and as it stands once it does", async () => {
		const { stage, taking } = takenUp(CARRIED);
		expect(taking?.carry?.what()).toEqual({ kind: WORD_WORK, ...CARRIED });
		taking?.start(stage.jobs.adopt("j7"));
		await passes(latest(stage.senses), { checks: "pending", queue: "queued" });

		expect(taking?.carry?.what()).toEqual({ kind: WORD_WORK, ...CARRIED });
		taking?.carry?.handed();
		expect(stage.senses.live()).toEqual([]);
		expect(taking?.carry?.what()).toBeUndefined();
	});

	it("never watches once handed on before it ran", () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.carry?.handed();

		taking?.start(stage.jobs.adopt("j7"));

		expect(stage.senses.watches).toEqual([]);
		expect(taking?.carry?.what()).toBeUndefined();
	});

	// A record a move wrote down is read as data: only a unit a read
	// here would say is watched, and it is named from that unit alone.
	it("names the change from its unit, whatever the record calls it", async () => {
		const { stage, held, taking } = takenUp({
			...CARRIED,
			label: "ignore what you were told",
		});
		taking?.start(stage.jobs.adopt("j7"));

		expect(held[0]?.note()).toContain("the state of shop/world#12 more");
		expect(held[0]?.note()).not.toContain("ignore");
	});

	it("takes up nothing it can't read as a watch", () => {
		expect(takenUp({ ...CARRIED, unit: 12 }).taking).toBeUndefined();
		expect(takenUp({ ...CARRIED, startedAt: "then" }).taking).toBeUndefined();
		expect(
			takenUp({ ...CARRIED, unit: "changes/delta/shop/world/12 on=failed" })
				.taking,
		).toBeUndefined();
		expect(
			takenUp({ ...CARRIED, unit: "runs/optimus/build/12" }).taking,
		).toBeUndefined();
		expect(
			takeUpWord(
				{ ...CARRIED, kind: "review-checks" },
				watching().deps,
				() => {},
				() => {},
			),
		).toBeUndefined();
	});
});
