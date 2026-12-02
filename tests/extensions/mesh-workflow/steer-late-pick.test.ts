/**
 * A pick from the launcher on a look that had left the person's list
 * before it came (WCJQSG's b49dc87a: 8PAZIP took a look back, his pick
 * came 25 minutes later, and only a screen notice said so): the agent
 * hears it once, held to what the look takes, with how it left.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	answerLookSteered,
	LOOK_GONE,
	leftHow,
} from "../../../extensions/mesh-workflow/steer.ts";
import {
	type LookResolution,
	looksIn,
	pointAt,
	withdrawLook,
} from "../../../lib/mesh/looks/looks.ts";
import type { Steer } from "../../../lib/mesh/steer.ts";

describe("a pick after its look left the list", () => {
	let looks: string;
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

	/** A look session `s1` on quest `Q1` put up, then took back. */
	function takenBack(): string {
		looks = mkdtempSync(join(tmpdir(), "looks-"));
		const { id } = pointAt(
			looks,
			{
				kind: "page",
				target: "https://example.com/draft",
				title: "The reply to Sam",
				why: "A reply is drafted for the thread you asked about.",
				ask: "Say whether you posted it.",
				choices: ["Posted", "Not yet"],
			},
			{ session: "s1", address: "85PKB2", quest: "Q1" },
		);
		withdrawLook(
			looks,
			{ session: "s1", address: "85PKB2", quest: "Q1" },
			"page",
			"https://example.com/draft",
		);
		return id;
	}

	const answer = (look: string, value: string): Steer => ({
		text: "",
		act: "answer",
		from: "joel",
		look,
		given: { value },
		file: "f",
	});

	it("is told to the agent once, and to no other quest", () => {
		const id = takenBack();
		const said: string[] = [];
		const told: string[] = [];

		// Council 000023, F1: another quest's pick comes first, so only
		// whose look it is can refuse it, not an answer already kept.
		const stranger = answerLookSteered(
			answer(id, "Posted"),
			looks,
			{ session: "s3", quest: "Q2" },
			(text) => said.push(text),
			(text) => told.push(text),
		);
		expect(stranger, "another quest's pick taken by nothing").toBe(false);
		expect(looksIn(looks)[0]?.answer, "nor kept").toBeUndefined();
		answerLookSteered(
			answer(id, "Posted"),
			looks,
			{ session: "s1" },
			(text) => said.push(text),
			(text) => told.push(text),
		);
		// Council 000004, A: a second pick, the opposite one, is no news.
		const again = answerLookSteered(
			answer(id, "Not yet"),
			looks,
			{ session: "s1" },
			(text) => said.push(text),
			(text) => told.push(text),
		);

		expect(said, "the agent hears the first, once").toEqual([
			expect.stringMatching(
				/Joel answered .*"The reply to Sam", after this session took it back, so nothing on their list took it\..*They picked: Posted\./,
			),
		]);
		expect(again, "the second taken by nothing").toBe(false);
		expect(told, "the window still says nothing was answered").toEqual([
			LOOK_GONE,
			LOOK_GONE,
			LOOK_GONE,
		]);
		expect(
			looksIn(looks)[0],
			"left as taken back, the pick kept",
		).toMatchObject({ how: "taken back", state: "resolved", answer: "Posted" });
	});

	// Council 000004, B: a late pick is held to what the look takes.
	it("tells late words a look of words takes, quoted and cut", () => {
		looks = mkdtempSync(join(tmpdir(), "looks-"));
		const { id } = pointAt(
			looks,
			{
				kind: "page",
				target: "https://example.com/name",
				title: "The bar's name",
				why: "",
				ask: "",
				happened: "The bar has no name yet.",
				matters: "Every window shows the name you give it.",
				act: "Name It",
				words: true,
			},
			{ session: "s1" },
		);
		withdrawLook(looks, { session: "s1" }, "page", "https://example.com/name");
		const words = `Tide "then" ${"y".repeat(1500)}`;
		const kept = words.slice(0, 1000);
		const said: string[] = [];

		answerLookSteered(
			{ ...answer(id, ""), given: { other: words } },
			looks,
			{ session: "s1" },
			(text) => said.push(text),
			() => undefined,
		);

		expect(looksIn(looks)[0], "kept cut, as his words").toMatchObject({
			how: "taken back",
			answer: kept,
			answeredInWords: true,
		});
		expect(said, "quoted, cut where the look cuts").toEqual([
			expect.stringContaining(
				`They answered in their own words: ${JSON.stringify(kept)}.`,
			),
		]);
	});

	it("tells no late words a look of choices never took", () => {
		const id = takenBack();
		const said: string[] = [];

		const taken = [
			{ ...answer(id, ""), given: { other: "x".repeat(5000) } },
			answer(id, "Never offered"),
		].map((steer) =>
			answerLookSteered(
				steer,
				looks,
				{ session: "s1" },
				(text) => said.push(text),
				() => undefined,
			),
		);

		expect(said, "nothing reached the agent").toEqual([]);
		expect(taken).toEqual([false, false]);
		expect(looksIn(looks)[0]?.answer, "nothing kept").toBeUndefined();
	});

	// Council 000004, C: each way a look leaves, said as what happened.
	it("says how the look left, in words the agent can read", () => {
		looks = mkdtempSync(join(tmpdir(), "looks-"));
		const hows: (LookResolution | undefined)[] = [
			"merged",
			"reviewed by jitsusama",
			"replaced",
			"seen",
			"its session ended",
			"cleared by you",
			undefined,
		];

		expect(hows.map(leftHow)).toEqual([
			"its change was merged",
			"jitsusama reviewed its change",
			"a newer look replaced it",
			"they had opened it",
			"the session that put it up ended",
			"they cleared it",
			"it left their list",
		]);
	});
});
