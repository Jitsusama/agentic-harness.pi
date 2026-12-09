/**
 * An answer to a look that names the showing it read: taken only while
 * the look's record still says that showing. A look pointed at again
 * keeps its id, so without it a pick made on the first showing, coming
 * late, answered whatever the second asked.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ANSWER_NOT_TAKEN,
	ANSWER_SHOWN_AGAIN,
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
	/** What each telling gave for the person's own list, where it did. */
	let listed: (string | undefined)[];
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-shown-"));
		said = [];
		told = [];
		listed = [];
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

	const take = (
		steer: Steer,
		answering = { session: "s1", quest: "Q1" },
	): boolean =>
		answerLookSteered(
			steer,
			looks,
			answering,
			(text) => said.push(text),
			(text, onHisList) => {
				told.push(text);
				listed.push(onHisList);
			},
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

	it("tells the agent what the showing it answered asked", () => {
		const id = shownTwice();

		take(answer(id, "Yes", 2));

		expect(said[0], "what the agent hears").toContain(
			"Say whether to throw it away.",
		);
		expect(said[0]).not.toContain("Say whether to send it.");
	});

	it("says for the person's list that the look was shown again and still waits", () => {
		// His list read "nothing here waits for it any more" of a look
		// that waited still, as it now reads.
		const id = shownTwice();

		take(answer(id, "Yes", 1));

		expect(ANSWER_SHOWN_AGAIN, "its own words").toMatch(/still waits/u);
		expect(ANSWER_SHOWN_AGAIN).not.toBe(ANSWER_NOT_TAKEN);
		expect(listed, "what his list is given").toEqual([ANSWER_SHOWN_AGAIN]);
	});

	it("gives the person's list no words of its own where the look is gone", () => {
		take(answer("0000000000000000", "Yes", 1));

		expect(listed, "what his list is given").toEqual([undefined]);
	});

	it("answers nothing where the look says no showing and the answer names one", () => {
		// A look kept before looks counted, or one a writer rewrote.
		const id = shownTwice();
		const file = join(looks, `${id}.json`);
		const { raised: _dropped, ...rest } = JSON.parse(
			readFileSync(file, "utf8"),
		) as Record<string, unknown>;
		writeFileSync(file, JSON.stringify(rest));

		expect(take(answer(id, "Yes", 2)), "the answer taken").toBe(false);
		expect(looksIn(looks)[0]?.state).toBe("waiting");
		expect(told).toEqual([LOOK_SHOWN_AGAIN]);
	});

	it("holds an answer to its showing for the session on the look's quest too", () => {
		const id = shownTwice();
		const onItsQuest = { session: "s2", quest: "Q1" };

		expect(take(answer(id, "Yes", 1), onItsQuest), "an earlier showing").toBe(
			false,
		);
		expect(take(answer(id, "Yes", 2), onItsQuest), "the one it says").toBe(
			true,
		);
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
