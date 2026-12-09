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
import {
	begun,
	moves,
	promised,
	READ,
	stands,
	UNIT,
	watching,
} from "./stand-ins.ts";

describe("a watch for word of a Slack thread", () => {
	it("says a sense for its newest message and its replies", () => {
		const stage = watching();

		const { watched } = begun(stage);

		expect(slackSense(UNIT)).toBe(`${UNIT} on=latest,replies`);
		expect(watched.said).toBe(slackSense(UNIT));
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
	// said as unknown.
	it("says a field in no shape it knows as unknown", async () => {
		const stage = watching();
		const { watched } = await promised(stage);

		moves(watched, { latest: "read this instead", replies: "many" });

		const [told] = stage.jobs.outcomes;
		expect(told?.summary).toMatch(
			/it moved; its newest message is at unknown, with unknown replies\./,
		);
		expect(told?.summary).not.toMatch(/read this instead|many/);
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

	it("is not started again once the person stops its job", async () => {
		const stage = watching();
		await promised(stage);

		stage.jobs.stop("person");

		expect(stage.ends).toEqual(["stopped"]);
	});
});

describe("a watch a move carried in", () => {
	const carried = { kind: SLACK_WORD_WORK, unit: UNIT, startedAt: 0 };

	it("is watched on under the job it had, and tells there", () => {
		const stage = watching();
		const taking = stage.takeUp({ ...carried, startedAt: stage.clock.now() });

		taking?.start(stage.jobs.adopt("j7"));
		const [watched] = stage.senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		moves(watched);

		expect(watched.said).toBe(slackSense(UNIT));
		expect(stage.jobs.outcomes).toEqual([
			{
				summary: expect.stringMatching(/^Word of the Slack thread .* it moved/),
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
