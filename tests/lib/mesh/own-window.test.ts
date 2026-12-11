/**
 * What makes a session its person's own window, and which messages
 * still start a turn there.
 */

import { describe, expect, it } from "vitest";
import {
	automatedText,
	START_WORDS_REASON,
	spawnReason,
} from "../../../lib/internal/automated.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import {
	drivenBeforeRoll,
	isOwnWindow,
	MESH_CARRY,
	opensWithStartWords,
	type Seat,
	turnsOwnWindow,
} from "../../../lib/mesh/own-window.ts";

/** A window the person opened and typed in, with any of it changed. */
const seat = (over: Partial<Seat> = {}): Seat => ({
	window: true,
	room: false,
	started: false,
	driven: true,
	asked: false,
	...over,
});

/** A log entry holding words a user said. */
const user = (content: string) => ({
	type: "message",
	message: { role: "user", content },
});

describe("a person's own window", () => {
	it("is a window of its own that the person typed in", () => {
		expect(isOwnWindow(seat()), "his own window").toBe(true);
	});

	it.each([
		["a conversation in a pi host, or a pi with no window", { window: false }],
		["a session on a worker machine", { room: true }],
		["a session a program started with words", { started: true }],
		["a window nobody has typed in", { driven: false }],
		["an orchestrator's or a steward's session", { asked: true }],
	] as const)("is never %s", (_what, over) => {
		expect(isOwnWindow(seat(over)), "an agent's seat").toBe(false);
	});
});

describe("a log that opens with a start's words", () => {
	it("is one whose first words a sprout's start left", () => {
		const branch = [
			user(automatedText(START_WORDS_REASON, "mend the queue")),
			user("how far along is it?"),
		];

		expect(opensWithStartWords(branch), "a sprout's seat").toBe(true);
	});

	it("is one whose first words a quest's spawn left", () => {
		const branch = [
			{ type: "custom", customType: "quest-state" },
			user(automatedText(spawnReason("QEST-20261021-7M6JKG"), "carry on")),
		];

		expect(opensWithStartWords(branch), "a spawned seat").toBe(true);
	});

	it("is not one a person spoke in first", () => {
		const branch = [
			user("fix the lock"),
			user(automatedText(START_WORDS_REASON, "mend the queue")),
		];

		expect(opensWithStartWords(branch), "his own words came first").toBe(false);
	});

	it("looks past a turn the harness wrote that is no start's", () => {
		const branch = [
			user(automatedText("background work is reporting", "a job ended")),
			user("fix the lock"),
		];

		expect(opensWithStartWords(branch), "the person's words decide").toBe(
			false,
		);
	});

	it("is not one nobody has spoken in", () => {
		expect(opensWithStartWords([]), "an empty log").toBe(false);
	});
});

describe("what starts a turn in a person's own window", () => {
	it("is an answer the session itself waits on", () => {
		const heed = { attention: "turn", why: "answers it", awaited: true };

		expect(turnsOwnWindow(heed as never), "its own question's").toBe(true);
	});

	it("is word from the peer its last run ended blocked on", () => {
		const heed = { attention: "turn", why: "unblocks it", unblocks: true };

		expect(turnsOwnWindow(heed as never), "what it rests on").toBe(true);
	});

	it("is never a question, hold or pivot an agent put to it", () => {
		const heed = { attention: "turn", why: "put to it", addressed: true };

		expect(turnsOwnWindow(heed as never), "an agent's ask").toBe(false);
	});
});

describe("a log that rolled over, its first words left in the old log", () => {
	/** The record a roll leaves, carrying `mesh` under the mesh's name. */
	const rolled = (mesh: unknown) => ({
		type: "custom",
		customType: ROLLOVER_RECORD,
		data: {
			parentSession: "/logs/before.jsonl",
			parentLeaf: "e0",
			dropped: 12,
			carried: mesh === undefined ? {} : { [MESH_CARRY]: mesh },
		},
	});
	/** What a rolled log keeps: words a person typed, and the record. */
	const kept = (mesh: unknown) => [user("how far along is it?"), rolled(mesh)];

	it("is a start's where its roll said a start opened it", () => {
		const branch = kept({ session: "s-1", started: true });

		expect(opensWithStartWords(branch), "an agent's seat").toBe(true);
	});

	it("is no start's where its roll said none opened it", () => {
		const branch = kept({ session: "s-1", started: false });

		expect(opensWithStartWords(branch), "his own window").toBe(false);
	});

	it.each([
		["a roll from before the mesh said either", { session: "s-1" }],
		["a roll the mesh carried nothing across", undefined],
		["a roll whose word is no yes or no", { started: "no" }],
	] as const)("is taken as a start's after %s", (_what, mesh) => {
		expect(opensWithStartWords(kept(mesh)), "left as it was").toBe(true);
	});

	// A rolled log holds none of the words he typed in the old one, and
	// a hosted conversation's presence is gone by the fresh log's start
	// (Joel, 11 December: his steward's seat read undriven after a roll).
	it("says he drove the old log where its roll said so", () => {
		const branch = [rolled({ session: "s-1", started: false, driven: true })];

		expect(drivenBeforeRoll(branch), "his words were in it").toBe(true);
	});

	it.each([
		["said nothing of it", { session: "s-1", started: false }],
		["carried nothing across", undefined],
		["said it by no yes", { session: "s-1", driven: "yes" }],
		["said he did not", { session: "s-1", driven: false }],
	] as const)("says nobody drove it where its roll %s", (_what, mesh) => {
		expect(drivenBeforeRoll([rolled(mesh)]), "no word of his").toBe(false);
	});

	it("says nothing of a log that never rolled", () => {
		expect(drivenBeforeRoll([user("fix the lock")]), "no roll").toBe(false);
		expect(drivenBeforeRoll([]), "an empty log").toBe(false);
	});
});
