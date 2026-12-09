/**
 * An answer to a look that names the showing it read: taken only while
 * the look's record still says that showing. A look pointed at again
 * keeps its id, so without it a pick made on the first showing, coming
 * late, answered whatever the second asked.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	answerLookSteered,
	LOOK_SHOWN_AGAIN,
} from "../../../extensions/mesh-workflow/steer.ts";
import { NO_RAISING } from "../../../lib/internal/session/wants.ts";
import {
	looksIn,
	type Pointing,
	pointAt,
	withdrawLook,
} from "../../../lib/mesh/looks/looks.ts";
import type { Steer } from "../../../lib/mesh/steer.ts";

describe("an answer naming the showing of a look it read", () => {
	let looks: string;
	let said: string[];
	let told: string[];
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-shown-"));
		said = [];
		told = [];
	});
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

	const pointer = { session: "s1", address: "AAAAAA", quest: "Q1" };
	const draft = (ask: string, choices: string[]): Pointing => ({
		kind: "page",
		target: "https://example.com/draft",
		title: "The reply to Sam",
		why: "A reply is drafted for the thread you asked about.",
		ask,
		choices,
	});

	/** A look shown once to ask one thing, then again to ask another. */
	function shownTwice(): string {
		pointAt(looks, draft("Say whether to send it.", ["Yes", "No"]), pointer);
		return pointAt(
			looks,
			draft("Say whether to throw it away.", ["Yes", "No"]),
			pointer,
		).id;
	}

	const answer = (look: string, value: string, raised?: number): Steer => ({
		text: "",
		act: "answer",
		from: "joel",
		look,
		given: { value },
		...(raised === undefined ? {} : { raised }),
		file: "f",
	});

	const take = (steer: Steer): boolean =>
		answerLookSteered(
			steer,
			looks,
			{ session: "s1", quest: "Q1" },
			(text) => said.push(text),
			(text) => told.push(text),
		);

	it("is taken where the look still says that showing", () => {
		const id = shownTwice();

		expect(take(answer(id, "Yes", 2)), "the answer taken").toBe(true);
		expect(looksIn(looks)[0]).toMatchObject({
			state: "resolved",
			answer: "Yes",
		});
		expect(said).toHaveLength(1);
		expect(told).toEqual([]);
	});

	it("answers nothing where the look was shown again since, and says so", () => {
		const id = shownTwice();

		expect(take(answer(id, "Yes", 1)), "the answer taken").toBe(false);
		expect(looksIn(looks)[0], "the look still waits").toMatchObject({
			state: "waiting",
			raised: 2,
		});
		expect(looksIn(looks)[0]?.answer, "nothing kept").toBeUndefined();
		expect(said, "the agent hears nothing").toEqual([]);
		expect(told).toEqual([LOOK_SHOWN_AGAIN]);
	});

	it("answers nothing where what it names is no count", () => {
		const id = shownTwice();

		expect(take(answer(id, "Yes", NO_RAISING)), "the answer taken").toBe(false);
		expect(looksIn(looks)[0]?.state).toBe("waiting");
		expect(told).toEqual([LOOK_SHOWN_AGAIN]);
	});

	it("is taken as before where it names no showing", () => {
		const id = shownTwice();

		expect(take(answer(id, "No")), "the answer taken").toBe(true);
		expect(looksIn(looks)[0]?.answer).toBe("No");
	});

	it("keeps no late pick made on an earlier showing of a look since taken back", () => {
		const id = shownTwice();
		withdrawLook(looks, pointer, "page", "https://example.com/draft");

		expect(take(answer(id, "Yes", 1)), "the answer taken").toBe(false);
		expect(looksIn(looks)[0]?.answer, "nothing kept").toBeUndefined();
		expect(said, "the agent hears nothing").toEqual([]);
		expect(told).toEqual([LOOK_SHOWN_AGAIN]);
	});

	it("keeps a late pick made on the showing that was taken back", () => {
		const id = shownTwice();
		withdrawLook(looks, pointer, "page", "https://example.com/draft");

		expect(take(answer(id, "Yes", 2)), "the answer taken").toBe(true);
		expect(looksIn(looks)[0]?.answer).toBe("Yes");
	});
});
