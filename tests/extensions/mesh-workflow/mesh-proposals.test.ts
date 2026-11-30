/**
 * A proposed answer answers nothing: what a peer reads and is asked again
 * when one peer proposes an answer to another's question, and where a
 * reply under a proposal goes. Only the asked peer's own confirmation
 * closes the question.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALL } from "../../../lib/mesh/group.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	crossedIn,
	fixture,
	fromElsewhere,
	peer,
	sentOut,
	startSession,
} from "./support/mesh.ts";

describe("a proposal read as news", () => {
	// A confirmation under a proposal answers the question above it only
	// when it comes from a peer the question was put to.
	for (const [confirmer, answered] of [
		["P9R1KI", true],
		["QX7AAA", false],
	] as const) {
		it(`reads a question as answered already when ${confirmer} confirms what was proposed: ${answered}`, async () => {
			const { sent } = await startSession({}, { isIdle: () => true });

			const asked = fromElsewhere({
				intent: "question",
				to: [ALL, "@P9R1KI"],
				text: "P9R1KI: can you look at 7M6JKG's tests?",
			});
			const proposed = fromElsewhere({
				from: "A2VLJN",
				pid: process.pid + 2,
				to: ["@WCJQSG"],
				re: asked.id,
				proposes: true,
				text: "P9R1KI could",
			});
			fromElsewhere({
				from: confirmer,
				pid: process.pid + 3,
				to: ["@WCJQSG"],
				re: proposed.id,
				text: "yes, on it",
			});

			await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
			const whys = sent.flatMap((one) =>
				JSON.stringify(one.message.details ?? ""),
			);
			expect(whys.some((why) => why.includes("answered already"))).toBe(
				answered,
			);
		});
	}
});

describe("a proposal and asking again", () => {
	const later = () => vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
	afterEach(() => vi.useRealTimers());
	const start = () =>
		startSession(
			{},
			{ isIdle: () => true },
			[],
			undefined,
			undefined,
			undefined,
			20,
		);

	it("still tells the asker of a question its peer only proposed an answer to", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG"], []);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "WCJQSG",
			intent: "question",
			text: "is equilibrius ready again?",
		});
		const asked = sentOut().at(-1);
		expect(asked?.intent).toBe("question");
		const proposed = fromElsewhere({
			to: ["@7M6JKG"],
			text: "it may be, once its tests pass",
			re: asked?.id,
			proposes: true,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(proposed.id),
		);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() =>
			expect(sent.map((one) => one.message.content).join("\n")).toContain(
				"has had no answer from WCJQSG",
			),
		);
	});

	it("tells the asker nothing once its peer confirms what was proposed", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG"], []);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "WCJQSG",
			intent: "question",
			text: "is equilibrius ready again?",
		});
		const asked = sentOut().at(-1);
		expect(asked?.intent).toBe("question");
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "it may be, once its tests pass",
			re: asked?.id,
			proposes: true,
		});
		const confirmed = fromElsewhere({
			to: ["@7M6JKG"],
			text: "yes, as proposed",
			re: proposed.id,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(confirmed.id),
		);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for a stuck note it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));

		expect(
			sent.map((one) => String(one.message.content)).join("\n"),
		).not.toContain("has had no answer");
	});

	it("still tells the asker when its peer's confirmation reaches only the proposer", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG"], []);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "WCJQSG",
			intent: "question",
			text: "is equilibrius ready again?",
		});
		const asked = sentOut().at(-1);
		expect(asked?.intent).toBe("question");
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "it may be, once its tests pass",
			re: asked?.id,
			proposes: true,
		});
		fromElsewhere({
			to: ["@A2VLJN"],
			text: "yes, as proposed",
			re: proposed.id,
		});
		// Read after the confirmation, so it has been taken by then.
		const after = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "noted",
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(after.id),
		);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() =>
			expect(sent.map((one) => one.message.content).join("\n")).toContain(
				"has had no answer from WCJQSG",
			),
		);
	});

	it("asks nothing again once this peer confirms an answer proposed for it", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG"], []);
		const asked = fromElsewhere({
			intent: "question",
			to: ["@7M6JKG"],
			text: "ready?",
		});
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@WCJQSG"],
			text: "it looks ready",
			re: asked.id,
			proposes: true,
		});
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		await tools.get("mesh_send")?.execute("call-1", {
			intent: "fyi",
			text: "yes, as proposed",
			re: proposed.id.slice(-8),
		});
		expect(sentOut().at(-1)?.to, "the proposer and the asker").toEqual([
			"@A2VLJN",
			"@WCJQSG",
		]);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for an ask-again it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));

		expect(
			sent.map((one) => String(one.message.content)).join("\n"),
		).not.toContain("Asked again");
	});

	it("still tells the asker when a peer it never asked confirms the proposal", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG"], []);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "WCJQSG",
			intent: "question",
			text: "is equilibrius ready again?",
		});
		const asked = sentOut().at(-1);
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "it may be, once its tests pass",
			re: asked?.id,
			proposes: true,
		});
		const confirmed = fromElsewhere({
			from: "QX7AAA",
			pid: process.pid + 3,
			to: ["@7M6JKG"],
			text: "yes, as proposed",
			re: proposed.id,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(confirmed.id),
		);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();

		await vi.waitFor(() =>
			expect(sent.map((one) => one.message.content).join("\n")).toContain(
				"has had no answer from WCJQSG",
			),
		);
	});

	it("tells the asker nothing once its peer confirms by another address it goes by", async () => {
		const { sent, tools } = await start();
		peer("session-w", ["WCJQSG", "P9R1KI"], []);
		await tools.get("mesh_send")?.execute("call-1", {
			to: "WCJQSG",
			intent: "question",
			text: "is equilibrius ready again?",
		});
		const asked = sentOut().at(-1);
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "it may be, once its tests pass",
			re: asked?.id,
			proposes: true,
		});
		const confirmed = fromElsewhere({
			from: "P9R1KI",
			to: ["@7M6JKG"],
			text: "yes, as proposed",
			re: proposed.id,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(confirmed.id),
		);

		vi.useFakeTimers({ toFake: ["Date"] });
		later();
		// Time for a stuck note it shouldn't send to arrive.
		await new Promise((done) => setTimeout(done, 100));

		expect(
			sent.map((one) => String(one.message.content)).join("\n"),
		).not.toContain("has had no answer");
	});

	// One asker has no presence (a terminal, the node, a lapsed entry), so
	// the reply's route must hold it as known, as it does a direct asker.
	it("writes a reply under a proposal to its asker though no presence names it", async () => {
		const { tools } = await start();
		const asked = fromElsewhere({
			intent: "question",
			to: ["@7M6JKG"],
			text: "ready?",
		});
		const proposed = fromElsewhere({
			from: "A2VLJN",
			pid: process.pid + 2,
			to: ["@7M6JKG"],
			text: "it looks ready",
			re: asked.id,
			proposes: true,
		});
		await vi.waitFor(() =>
			expect(
				folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
					"7M6JKG",
				]),
			).toBe(proposed.id),
		);
		const answer = await tools.get("mesh_send")?.execute("call-1", {
			intent: "fyi",
			text: "yes, as proposed",
			re: proposed.id.slice(-8),
		});
		expect(sentOut().at(-1)?.to).toEqual(["@A2VLJN", "@WCJQSG"]);
		expect(answer?.content[0]?.text).not.toContain("Not written to");
	});

	describe("a reply under a proposal goes to the proposer alone", () => {
		async function replyingUnder(
			proposedFor: string,
		): Promise<readonly string[] | undefined> {
			const { tools } = await start();
			// Every asker is live, so only the guards keep it off the reply.
			peer("session-w", ["WCJQSG"], []);
			peer("session-c", ["2AF2DH"], []);
			const proposed = fromElsewhere({
				from: "A2VLJN",
				pid: process.pid + 2,
				to: ["@7M6JKG"],
				text: "it looks ready",
				re: proposedFor,
				proposes: true,
			});
			await vi.waitFor(() =>
				expect(
					folderTransport(join(fixture.paths.mesh, "messages")).lastRead([
						"7M6JKG",
					]),
				).toBe(proposed.id),
			);
			await tools.get("mesh_send")?.execute("call-1", {
				intent: "fyi",
				text: "yes, as proposed",
				re: proposed.id.slice(-8),
			});
			return sentOut().at(-1)?.to;
		}

		it("when the question was put to another peer", async () => {
			const asked = fromElsewhere({
				intent: "question",
				to: ["@QX7AAA"],
				text: "ready?",
			});
			expect(await replyingUnder(asked.id)).toEqual(["@A2VLJN"]);
		});

		it("when what it proposes for asks nothing", async () => {
			const told = fromElsewhere({ to: ["@7M6JKG"], text: "main moved" });
			expect(await replyingUnder(told.id)).toEqual(["@A2VLJN"]);
		});

		it("when the question crossed from another realm", async () => {
			const crossed = crossedIn({
				fromRealm: "personal",
				intent: "question",
				text: "ready?",
			});
			expect(await replyingUnder(crossed)).toEqual(["@A2VLJN"]);
		});

		it("when the question is this peer's own", async () => {
			const own = fromElsewhere({
				from: "7M6JKG",
				pid: process.pid,
				intent: "question",
				text: "who holds the builder?",
			});
			expect(await replyingUnder(own.id)).toEqual(["@A2VLJN"]);
		});
	});
});
