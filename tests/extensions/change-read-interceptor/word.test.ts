/**
 * A watch for word of a change says a sense for it, promises word only
 * once the node tells of the change running, and tells the session
 * once when the change comes to rest. What a reload and a move do with
 * a watch is in `word-moves.test.ts`.
 */
import { describe, expect, it } from "vitest";
import {
	atRest,
	watchWord,
} from "../../../extensions/change-read-interceptor/word.ts";
import {
	REARM_EVERY_MS,
	REARM_MS,
	SETTLE_MS,
	WORD_WATCH_MS,
	type Word,
} from "../../../lib/mesh/unit-word.ts";
import { latest } from "../../support/sense-stand-ins.ts";
import {
	begun,
	moves,
	passes,
	promised,
	READ,
	record,
	UNIT,
	watching,
} from "./stand-ins.ts";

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

	it("starts no job and promises nothing until the node tells of the change running", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		expect(await settled(word)).toBe("unsettled");
		expect(stage.jobs.started).toEqual([]);
		expect(word.note()).toBeUndefined();
		expect(word.heard(), "whether the node told of it").toBe(false);

		moves(watched, { checks: "pending" });

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(word.heard(), "whether the node told of it").toBe(true);
		expect(
			stage.jobs.started.map(({ kind, label }) => ({ kind, label })),
		).toEqual([{ kind: "sense", label: "word of shop/world#12" }]);
		expect(stage.jobs.outcomes).toEqual([]);
	});

	it("promises word of a change the node already had running", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		await passes(watched, { checks: "passing", queue: "queued" });

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(stage.jobs.started).toHaveLength(1);
	});

	it("tells the session once, in the node's words, when the change comes to rest", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);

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
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
		moves(watched, { checks: "passing" });
		word.carry.handed();
		stage.jobs.stop();
		expect(stage.jobs.outcomes).toHaveLength(1);
		expect(stage.ends).toEqual(["told"]);
	});

	it("says nothing while the change moves without coming to rest", async () => {
		const stage = watching();
		const { watched } = begun(stage);
		moves(watched, { checks: "passing", queue: "queued" });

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
		const { watched } = await promised(stage);

		moves(watched, { checks: "pending", at: 30 });

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
	});

	// A session reads such a change for something else: there is nothing
	// to wait for, and a job would say so two hours on. What the node
	// keeps may be old, so it is left three minutes to read it running.
	it("promises nothing of a change the node tells of at rest, and lets go of it in three minutes", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		await passes(watched, { checks: "passing" });

		expect(await word.promised, "whether word is promised").toBe(false);
		moves(watched, { checks: "failing" });
		expect(word.note()).toBeUndefined();
		stage.clock.advance(SETTLE_MS - 1);
		expect(stage.ends).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
		stage.clock.advance(1);

		expect(stage.jobs.started).toEqual([]);
		expect(stage.senses.live()).toEqual([]);
		expect(stage.ends).toEqual(["rest"]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// The session pushed, and the node still had the last run's end.
	it("holds the wait for a change it had at rest once the node reads it running", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		await passes(watched, { checks: "passing" });

		moves(watched, { checks: "pending", at: 40 });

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
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// What a receptor reads came from outside the machine.
	it("says a field that holds anything but its own words as unknown", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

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

	it("promises nothing of a change whose fields it can't read", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		watched.heard.word({
			...record(),
			told: [
				{
					unit: UNIT,
					at: "2026-12-05T17:01:00Z",
					changed: ["checks"],
					fields: { checks: ["queued-somewhere"] },
				},
			],
		});

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.jobs.started).toEqual([]);
	});

	it("says so where the node has word it can't read here", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		watched.heard.word({ ...record(), told: [], unread: 1 });

		expect(stage.jobs.outcomes[0]?.summary).toBe(
			"The machine's node has word of shop/world#12 that can't be read here. Read it yourself; nothing watches it for this session now.",
		);
	});

	it("ends in silence where the node's first word can't be read here", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		watched.heard.word({ ...record(), told: [], unread: 1 });

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.started).toEqual([]);
	});

	it("goes on past a record that tells of another unit alone", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		watched.heard.word({ ...record(), told: [] });

		expect(await settled(word)).toBe("unsettled");
		expect(word.heard(), "whether the node told of it").toBe(false);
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
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// A room's node keeps no tray yet: a session there is told nothing.
	it("ends in silence where the watch is lost before the node told of the change", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		watched.heard.lost("no node answers here");

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.started).toEqual([]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// A node may take a want and never read its change: a session told
	// to expect word then would wait on silence.
	it("gives up in silence a change the node told nothing of in three minutes", async () => {
		const stage = watching();
		const { word } = begun(stage);

		stage.clock.advance(SETTLE_MS - 1);
		expect(stage.ends).toEqual([]);
		stage.clock.advance(1);

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.senses.live()).toEqual([]);
		expect(stage.jobs.started).toEqual([]);
	});

	it("keeps past those three minutes a watch whose word is promised", async () => {
		const stage = watching();
		await promised(stage);

		stage.clock.advance(SETTLE_MS);

		expect(stage.ends).toEqual([]);
		expect(stage.senses.live()).toHaveLength(1);
	});

	it("ends in silence where no job host answers", async () => {
		const stage = watching({ jobs: false });
		const { word, watched } = begun(stage);

		moves(watched, { checks: "pending" });

		expect(await word.promised, "whether word is promised").toBe(false);
		expect(stage.ends).toEqual(["untold"]);
		expect(stage.senses.live()).toEqual([]);
	});

	it("says nothing tells of it any more once its watcher is a minute gone", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage, 7);
		stage.senses.refuses("this session's load ended");

		watched.heard.lost("the node tells\nno more of it");
		expect(word.note(), "what a read is told meanwhile").toBeUndefined();
		stage.clock.advance(REARM_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Nothing on this machine tells of shop/world#12 any more. It last stood at checks pending, state open, merge queue none (2026-12-05T17:00:07Z). Read it yourself when it matters.",
			},
		]);
		expect(stage.ends).toEqual(["told"]);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	// A watcher whose tray is gone takes each sense and loses it a moment
	// later: the minute runs from the first loss, not the last.
	it("says so a minute on where each watcher it finds takes its sense and loses it", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		watched.heard.lost("the tray answered nothing");
		for (let looks = 0; looks < REARM_MS / REARM_EVERY_MS - 1; looks += 1) {
			stage.clock.advance(REARM_EVERY_MS);
			latest(stage.senses).heard.lost("the tray answered nothing");
		}
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(REARM_EVERY_MS);

		expect(stage.jobs.outcomes[0]?.summary).toContain(
			"Nothing on this machine tells of shop/world#12 any more.",
		);
		expect(stage.senses.watches).toHaveLength(REARM_MS / REARM_EVERY_MS);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("says so a minute on where a watcher takes its sense and tells nothing", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);

		watched.heard.lost("the tray answered nothing");
		stage.clock.advance(REARM_EVERY_MS);
		expect(stage.senses.watches).toHaveLength(2);
		expect(word.note(), "what a read is told meanwhile").toBeUndefined();
		stage.clock.advance(REARM_MS);

		expect(stage.jobs.outcomes).toHaveLength(1);
		expect(stage.senses.watches).toHaveLength(2);
		expect(
			latest(stage.senses).stopped,
			"whether the silent sense was lowered",
		).toBe(true);
	});

	it("watches on through a watcher that tells of the change within that minute", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);

		watched.heard.lost("the tray answered nothing");
		stage.clock.advance(REARM_EVERY_MS);
		await passes(latest(stage.senses), { checks: "pending" });

		expect(stage.senses.watches).toHaveLength(2);
		expect(word.note()).toContain("(job j1)");
		stage.clock.advance(REARM_MS * 2);
		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.senses.watches).toHaveLength(2);
		moves(latest(stage.senses), { checks: "passing" });
		expect(stage.jobs.outcomes[0]?.summary).toContain("checks passing");
	});

	it("gives a watch that loses its watcher again a minute of its own", async () => {
		const stage = watching();
		const { watched } = await promised(stage);
		watched.heard.lost("the tray answered nothing");
		stage.clock.advance(REARM_MS - REARM_EVERY_MS);
		await passes(latest(stage.senses), { checks: "pending" });

		latest(stage.senses).heard.lost("the tray answered nothing");
		stage.senses.refuses("this session's load ended");
		stage.clock.advance(REARM_MS - 1);
		expect(stage.jobs.outcomes).toEqual([]);
		stage.clock.advance(1);

		expect(stage.jobs.outcomes).toHaveLength(1);
	});

	it("stops looking for a watcher once its job is stopped", async () => {
		const stage = watching();
		const { watched } = await promised(stage);
		watched.heard.lost("the tray answered nothing");

		stage.jobs.stop();
		stage.clock.advance(REARM_MS);

		expect(stage.senses.watches).toHaveLength(1);
		expect(stage.clock.waiting(), "timers left waiting").toBe(0);
	});

	it("says after two hours that the change never came to rest", async () => {
		const stage = watching();
		await promised(stage, 3);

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

	it("ends as stopped with a job the person or the session stopped, saying nothing", async () => {
		for (const by of ["person", "agent"] as const) {
			const stage = watching();
			const { watched } = await promised(stage);

			stage.jobs.stop(by);

			expect(stage.ends, by).toEqual(["stopped"]);
			expect(stage.senses.live(), by).toEqual([]);
			expect(stage.clock.waiting(), `timers left waiting, ${by}`).toBe(0);
			moves(watched, { checks: "passing" });
			expect(stage.jobs.outcomes, by).toEqual([]);
		}
	});

	it("ends as any other watch with a job that went with its session", async () => {
		const stage = watching();
		await promised(stage);

		stage.jobs.stop("session");

		expect(stage.ends).toEqual(["told"]);
		expect(stage.jobs.outcomes).toEqual([]);
	});
});

describe("what a read is told while word is promised", () => {
	it("says the job, how the change stands and that it needn't be read to wait", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);
		moves(watched, { checks: "pending", queue: "queued", at: 9 });

		expect(word.note()).toBe(
			"[harness] This session has read the state of shop/world#12 more than once in ten minutes. The machine's node now watches it for this session (job j1): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. As the node last read it (2026-12-05T17:00:09Z): checks pending, state open, merge queue queued. There is no need to read it again to wait: carry on with other work, or end the turn.",
		);
	});

	it("says nothing once the watch is over", async () => {
		const stage = watching();
		const { word, watched } = await promised(stage);

		moves(watched, { checks: "passing" });

		expect(word.note()).toBeUndefined();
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
			["pending", "unknown", "none", false],
			["passing", "unknown", "queued", false],
			["unknown", "open", "none", true],
			["unknown", "open", "running", false],
			["passing", "open", "unknown", true],
			["unknown", "unknown", "unknown", true],
		] as const) {
			expect(
				atRest(stand(checks, state, queue)),
				`${checks}, ${state}, ${queue}`,
			).toBe(rest);
		}
	});
});
