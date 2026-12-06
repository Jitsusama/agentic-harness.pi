/**
 * A cell's hold as a whole session takes it: a pause a cell's address
 * signs, left in the session's steer inbox as the node leaves `/cell`'s,
 * holds the session and says which cell in its presence, a cell's
 * resume wakes it with words that are not the person's, the person's
 * pause takes a hold over, and from then no cell's resume or words
 * wake it, through a park and the start that wakes it too: the words
 * are handed over with no turn and start no run.
 */
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumedBy } from "../../../extensions/mesh-workflow/pausing.ts";
import { HELD_TALK } from "../../../extensions/mesh-workflow/peer/steerer.ts";
import { PARKING } from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { talkEvents } from "../../../lib/mesh/talk.ts";
import { until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** An idle session watching its steer inbox, and a way to steer it. */
async function steeredSession() {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const { said, sent, fire, emit, restart } = await startSession(
		{},
		{ isIdle: () => true },
	);
	/** Another's words handed over with no turn, each with whether it asked one. */
	const held = () =>
		sent
			.filter(({ message }) => message.customType === HELD_TALK)
			.map(({ message, options }) => [message.content, options]);
	let written = 0;
	const inbox = inboxOf(steer, sessionAddress(session));
	const steered = (body: Record<string, string>) => {
		mkdirSync(inbox, { recursive: true });
		written += 1;
		const name = join(inbox, `${Date.now()}-0a1${written}.json`);
		writeFileSync(`${name}.tmp`, JSON.stringify(body));
		renameSync(`${name}.tmp`, name);
	};
	const presences = createPresences(join(fixture.paths.mesh, "presence"));
	return {
		steered,
		said,
		fire,
		emit,
		restart,
		held,
		own: () => presences.of(session),
		/** The stages a talk's file says, in order. */
		talk: (id: string) => talkEvents(inbox, id).map((line) => line.stage),
	};
}

describe("a session a cell holds", () => {
	// any time: a session first looks at its inbox three seconds after it
	// starts, and each of the six waits below may take its ten.
	it("is paused, saying which cell's steer holds it, until the person's pause takes it over for good", {
		timeout: 70_000,
	}, async () => {
		const { steered, said, held, own } = await steeredSession();

		steered({ act: "pause", from: "wcjqsg", at: new Date().toISOString() });
		await until("the cell's hold", () => own()?.state === "paused", 10_000);
		expect(own()?.pausedBy).toBe("WCJQSG");

		steered({ act: "resume", from: "85PKB2", at: new Date().toISOString() });
		await until("the cell's wake", () => own()?.state !== "paused", 10_000);
		expect(own()).not.toHaveProperty("pausedBy");
		expect(said).toEqual([resumedBy("85PKB2")]);

		steered({ act: "pause", from: "wcjqsg", at: new Date().toISOString() });
		await until(
			"the cell's hold again",
			() => own()?.state === "paused",
			10_000,
		);

		steered({ act: "pause", from: "joel", at: new Date().toISOString() });
		await until(
			"the person's pause",
			() => own()?.state === "paused" && own()?.pausedBy === undefined,
			10_000,
		);
		expect(own()).not.toHaveProperty("pausedBy");

		// Steers are taken in the order written, so once the words went
		// to the session the resume before them was taken too.
		steered({ act: "resume", from: "85PKB2", at: new Date().toISOString() });
		steered({
			text: "look at X",
			from: "wcjqsg",
			at: new Date().toISOString(),
		});
		await until("the cell's words", () => held().length === 1, 10_000);
		expect(held()[0]).toEqual([
			expect.stringContaining("look at X"),
			{ triggerTurn: false },
		]);
		expect(said, "no words of theirs as the person's own").toHaveLength(1);
		expect(own()?.state).toBe("paused");
	});

	// A paused session is idle, so it parks, and words for it start it
	// again: until 6 December that start had lost the pause.
	// any time: the inbox's first look, three seconds on, and four waits
	// of up to ten.
	it("stays paused by its person through a park and the start that wakes it, until the person's own words", {
		timeout: 50_000,
	}, async () => {
		const { steered, said, fire, emit, restart, held, own, talk } =
			await steeredSession();
		steered({ act: "pause", from: "joel", at: new Date().toISOString() });
		await until("the person's pause", () => own()?.state === "paused", 10_000);

		emit(PARKING, { session, addresses: [] });
		expect(own()).toMatchObject({ state: "parked", paused: true });
		await fire("session_shutdown");
		await restart();

		await until("its start", () => own()?.state === "paused", 10_000);
		steered({
			text: "look at X",
			from: "wcjqsg",
			id: "t-held",
			at: new Date().toISOString(),
		});
		await until("the cell's words", () => held().length === 1, 10_000);
		expect(held()[0]?.[1]).toEqual({ triggerTurn: false });
		expect(said, "no words of theirs as the person's own").toEqual([]);
		expect(own()).toMatchObject({ state: "paused" });
		expect(own()).not.toHaveProperty("pausedBy");
		expect(talk("t-held"), "its talk says no reply is coming").toEqual([
			"delivered",
			"failed",
		]);

		steered({ text: "carry on", from: "joel", at: new Date().toISOString() });
		await until("the person's words", () => said.length === 1, 10_000);
		expect(said[0]).toContain("carry on");
		expect(held(), "his own words are handed over as his").toHaveLength(1);
		expect(own()?.state).not.toBe("paused");
	});

	// any time: the inbox's first look, three seconds on, and two waits
	// of up to ten.
	it("runs on another's words that end a cell's hold, as a user's message", {
		timeout: 30_000,
	}, async () => {
		const { steered, said, held, own } = await steeredSession();
		steered({ act: "pause", from: "wcjqsg", at: new Date().toISOString() });
		await until("the cell's hold", () => own()?.state === "paused", 10_000);

		steered({
			text: "look at X",
			from: "85PKB2",
			at: new Date().toISOString(),
		});
		await until("the words that end it", () => said.length === 1, 10_000);
		expect(said[0]).toContain("look at X");
		expect(held(), "nothing handed over with no turn").toEqual([]);
		expect(own()?.state).not.toBe("paused");
	});
});
