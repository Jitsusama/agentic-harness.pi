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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answerLookSteered } from "../../../extensions/mesh-workflow/steer.ts";
import {
	leaveSeenLooks,
	looksIn,
	type Pointing,
	pointAt,
} from "../../../lib/mesh/looks/looks.ts";
import type { Steer } from "../../../lib/mesh/steer.ts";

describe("a word from away that he saw a look", () => {
	let looks: string;
	let said: string[];
	let told: string[];
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-seen-"));
		said = [];
		told = [];
	});
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

	const pointer = { session: "s1", address: "AAAAAA", quest: "Q1" };
	const page: Pointing = {
		kind: "page",
		target: "https://example.com/tour",
		title: "The tour of the new list",
		why: "The list is live and reads as you asked.",
		ask: "",
	};

	const seen = (look: string, raised?: number): Steer => ({
		text: "",
		act: "answer",
		from: "joel",
		look,
		given: { value: "seen" },
		...(raised === undefined ? {} : { raised }),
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
			(text) => told.push(text),
		);

	const stateOf = (id: string) =>
		looksIn(looks).find((one) => one.id === id)?.state;

	it("opens a look that asks nothing back, and tells the agent nothing", () => {
		const { id } = pointAt(looks, page, pointer);

		expect(take(seen(id)), "the word taken").toBe(true);

		expect(stateOf(id)).toBe("opened");
		expect(said).toEqual([]);
		expect(told).toEqual([]);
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
		const { id } = pointAt(looks, page, pointer);
		take(seen(id));
		const opened = looksIn(looks).find((one) => one.id === id)?.openedAt;

		expect(take(seen(id)), "the second word taken").toBe(true);
		expect(looksIn(looks).find((one) => one.id === id)?.openedAt).toBe(opened);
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
		expect(told).toHaveLength(1);

		expect(take(seen(id, 2)), "this showing's word").toBe(true);
		expect(stateOf(id)).toBe("opened");
	});

	it("opens no look that offers choices", () => {
		const { id } = pointAt(
			looks,
			{ ...page, ask: "Say which.", choices: ["Keep It", "Roll It Back"] },
			pointer,
		);

		expect(take(seen(id)), "no choice of its own").toBe(false);
		expect(stateOf(id)).toBe("waiting");
		expect(told).toHaveLength(1);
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
	});

	it("opens no look of another session on another quest", () => {
		const { id } = pointAt(looks, page, {
			session: "s9",
			address: "ZZZZZZ",
			quest: "Q9",
		});

		expect(take(seen(id)), "not this session's").toBe(false);
		expect(stateOf(id)).toBe("waiting");
	});
});
