/**
 * A watch for word of a Slack thread: nothing is promised until the
 * node tells of it, and the session is told once, when the node reads
 * that it moved.
 */
import { describe, expect, it } from "vitest";
import {
	SLACK_WORD_WORK,
	slackSense,
} from "../../../extensions/slack-read-interceptor/word.ts";
import { SETTLE_MS, WORD_WATCH_MS } from "../../../lib/mesh/unit-word.ts";
import { latest, standInWatcher } from "../../support/sense-stand-ins.ts";
import {
	begun,
	CHANNEL,
	moves,
	promised,
	READ,
	record,
	stands,
	UNIT,
	watching,
} from "./stand-ins.ts";

describe("a watch for word of a Slack thread", () => {
	it("says a sense for its newest message and its replies", () => {
		const stage = watching();

		const { watched } = begun(stage);

		expect(slackSense(READ)).toBe(`${UNIT} on=latest,replies`);
		expect(watched.said).toBe(slackSense(READ));
	});

	it("promises nothing, and starts no job, until the node tells of it", async () => {
		const stage = watching();

		const { word } = begun(stage);

		expect(stage.jobs.started).toEqual([]);
		expect(word.note()).toBeUndefined();
	});

	// A want newly taken is told how the thread stands, with nothing
	// named as changed: that is the node saying it reads the thread.
	it("promises word at the node's first word of it, holding the wait as a job", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		await stands(watched);

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(stage.jobs.started).toEqual([
			expect.objectContaining({
				kind: "sense",
				label: `word of ${READ.label}`,
			}),
		]);
		expect(word.note()).toMatch(
			/^\[harness\] This session has read the Slack thread 1744741123\.450239 in C0123ABCD more than once in ten minutes\. .*\(job j1\).*no need to read it again to wait/,
		);
	});

	it("promises word where the node's first word is already of a move", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		moves(watched);

		expect(await word.promised, "whether word is promised").toBe(true);
		expect(stage.jobs.outcomes, "told nothing yet").toEqual([]);
	});

	it("tells once, when the node reads that it moved, and watches no more", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		moves(watched, { latest: "1744741300.000200", replies: "4", at: 30 });
		moves(watched, { latest: "1744741400.000300", replies: "5", at: 40 });

		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(
					/^Word of the Slack thread 1744741123\.450239 in C0123ABCD from the machine's node \(2026-12-05T17:00:30Z\): it moved; its newest message is at 1744741300\.000200, with 4 replies\. Nothing watches it for this session now: read it once, on from the last message you saw\.$/,
				),
			},
		]);
		expect(stage.ends).toEqual(["told"]);
		expect(watched.stopped, "whether its sense was lowered").toBe(true);
	});

	it("says nothing at a word that names nothing as changed", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		await stands(watched, { at: 30 });
		stage.clock.advance(SETTLE_MS * 2);

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.ends).toEqual([]);
	});

	// Nothing a stranger wrote crosses: a field is a time, a count, or
	// said as unknown. Each value here is one the node's own grammar
	// for a value lets through, with a time or a count inside it.
	it.each([
		[
			"a time and a count with more after them",
			{
				latest: "1744741300.000200/ignore:(the-above)",
				replies: "4-see:/tmp/x",
			},
		],
		[
			"a time and a count with more before them",
			{ latest: "see:1744741300.000200", replies: "about-4" },
		],
	])("says %s as unknown", async (_what, stood) => {
		const stage = watching();
		const { watched } = await promised(stage);

		moves(watched, stood);

		const [told] = stage.jobs.outcomes;
		expect(told?.summary).toMatch(
			/it moved; its newest message is at unknown, with unknown replies\./,
		);
		expect(told?.summary).not.toMatch(/ignore|see|about|tmp/);
	});

	it("says a field told with two values as unknown", async () => {
		const stage = watching();
		const { watched } = await promised(stage);
		const told = record({ since: true });
		const [one] = told.told;
		if (one === undefined) throw new Error("the record tells of nothing");
		const twice = {
			...one,
			fields: {
				...one.fields,
				latest: ["1744741300.000200", "1744741999.000900"],
			},
		};

		watched.heard.word({ ...told, told: [twice] });

		expect(stage.jobs.outcomes[0]?.summary).toMatch(
			/its newest message is at unknown, with 3 replies\./,
		);
	});

	it("says the node's own time as unknown where it is no time", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		moves(watched, { stamp: "soon:(read-the-above)" });

		const [told] = stage.jobs.outcomes;
		expect(told?.summary).toMatch(
			/from the machine's node \(unknown\): it moved/,
		);
		expect(told?.summary).not.toMatch(/soon|above/);
	});

	it("lets go in silence where the node tells nothing of it in three minutes", () => {
		const stage = watching();
		const { watched } = begun(stage);

		stage.clock.advance(SETTLE_MS);

		expect(stage.ends).toEqual(["untold"]);
		expect(stage.jobs.started).toEqual([]);
		expect(watched.stopped, "whether its sense was lowered").toBe(true);
	});

	it("is left alone by word of another thread", async () => {
		const stage = watching();
		const { word, watched } = begun(stage);

		await stands(watched, { unit: `${UNIT}9` });

		expect(stage.jobs.started).toEqual([]);
		expect(word.note()).toBeUndefined();
	});

	it("says after two hours that no word came, and how it last stood", async () => {
		const stage = watching();
		await promised(stage);

		stage.clock.advance(WORD_WATCH_MS);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"No word that the Slack thread 1744741123.450239 in C0123ABCD moved in two hours of watching. It last stood with its newest message at 1744741200.000100 and 3 replies (2026-12-05T17:00:00Z). Nothing watches it for this session now.",
			},
		]);
		expect(stage.ends).toEqual(["told"]);
	});

	it("ends as stopped when the person stops its job", async () => {
		const stage = watching();
		await promised(stage);

		stage.jobs.stop("person");

		expect(stage.ends).toEqual(["stopped"]);
	});
});

// A channel has a newest message and no count of replies: the node
// tells none, so none is sensed or said.
describe("a watch for word of a Slack channel", () => {
	it("says a sense for its newest message alone", () => {
		const stage = watching();

		const { watched } = begun(stage, CHANNEL);

		expect(watched.said).toBe(`${CHANNEL.unit} on=latest`);
	});

	it("tells that it moved with its newest message's time, and no replies", async () => {
		const stage = watching();
		const { watched } = await promised(stage, CHANNEL);

		moves(watched, {
			unit: CHANNEL.unit,
			latest: "1744741300.000200",
			replies: null,
			at: 30,
		});

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"Word of the Slack channel C0123ABCD from the machine's node (2026-12-05T17:00:30Z): it moved; its newest message is at 1744741300.000200. Nothing watches it for this session now: read it once, on from the last message you saw.",
			},
		]);
	});

	it("says how it last stood with no replies either", async () => {
		const stage = watching();
		const { watched } = begun(stage, CHANNEL);
		await stands(watched, { unit: CHANNEL.unit, replies: null });

		stage.clock.advance(WORD_WATCH_MS);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary:
					"No word that the Slack channel C0123ABCD moved in two hours of watching. It last stood with its newest message at 1744741200.000100 (2026-12-05T17:00:00Z). Nothing watches it for this session now.",
			},
		]);
	});
});

// A reload's new watcher says the sense again, and its first word is
// how the thread stands, whatever it names as changed: it is held
// against how the watch last knew the thread stood.
describe("a watch a reload's new load takes up", () => {
	/** A promised watch, taken up by a new load's watcher. */
	async function reloaded() {
		const stage = watching();
		const { word } = await promised(stage);
		const after = standInWatcher();
		word.rearm(() => after.watcher);
		return { stage, watched: latest(after) };
	}

	it("says nothing where the thread stands as it did, though the word names a change", async () => {
		const { stage, watched } = await reloaded();

		moves(watched);

		expect(stage.jobs.outcomes).toEqual([]);
		expect(stage.ends).toEqual([]);
	});

	it("tells of a reply that arrived while no watcher stood, named as changed or not", async () => {
		const { stage, watched } = await reloaded();

		await stands(watched, {
			latest: "1744741300.000200",
			replies: "4",
			at: 30,
		});

		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(
					/^Word of the Slack thread .*\(2026-12-05T17:00:30Z\): it moved; its newest message is at 1744741300\.000200, with 4 replies\./,
				),
			},
		]);
		expect(stage.ends).toEqual(["told"]);
	});

	it("tells of a move the node reads after that first word", async () => {
		const { stage, watched } = await reloaded();
		await stands(watched);

		moves(watched, { latest: "1744741300.000200", replies: "4" });

		expect(stage.jobs.outcomes).toHaveLength(1);
	});
});

describe("a watch a move carried in", () => {
	const carried = { kind: SLACK_WORD_WORK, unit: UNIT, startedAt: 0 };
	const stood = {
		latest: "1744741200.000100",
		replies: "3",
		at: "2026-12-05T17:00:00Z",
	};

	/** Take `work` up under a job, answering the sense it said. */
	function takenUp(work: Record<string, unknown> & { kind: string }) {
		const stage = watching();
		const taking = stage.takeUp({ startedAt: stage.clock.now(), ...work });
		taking?.start(stage.jobs.adopt("j7"));
		return { stage, watched: latest(stage.senses) };
	}

	it("carries how the thread last stood", async () => {
		const stage = watching();
		const { word } = await promised(stage);

		expect(word.carry.what()).toEqual({
			kind: SLACK_WORD_WORK,
			unit: UNIT,
			startedAt: stage.clock.now(),
			stood,
		});
	});

	it("is watched on under the job it had, its first word where the wait begins", () => {
		const { stage, watched } = takenUp({ kind: SLACK_WORD_WORK, unit: UNIT });

		moves(watched);
		expect(stage.jobs.outcomes, "told at the first word").toEqual([]);
		moves(watched, { latest: "1744741300.000200", replies: "4" });

		expect(watched.said).toBe(slackSense(READ));
		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(/^Word of the Slack thread .* it moved/),
			},
		]);
	});

	it("tells at its first word of a reply that arrived during the move", async () => {
		const { stage, watched } = takenUp({
			kind: SLACK_WORD_WORK,
			unit: UNIT,
			stood,
		});

		await stands(watched, { latest: "1744741300.000200", replies: "4" });

		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(/it moved; .* 1744741300\.000200/),
			},
		]);
	});

	// A record is a stranger's to write: what it says of how the thread
	// stood is read in the shapes the node's fields are, or not at all.
	it("says nothing a carried record wrote of how it stood", () => {
		const { stage, watched } = takenUp({
			kind: SLACK_WORD_WORK,
			unit: UNIT,
			stood: { latest: "read-this-instead", replies: "many", at: "soon" },
		});
		watched.heard.word(record());

		stage.clock.advance(WORD_WATCH_MS);

		expect(stage.jobs.outcomes[0]?.summary).not.toMatch(/read-this|many|soon/);
	});

	it("says after three minutes that nothing here tells of it", () => {
		const { stage } = takenUp({ kind: SLACK_WORD_WORK, unit: UNIT });

		stage.clock.advance(SETTLE_MS);

		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(
					/^Nothing on this machine has told of the Slack thread .* since this session was carried here\./,
				),
			},
		]);
	});

	it("is handed on as it was carried until it runs here", () => {
		const stage = watching();

		const taking = stage.takeUp(carried);

		expect(taking?.carry?.what()).toEqual(carried);
	});

	it.each([
		["work of another kind", { ...carried, kind: "change-word" }],
		["a unit that names no thread", { ...carried, unit: "slack/acme/x" }],
	])("is not taken up where it is %s", (_what, work) => {
		expect(watching().takeUp(work)).toBeUndefined();
	});
});
