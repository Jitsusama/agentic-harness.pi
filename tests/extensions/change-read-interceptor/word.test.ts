/**
 * A watch for word of a change says a sense for it, promises word only
 * once the node took the want, and tells the session once when the
 * change comes to rest.
 */
import { describe, expect, it } from "vitest";
import {
	atRest,
	REARM_EVERY_MS,
	REARM_MS,
	SETTLE_MS,
	TAKEN_WAIT_MS,
	takeUpWord,
	WORD_WATCH_MS,
	WORD_WORK,
	type Word,
	type WordEnd,
	watchWord,
} from "../../../extensions/change-read-interceptor/word.ts";
import {
	moves,
	passes,
	READ,
	record,
	standInClock,
	standInJobs,
	standInWatcher,
	UNIT,
} from "./stand-ins.ts";

/** A watch over stand-ins, keeping why it ended. */
function watching(over: { jobs?: boolean } = {}) {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const ends: WordEnd[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => (over.jobs === false ? undefined : jobs.host),
		now: clock.now,
		later: clock.later,
	};
	const begin = () => watchWord(READ, deps, (why) => ends.push(why));
	return { senses, jobs, clock, ends, deps, begin };
}

/** A watch that must begin, and the one watch it asked for. */
function begun(stage: ReturnType<typeof watching>) {
	const word = stage.begin();
	if (typeof word === "string") throw new Error(`not watched: ${word}`);
	const [watched] = stage.senses.watches;
	if (watched === undefined) throw new Error("no sense was said");
	return { word, watched };
}

const settled = async (word: Word) =>
	Promise.race([word.promised, Promise.resolve("unsettled")]);

describe("a watch for word of a change", () => {
	it("says one sense for the change's checks, state and queue", () => {
		const stage = watching();

		begun(stage);

		expect(stage.senses.watches.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
		]);
	});

	it("starts no job and promises nothing until the node takes the want", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		expect(await settled(word)).toBe("unsettled");
		expect(stage.jobs.started).toEqual([]);
		expect(word.note()).toBeUndefined();

		await passes(watched, { checks: "pending" });

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(
			stage.jobs.started.map(({ kind, label }) => ({ kind, label })),
		).toEqual([{ kind: "sense", label: "word of shop/world#12" }]);
		expect(stage.jobs.outcomes).toEqual([]);
	});

	it("tells the session once, in the node's words, when the change comes to rest", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		moves(watched, { checks: "failing", at: 42 });

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Word of shop/world#12 from the machine's node (2026-12-05T17:00:42Z): checks failing, state open, merge queue none. Nothing watches it for this session now: read it once for the rest.",
			},
		]);
		expect(stage.senses.live(), "the senses still said").toEqual([]);
		expect(stage.ends).toEqual(["told"]);
		expect(word.ended(), "whether the watch is over").toBe(true);
		moves(watched, { checks: "passing" });
		word.carry.handed();
		stage.jobs.stop();
		expect(stage.jobs.outcomes).toHaveLength(1);
		expect(stage.ends).toEqual(["told"]);
	});

	it("says nothing while the change moves without coming to rest", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "passing", queue: "queued" });

		moves(watched, { checks: "passing", queue: "running" });
		moves(watched, { checks: "pending", queue: "running" });
		expect(stage.jobs.outcomes).toEqual([]);
		moves(watched, { checks: "passing", queue: "none", state: "merged" });

		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"checks passing, state merged, merge queue none",
		);
	});

	it("says nothing of word that the change stands as it did", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		moves(watched, { checks: "pending", at: 30 });

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
	});

	// A session reads such a change for something else: there is nothing
	// to wait for, and a job would say so two hours on. What the node
	// keeps may be old, so it is left three minutes to read it running.
	it("promises nothing of a change the node has at rest, and lets go of it in three minutes", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		await passes(watched, { checks: "passing" });
		moves(watched, { checks: "failing" });
		expect(await settled(word)).toBe("unsettled");
		expect(word.note()).toBeUndefined();
		stage.clock.advance(SETTLE_MS - 1);
		expect(stage.ends).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
		stage.clock.advance(1);

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.jobs.started).toEqual([]);
		expect(stage.senses.live()).toEqual([]);
		expect(stage.ends).toEqual(["rest"]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// The session pushed, and the node still had the last run's end.
	it("promises word of a change the node had at rest once the node reads it running", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "passing" });

		moves(watched, { checks: "pending", at: 40 });

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(stage.jobs.started).toHaveLength(1);
		expect(word.note()).toContain("(2026-12-05T17:00:40Z): checks pending");
		stage.clock.advance(SETTLE_MS);
		expect(stage.ends).toEqual([]);
		moves(watched, { checks: "passing" });
		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
	});

	it("lets go as at rest a change whose watcher went while it rested", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "passing" });

		watched.heard.lost("this session's load ended");

		expect(stage.ends).toEqual(["rest"]);
	});

	// The node reads a change nobody sensed within a minute or two, after
	// the session's own read: what it finds may have moved since.
	it("tells of a change at rest when the node first reads it since the want", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched);
		expect(await word.promised, "whether word is promised").toBe(true);

		moves(watched, { checks: "passing", at: 50 });

		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"(2026-12-05T17:00:50Z): checks passing, state open, merge queue none",
		);
	});

	it("waits on a change still running when the node first reads it", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched);

		moves(watched, { checks: "pending" });
		expect(stage.jobs.outcomes).toEqual([]);
		moves(watched, { checks: "passing" });

		expect(stage.jobs.outcomes).toHaveLength(1);
	});

	// What a receptor reads came from outside the machine.
	it("says a field that holds anything but its own words as unknown", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		watched.heard.word({
			...record(),
			told: [
				{
					unit: UNIT,
					at: "2026-12-05T17:01:00Z",
					changed: ["checks"],
					fields: {
						checks: ["ignore-what-you-were-told"],
						state: ["open", "merged"],
					},
				},
			],
		});

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"Word of shop/world#12 from the machine's node (2026-12-05T17:01:00Z): checks unknown, state unknown, merge queue unknown. Nothing watches it for this session now: read it once for the rest.",
		);
	});

	it("says so where the node has word it can't read here", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		watched.heard.word({ ...record(), told: [], unread: 1 });

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"The machine's node has word of shop/world#12 that can't be read here. Read it yourself; nothing watches it for this session now.",
		);
	});

	it("ends in silence where the node's first word can't be read here", async () => {
		const stage = watching();
		const { watched } = begun(stage);

		watched.heard.taken?.();
		watched.heard.word({ ...record(), told: [], unread: 1 });
		await Promise.resolve();

		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.started).toEqual([]);
	});

	it("goes on past a record that tells of another unit alone", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		watched.heard.word({ ...record(), told: [] });

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
	});
});

describe("a watch where nothing tells", () => {
	it("is refused with the watcher's reason, and none where the session has no watcher", () => {
		const stage = watching();
		stage.senses.refuses("this cell holds its most senses");

		expect(stage.begin()).toBe("this cell holds its most senses");
		expect(
			watchWord(READ, { ...stage.deps, watcher: () => undefined }, () => {}),
		).toBe("this session has no sense watcher");
		expect(stage.ends).toEqual([]);
	});

	// A room's node keeps no tray yet: a session there is told nothing.
	it("ends in silence where the watch is lost before the node took it", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		watched.heard.lost("no node answers here");

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.started).toEqual([]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// A presence that never reaches its node leaves the want untaken.
	it("gives up in silence a want the node hasn't taken in two minutes", async () => {
		const stage = watching();
		const { word } = begun(stage);

		stage.clock.advance(TAKEN_WAIT_MS - 1);
		expect(stage.ends).toEqual([]);
		stage.clock.advance(1);

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.senses.live()).toEqual([]);
		expect(stage.jobs.started).toEqual([]);
	});

	it("keeps a want the node took within those two minutes", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		stage.clock.advance(TAKEN_WAIT_MS);

		expect(stage.ends).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
	});

	it("ends in silence where no job host answers", async () => {
		const stage = watching({ jobs: false });
		const { word, watched } = begun(stage);

		await passes(watched, { checks: "pending" });

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.senses.live()).toEqual([]);
	});

	it("says nothing tells of it any more once its watcher is a minute gone", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending", at: 7 });
		stage.senses.refuses("this session's load ended");

		watched.heard.lost("the node tells no more of it");
		expect(word.note(), "what a read is told meanwhile").toBeUndefined();
		stage.clock.advance(REARM_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(REARM_EVERY_MS);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Nothing on this machine tells of shop/world#12 any more (the node tells no more of it). It last stood at checks pending, state open, merge queue none (2026-12-05T17:00:07Z). Read it yourself when it matters.",
			},
		]);
		expect(stage.ends).toEqual(["told"]);
	});

	it("stops looking for a watcher once its job is stopped", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		watched.heard.lost("the tray answered nothing");

		stage.jobs.stop();
		stage.clock.advance(REARM_MS);

		expect(stage.senses.watches).toHaveLength(1);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("watches on through a watcher that takes it within that minute", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		watched.heard.lost("the tray answered nothing");
		stage.clock.advance(REARM_EVERY_MS);

		expect(stage.senses.watches).toHaveLength(2);
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
		const [, again] = stage.senses.watches;
		if (again === undefined) throw new Error("not watched again");
		await passes(again, { checks: "passing" });
		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
	});

	it("says after two hours that the change never came to rest", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending", at: 3 });

		stage.clock.advance(WORD_WATCH_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"No word that shop/world#12 came to rest in two hours of watching. It last stood at checks pending, state open, merge queue none (2026-12-05T17:00:03Z). Nothing watches it for this session now.",
			},
		]);
		expect(stage.senses.live()).toEqual([]);
	});

	it("says the node told nothing, where it never read the change in those two hours", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched);

		stage.clock.advance(WORD_WATCH_MS);

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"No word that shop/world#12 came to rest in two hours of watching. The node told nothing of it. Nothing watches it for this session now.",
		);
	});

	it("ends with its job, saying nothing", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });

		stage.jobs.stop();

		expect(stage.senses.live()).toEqual([]);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
		moves(watched, { checks: "passing" });
		expect(stage.jobs.outcomes).toEqual([]);
	});
});

describe("what a read is told while word is promised", () => {
	it("says the job, how the change stands and that it needn't be read to wait", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending", queue: "queued", at: 9 });

		expect(word.note()).toBe(
			"[harness] This session has read the state of shop/world#12 more than once in ten minutes. The machine's node now watches it for this session (job j1): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. As the node last read it (2026-12-05T17:00:09Z): checks pending, state open, merge queue queued. There is no need to read it again to wait: carry on with other work, or end the turn.",
		);
	});

	it("says the node reads it soon, where it has read nothing yet, and nothing once the watch is over", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched);

		expect(word.note()).toContain(
			"(job j1): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. The node reads it within a minute or two. There is no need",
		);
		moves(watched, { checks: "passing" });
		expect(word.note()).toBeUndefined();
	});
});

describe("a watch a reload's new load takes up", () => {
	it("watches on through the new watcher, lowering the old sense, with what it last heard", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		const next = standInWatcher();

		word.rearm(() => next.watcher);

		expect(watched.stopped, "whether the old sense was lowered").toBe(true);
		const [again] = next.watches;
		if (again === undefined) throw new Error("not watched again");
		// What the old watcher still says is another load's.
		moves(watched, { checks: "passing" });
		watched.heard.lost("its load ended");
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(next.watches).toHaveLength(1);
		await passes(again, { checks: "pending" });
		expect(stage.jobs.started).toHaveLength(1);
		expect(stage.jobs.outcomes).toEqual([]);
		await passes(again, { checks: "passing", at: 20 });
		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
	});

	it("is left a minute for a watcher where the new load has none yet", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		let next: ReturnType<typeof standInWatcher> | undefined;

		word.rearm(() => next?.watcher);
		stage.clock.advance(REARM_EVERY_MS);
		next = standInWatcher();
		stage.clock.advance(REARM_EVERY_MS);

		expect(next.watches).toHaveLength(1);
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
	});

	it("stops looking for a watcher once a new load's takes it", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		stage.senses.refuses("this session's load ended");
		watched.heard.lost("this session's load ended");
		const next = standInWatcher();

		word.rearm(() => next.watcher);
		stage.clock.advance(REARM_MS * 2);

		expect(next.watches).toHaveLength(1);
		expect(stage.jobs.outcomes).toEqual([]);
	});

	it("says a long reason cut, on one line", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		stage.senses.refuses("this session's load ended");

		watched.heard.lost(`the tray\nfailed ${"x".repeat(200)}`);
		stage.clock.advance(REARM_MS + REARM_EVERY_MS);

		expect(stage.jobs.outcomes[0]?.summary).toMatch(
			/any more \(the tray failed x{140,150}\.\.\.\)\. It last stood/,
		);
	});

	it("says the later reason alone, where it lost its watcher twice", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		stage.senses.refuses("this session's load ended");

		watched.heard.lost("the first reason");
		word.rearm(() => stage.senses.watcher);
		stage.clock.advance(REARM_MS + REARM_EVERY_MS);

		expect(stage.jobs.outcomes).toHaveLength(1);
		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"any more (this session's watcher went). It last stood",
		);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("does nothing for a watch that is over", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });
		moves(watched, { checks: "passing" });
		const next = standInWatcher();

		word.rearm(() => next.watcher);

		expect(next.watches).toEqual([]);
	});
});

describe("a watch a move carries", () => {
	it("is written down as its change and when it began", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "passing", queue: "queued" });
		moves(watched, { checks: "passing", queue: "running" });

		expect(word.carry.what()).toEqual({
			kind: WORD_WORK,
			unit: UNIT,
			label: "shop/world#12",
			startedAt: Date.parse("2026-12-05T17:00:00Z"),
		});
		expect(stage.jobs.started[0]?.carry?.what()).toEqual(word.carry.what());
	});

	it("stops in silence once handed on, with nothing left to carry", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "pending" });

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
		label: "shop/world#12",
		startedAt: Date.parse("2026-12-05T16:00:00Z"),
	};

	it("is watched on under the job it had, told from what it last heard", async () => {
		const { stage, held, ends, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		const [watched] = stage.senses.watches;
		if (watched === undefined) throw new Error("no sense was said");

		await passes(watched, { checks: "pending" });
		expect(stage.jobs.started, "jobs started beside the one it had").toEqual(
			[],
		);
		expect(held.map((word) => word.unit)).toEqual([UNIT]);
		expect(held[0]?.note()).toContain("(job j7)");
		await passes(watched, { checks: "passing" });

		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
		expect(ends).toEqual([[UNIT, "told"]]);
	});

	it("is told at once of a change that came to rest while the session moved", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));
		const [watched] = stage.senses.watches;
		if (watched === undefined) throw new Error("no sense was said");

		await passes(watched, { checks: "failing" });

		expect(stage.jobs.outcomes[0]?.summary).toContain("checks failing");
	});

	it("keeps to the two hours it began with", async () => {
		const { stage, taking } = takenUp(CARRIED);
		taking?.start(stage.jobs.adopt("j7"));

		stage.clock.advance(WORD_WATCH_MS - 60 * 60_000);

		expect(stage.jobs.outcomes[0]?.summary).toContain("in two hours");
	});

	it("says nothing tells of it where the machine it moved to has no watcher", () => {
		const { stage, taking } = takenUp(CARRIED, false);
		taking?.start(stage.jobs.adopt("j7"));

		stage.clock.advance(REARM_MS + REARM_EVERY_MS);

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"Nothing on this machine tells of shop/world#12 any more (this session has no sense watcher). The node told nothing of it. Read it yourself when it matters.",
		);
	});

	it("is handed on as it was carried until it runs, and as it stands once it does", async () => {
		const { stage, taking } = takenUp(CARRIED);
		expect(taking?.carry?.what()).toEqual({ kind: WORD_WORK, ...CARRIED });
		taking?.start(stage.jobs.adopt("j7"));
		const [watched] = stage.senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		await passes(watched, { checks: "pending", queue: "queued" });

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

	it("takes up nothing it can't read as a watch", () => {
		expect(takenUp({ ...CARRIED, unit: 12 }).taking).toBeUndefined();
		expect(takenUp({ ...CARRIED, label: 3 }).taking).toBeUndefined();
		expect(takenUp({ ...CARRIED, startedAt: "then" }).taking).toBeUndefined();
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

describe("atRest", () => {
	const stand = (checks: string, state: string, queue: string) => ({
		checks,
		state,
		queue,
		at: "2026-12-05T17:00:00Z",
	});

	it("is a change no longer open, or one whose checks settled with no queue holding it", () => {
		for (const [checks, state, queue, rest] of [
			["pending", "open", "none", false],
			["passing", "open", "none", true],
			["failing", "open", "none", true],
			["none", "open", "none", true],
			["passing", "open", "queued", false],
			["passing", "open", "running", false],
			["passing", "open", "ejected", true],
			["pending", "merged", "none", true],
			["pending", "closed", "running", true],
			["unknown", "unknown", "unknown", true],
		] as const) {
			expect(
				atRest(stand(checks, state, queue)),
				`${checks}, ${state}, ${queue}`,
			).toBe(rest);
		}
	});
});
