/**
 * Which showing a look is: a count its record keeps, one more at every
 * pointing, so an answer that names the showing it read is never taken
 * by a later one. A look keeps its id and its place when pointed at
 * again, so nothing else on the record tells two showings apart.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	answerLook,
	looksIn,
	type Pointing,
	pointAt,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";

describe("the showing a look's record names", () => {
	let looks: string;
	beforeEach(() => {
		looks = mkdtempSync(join(tmpdir(), "looks-raised-"));
	});
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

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
