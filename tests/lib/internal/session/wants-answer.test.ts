/**
 * A want that is an answer to be read: a reply to a line the person
 * wrote, listed so they find it, which asks nothing. It says so, and an
 * ask over it is a want begun anew.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	createOwnWants,
	createWants,
	forgetWants,
	onWants,
	type WantEvent,
} from "../../../../lib/internal/session/wants.ts";

const AT = new Date("2026-10-22T08:00:00.000Z");
const LATER = new Date("2026-10-22T08:05:00.000Z");

/** A bus with wants bound to it, and everything said on it. */
function bound() {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants(0);
	wants.bind(bus);
	return { bus, heard, wants };
}

afterEach(() => {
	forgetWants();
});

// 11 December: a reply that answered a line the person typed, ended
// after they had left the session, was a want of kind question like any
// ask, and their bell rang three times in six minutes for one session.
describe("a want that is an answer to be read", () => {
	const ANSWER = "Answered you: the build is green.";

	it("says it is an answer, where an ask says no such thing", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", "Deploy tonight?", AT);
		own.settle("question");
		own.say("question", ANSWER, LATER, "All of it.", false, true);

		expect(heard[0]).not.toHaveProperty("answer");
		expect(heard.at(-1)).toMatchObject({ said: ANSWER, answer: true });
	});

	it("is said anew when only whether it is an answer changes", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", ANSWER, AT, undefined, false, true);
		own.say("question", ANSWER, LATER);

		expect(
			heard.map((want) => [want.said, "answer" in want && want.answer]),
		).toEqual([
			[ANSWER, true],
			[ANSWER, false],
		]);
	});

	// Its council: a panel asks on the session's wants themselves, and
	// an ask over an answer nobody read kept the answer's start, which
	// with its kind is all a launcher knows a want by.
	it("is begun anew by an ask raised over it", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", ANSWER, AT, undefined, false, true);
		wants.raise("question", "Deploy tonight?", LATER);

		expect(heard.at(-1)).toMatchObject({
			said: "Deploy tonight?",
			since: LATER.toISOString(),
		});
		expect(heard.at(-1)).not.toHaveProperty("answer");
	});

	it("is begun anew by its owner's ask in its place", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", ANSWER, AT, undefined, false, true);
		own.say("question", "Deploy tonight?", LATER);

		expect(heard.at(-1)).toMatchObject({
			said: "Deploy tonight?",
			since: LATER.toISOString(),
		});
		expect(heard.at(-1)).not.toHaveProperty("answer");
	});

	it("keeps its start under another answer in its place", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", ANSWER, AT, undefined, false, true);
		own.say("question", "Answered you: and red since.", LATER, "", false, true);

		expect(heard.at(-1)).toMatchObject({
			said: "Answered you: and red since.",
			since: AT.toISOString(),
			answer: true,
		});
	});

	it("is said again with its first start once the ask over it is lowered", () => {
		const { heard, wants } = bound();
		const own = createOwnWants(wants);

		own.say("question", ANSWER, AT, undefined, false, true);
		const lower = wants.raise("question", "Deploy tonight?", LATER);
		lower();

		expect(heard.at(-1)).toMatchObject({
			said: ANSWER,
			since: AT.toISOString(),
			answer: true,
		});
	});
});
