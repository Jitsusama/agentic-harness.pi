/**
 * Which showing a look is: a count its record keeps, one more at every
 * pointing, so an answer that names the showing it read is never taken
 * by a later one. A look keeps its id and its place when pointed at
 * again, so nothing else on the record tells two showings apart.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	answerLateLook,
	answerLook,
	looksIn,
	type Pointing,
	pointAt,
	stillAsListed,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";

describe("the showing a look's record names", () => {
	let looks: string;
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-raised-"));
	});
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

	const AT = new Date("2026-12-09T12:00:00Z");
	const pointer = { session: "s1", address: "AAAAAA", quest: "Q1" };
	const draft = (ask: string): Pointing => ({
		kind: "page",
		target: "https://example.com/draft",
		title: "The reply to Sam",
		why: "A reply is drafted for the thread you asked about.",
		ask,
		choices: ["Posted", "Not yet"],
	});

	it("is the first where a thing is pointed at for the first time", () => {
		const look = pointAt(looks, draft("Say whether you posted it."), pointer);

		expect(look.raised).toBe(1);
		expect(looksIn(looks)[0]?.raised, "as its file says it").toBe(1);
	});

	it("is one more where the same thing is pointed at again, its id kept", () => {
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		const second = pointAt(looks, draft("Say whether it went."), pointer);

		expect(second.id, "the same look, in its place").toBe(first.id);
		expect(second.raised).toBe(2);
	});

	it("goes on from a look that was answered or taken back", () => {
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		answerLook(looks, first.id, { value: "Posted" });
		const second = pointAt(looks, draft("Say whether it went."), pointer);
		withdrawLook(looks, pointer, "page", "https://example.com/draft");
		const third = pointAt(looks, draft("Say whether it stays."), pointer);

		expect([second.id, third.id], "the id is the thing's").toEqual([
			first.id,
			first.id,
		]);
		expect([second.raised, third.raised]).toEqual([2, 3]);
	});

	/** Have look `id`'s file say `raised`, or none where it is left out. */
	function fileSays(id: string, raised?: unknown): void {
		const file = join(looks, `${id}.json`);
		const { raised: _dropped, ...rest } = JSON.parse(
			readFileSync(file, "utf8"),
		) as Record<string, unknown>;
		writeFileSync(
			file,
			JSON.stringify(raised === undefined ? rest : { ...rest, raised }),
		);
	}

	it("starts at one over a look kept before looks counted", () => {
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		fileSays(first.id);

		const before = looksIn(looks)[0]?.raised;
		const second = pointAt(looks, draft("Say whether it went."), pointer);

		expect(before, "a look that says no showing").toBeUndefined();
		expect(second.raised).toBe(1);
	});

	it.each([
		["nought", 0],
		["under nought", -1],
		["a part of one", 2.5],
		["a count in words", "3"],
		["past what a number holds whole", 2 ** 60],
		["no count at all", { count: 2 }],
	])(
		"reads a file saying %s as saying no showing, and starts at one over it",
		(_, held) => {
			// Any session can write a file there, and a rollback or another
			// writer may leave one: added to as it stood, it was carried on
			// as a showing no answer could name.
			const first = pointAt(
				looks,
				draft("Say whether you posted it."),
				pointer,
			);
			fileSays(first.id, held);

			const before = looksIn(looks)[0];
			const second = pointAt(looks, draft("Say whether it went."), pointer);

			expect(before?.id, "the look is still read").toBe(first.id);
			expect(before?.raised, "what it says of its showing").toBeUndefined();
			expect(second.raised).toBe(1);
		},
	);

	it("takes an answer naming a showing only while its file still says it", () => {
		// The read that checks and the read that takes are two, so a
		// pointing landing between them got the pick made on the last.
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		pointAt(looks, draft("Say whether it went."), pointer);

		const stale = answerLook(looks, first.id, { value: "Posted" }, AT, 1);
		const still = looksIn(looks)[0]?.state;
		const current = answerLook(looks, first.id, { value: "Posted" }, AT, 2);

		expect(stale, "a pick on the first showing").toBeUndefined();
		expect(still, "the look after it").toBe("waiting");
		expect(current?.answer, "a pick on the second").toBe("Posted");
	});

	it("keeps a late pick naming a showing only where its file says it", () => {
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		pointAt(looks, draft("Say whether it went."), pointer);
		withdrawLook(looks, pointer, "page", "https://example.com/draft");

		const stale = answerLateLook(looks, first.id, { value: "Posted" }, AT, 1);
		const current = answerLateLook(looks, first.id, { value: "Posted" }, AT, 2);

		expect(stale, "a pick on the first showing").toBeUndefined();
		expect(current?.answer, "a pick on the second").toBe("Posted");
	});

	it("counts a look shown again since it was listed as no longer the one listed", () => {
		const first = pointAt(looks, draft("Say whether you posted it."), pointer);
		const second = pointAt(looks, draft("Say whether it went."), pointer);

		expect(
			stillAsListed(second, first),
			"a look pointed at between a read and its write",
		).toBe(false);
		expect(stillAsListed(second, second), "the same showing").toBe(true);
	});

	it("counts each thing by itself", () => {
		pointAt(looks, draft("Say whether you posted it."), pointer);
		pointAt(looks, draft("Say whether it went."), pointer);
		const other = pointAt(
			looks,
			{ ...draft("Say whether to send it."), target: "https://example.com/b" },
			pointer,
		);

		expect(other.raised).toBe(1);
	});
});
