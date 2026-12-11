/**
 * A word from away that the person saw a look: for a look that asks
 * nothing back it opens the look, as the launcher that lists it opens
 * one, so the looks clock takes it off his list. A reader of his list
 * on another machine has no hand on the look's file, and could tell a
 * session nothing that cleared such a look.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ANSWER_SEEN_UNNAMED,
	ANSWER_SEEN_WANTS_MORE,
	ANSWER_SHOWN_AGAIN,
	answerLookSteered,
	LOOK_GONE,
	LOOK_SEEN_UNNAMED,
	LOOK_SEEN_WANTS_MORE,
	LOOK_SHOWN_AGAIN,
} from "../../../extensions/mesh-workflow/steer.ts";
import {
	clearLook,
	leaveSeenLooks,
	looksIn,
	type Pointing,
	pointAt,
} from "../../../lib/mesh/looks/looks.ts";
import type { Steer } from "../../../lib/mesh/steer.ts";

describe("a word from away that he saw a look", () => {
	let looks: string;
	let said: string[];
	/** What the window was told, and what his list was with it. */
	let told: (string | undefined)[][];
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-seen-"));
		said = [];
		told = [];
	});
	afterEach(() => {
		vi.useRealTimers();
		rmSync(looks, { recursive: true, force: true });
	});

	const pointer = { session: "s1", address: "AAAAAA", quest: "Q1" };
	const page: Pointing = {
		kind: "page",
		target: "https://example.com/tour",
		title: "The tour of the new list",
		why: "The list is live and reads as you asked.",
		ask: "Nothing, just to see.",
	};

	/** Word that he saw the first showing, or the one named. */
	const seen = (look: string, raised = 1): Steer => ({
		...unnamed(look),
		raised,
	});

	/** Word that he saw it which names no showing. */
	const unnamed = (look: string): Steer => ({
		text: "",
		act: "answer",
		from: "joel",
		look,
		given: { value: "seen" },
		file: "f",
	});

	const take = (
		steer: Steer,
		answering = { session: "s1", quest: "Q1" },
	): boolean =>
		answerLookSteered(
			steer,
			looks,
			answering,
			(text) => said.push(text),
			(text, onHisList) => told.push([text, onHisList]),
		);

	const stateOf = (id: string) =>
		looksIn(looks).find((one) => one.id === id)?.state;

	it("opens a look that asks nothing back, and tells the agent nothing", () => {
		const made = pointAt(looks, page, pointer);

		expect(made.asks, "a look only to see").toBe(false);
		expect(take(seen(made.id)), "the word taken").toBe(true);

		expect(stateOf(made.id)).toBe("opened");
		expect(said).toEqual([]);
		expect(told).toEqual([]);
	});

	// As his launcher leaves one: seeing it is all such a look can take.
	it("opens a look that asks in words and offers no choice", () => {
		const made = pointAt(
			looks,
			{ ...page, ask: "Say whether it reads right." },
			pointer,
		);

		expect(made.asks, "a look that asks").toBe(true);
		expect(take(seen(made.id)), "the word taken").toBe(true);

		expect(stateOf(made.id)).toBe("opened");
		expect(told).toEqual([]);
	});

	it("leaves on the look that a word from away opened it", () => {
		const { id } = pointAt(looks, page, pointer);
		take(seen(id));

		expect(
			looksIn(looks).find((one) => one.id === id),
			"how it was opened",
		).toMatchObject({ openedBy: "word" });
	});

	it("lets the looks clock take the look off his list", () => {
		const { id } = pointAt(looks, page, pointer);
		take(seen(id));

		expect(leaveSeenLooks(looks)).toBe(1);
		expect(looksIn(looks).find((one) => one.id === id)).toMatchObject({
			state: "resolved",
			how: "seen",
		});
	});

	it("is taken again for a look already opened, and changes nothing", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-11T08:00:00Z"));
		const { id } = pointAt(looks, page, pointer);
		take(seen(id));
		vi.setSystemTime(new Date("2026-12-11T08:00:30Z"));

		expect(take(seen(id)), "the second word taken").toBe(true);
		expect(looksIn(looks).find((one) => one.id === id)?.openedAt).toBe(
			"2026-12-11T08:00:00.000Z",
		);
		expect(told).toEqual([]);
	});

	// A reader lists a look from a presence said before the clock's
	// tick, and a word may come twice: the look was seen, and is.
	it("is taken, and nothing said, once the clock took the look", () => {
		const { id } = pointAt(looks, page, pointer);
		take(seen(id));
		leaveSeenLooks(looks);

		expect(take(seen(id)), "the word after the tick").toBe(true);
		expect(said).toEqual([]);
		expect(told).toEqual([]);
	});

	it("is taken, and nothing said, for a look he cleared at home first", () => {
		const { id } = pointAt(looks, page, pointer);
		clearLook(looks, id);

		expect(take(seen(id)), "the word for a look gone").toBe(true);
		expect(stateOf(id)).toBe("cleared");
		expect(said).toEqual([]);
		expect(told).toEqual([]);
	});

	it("opens the look for the session on its quest now", () => {
		const { id } = pointAt(looks, page, pointer);

		expect(
			take(seen(id), { session: "s2", quest: "Q1" }),
			"the word taken",
		).toBe(true);
		expect(stateOf(id)).toBe("opened");
	});

	it("holds the word to the showing it names", () => {
		pointAt(looks, page, pointer);
		const { id } = pointAt(looks, page, pointer);

		expect(take(seen(id, 1)), "an older showing's word").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(told).toEqual([[LOOK_SHOWN_AGAIN, ANSWER_SHOWN_AGAIN]]);

		expect(take(seen(id, 2)), "this showing's word").toBe(true);
		expect(stateOf(id)).toBe("opened");
	});

	// A look pointed at again keeps its id and may show something else:
	// a word that names no showing says nothing of which one he saw.
	it("takes no word that names no showing of a look that counts them", () => {
		const { id } = pointAt(looks, page, pointer);

		expect(take(unnamed(id)), "a word naming none").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(said).toEqual([]);
		expect(told).toEqual([[LOOK_SEEN_UNNAMED, ANSWER_SEEN_UNNAMED]]);
	});

	it("opens no look that offers choices", () => {
		const { id } = pointAt(
			looks,
			{ ...page, ask: "Say which.", choices: ["Keep It", "Roll It Back"] },
			pointer,
		);

		expect(take(seen(id)), "no choice of its own").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(said).toEqual([]);
		expect(told).toEqual([[LOOK_SEEN_WANTS_MORE, ANSWER_SEEN_WANTS_MORE]]);
	});

	it("opens no look that takes his own words", () => {
		const { id } = pointAt(
			looks,
			{
				...page,
				happened: "The list is live.",
				matters: "It reads as you asked.",
				act: "Say How It Reads",
				words: true,
			},
			pointer,
		);

		expect(take(seen(id)), "it waits for his words").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(said).toEqual([]);
		expect(told).toEqual([[LOOK_SEEN_WANTS_MORE, ANSWER_SEEN_WANTS_MORE]]);
	});

	it("opens no look of another session on another quest", () => {
		const { id } = pointAt(looks, page, {
			session: "s9",
			address: "ZZZZZZ",
			quest: "Q9",
		});

		expect(take(seen(id)), "not this session's").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(told).toEqual([[LOOK_GONE, undefined]]);
	});
});
