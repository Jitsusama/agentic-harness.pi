/**
 * A want that only shows the person something, among a session's other
 * wants: a launcher lists it among their looks and its session as
 * wanting nothing, so it waits beneath whatever asks.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	answerWant,
	createWants,
	forgetWants,
	type GivenAnswer,
	onlyShows,
	onWants,
	SEEN,
	type WantEvent,
	wantId,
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
	vi.useRealTimers();
	forgetWants();
});

// A launcher lists a want whose one choice is that it was seen among
// the person's looks, and its session as wanting nothing, so such a
// look raised over a gate hid the gate from him (8 December).
describe("an ask that only shows something", () => {
	const shows = (take: (given: GivenAnswer) => void = () => {}) => ({
		choices: [{ value: SEEN, label: "Just See" }],
		take,
	});
	const gate = {
		choices: [{ value: "allow", label: "Allow" }],
		take: () => {},
	};

	it("is told from an ask by its one choice, that it was seen, taking no words", () => {
		expect(onlyShows("approval", shows()), "seen alone").toBe(true);
		expect(
			onlyShows("approval", { ...shows(), allowOther: true }),
			"his words",
		).toBe(false);
		expect(onlyShows("approval", gate), "a choice of its own").toBe(false);
		expect(
			onlyShows("approval", {
				choices: [...shows().choices, ...gate.choices],
			}),
			"seen among others",
		).toBe(false);
		expect(onlyShows("approval", undefined), "no ask").toBe(false);
	});

	// A launcher reads only an approval so (council 000047, C): the
	// ask tool's values are the model's, and one that reads `seen`
	// makes its question no look.
	it("is an approval alone, so a question offering only that stands as an ask", () => {
		const { heard, wants } = bound();
		expect(onlyShows("question", shows()), "a question").toBe(false);
		wants.raise("question", "Which launcher?", AT, gate);

		wants.raise("question", "Did you see it?", LATER, shows());

		expect(heard.at(-1)).toMatchObject({
			kind: "question",
			said: "Did you see it?",
		});
	});

	// Council 000047, A: a look raised beneath was told to its
	// session as on the person's list.
	it("tells its raiser whether it is what the want says now", () => {
		const { wants } = bound();
		const lowerGate = wants.raise("approval", "Send the draft?", AT, gate);
		const lowerLook = wants.raise("approval", "Look: the page", LATER, shows());

		expect(wants.saidNow?.(lowerGate), "the gate").toBe(true);
		expect(wants.saidNow?.(lowerLook), "the look beneath it").toBe(false);
		lowerGate();
		expect(wants.saidNow?.(lowerLook), "the look, the gate lowered").toBe(true);
		expect(wants.saidNow?.(lowerGate), "a raising lowered").toBe(false);
	});

	it("keeps three in order: the look, a mark over it, the ask on top", () => {
		const { heard, wants } = bound();
		wants.raise("approval", "Look: the page", AT, shows());
		const lowerGate = wants.raise("approval", "Send the draft?", LATER, gate);

		const lowerMark = wants.raiseBeneath?.("approval", "Refusing here");

		expect(heard.at(-1), "the ask stays said").toMatchObject({
			said: "Send the draft?",
		});
		lowerGate();
		expect(heard.at(-1), "then the mark").toMatchObject({
			said: "Refusing here",
		});
		lowerMark?.();
		expect(heard.at(-1), "then the look").toMatchObject({
			said: "Look: the page",
		});
	});

	it("stands beneath a mark raised before it, and is said once that is lowered", () => {
		const { heard, wants } = bound();
		const lowerMark = wants.raiseBeneath?.("approval", "Refusing here");
		const said = heard.length;

		const lowerLook = wants.raise("approval", "Look: the page", LATER, shows());

		expect(heard.length, "nothing new said").toBe(said);
		expect(wants.saidNow?.(lowerLook), "the look waits").toBe(false);
		lowerMark?.();
		expect(heard.at(-1)).toMatchObject({ said: "Look: the page" });
	});

	it("stands beneath an ask raised before it, which keeps its line and choices", () => {
		const { heard, wants } = bound();
		wants.raise("approval", "Send the draft?", AT, gate);
		const said = heard.length;

		wants.raise("approval", "Look: the page", LATER, shows());

		expect(heard.length, "nothing new said").toBe(said);
		expect(
			answerWant(wantId("approval", AT.toISOString()), { value: SEEN }, wants),
			"the gate offers no such answer",
		).toBe(false);
	});

	it("is said once the ask above it is lowered, and answers then", () => {
		const { heard, wants } = bound();
		const seen: GivenAnswer[] = [];
		const lowerGate = wants.raise("approval", "Send the draft?", AT, gate);
		wants.raise(
			"approval",
			"Look: the page",
			LATER,
			shows((given) => seen.push(given)),
		);

		lowerGate();

		expect(heard.at(-1)).toEqual({
			kind: "approval",
			since: AT.toISOString(),
			said: "Look: the page",
			ask: { choices: [{ value: SEEN, label: "Just See" }], raised: 2 },
		});
		expect(
			answerWant(wantId("approval", AT.toISOString()), { value: SEEN }, wants),
			"the look",
		).toBe(true);
		expect(seen).toEqual([{ value: SEEN }]);
	});

	it("stands beneath a mark raised beneath, which says the session waits", () => {
		const { heard, wants } = bound();
		wants.raise("approval", "Look: the page", AT, shows());

		const lowerMark = wants.raiseBeneath?.("approval", "Refusing here");

		expect(heard.at(-1), "the mark covers the look").toEqual({
			kind: "approval",
			since: AT.toISOString(),
			said: "Refusing here",
		});
		lowerMark?.();
		expect(heard.at(-1), "the look again").toMatchObject({
			said: "Look: the page",
		});
	});

	it("says the newer of two that only show", () => {
		const { heard, wants } = bound();
		wants.raise("approval", "Look: the page", AT, shows());

		const lowerNewer = wants.raise(
			"approval",
			"Look: the chart",
			LATER,
			shows(),
		);

		expect(heard.at(-1)).toMatchObject({ said: "Look: the chart" });
		lowerNewer();
		expect(heard.at(-1)).toMatchObject({ said: "Look: the page" });
	});

	it("is covered by an ask raised after it", () => {
		const { heard, wants } = bound();
		wants.raise("approval", "Look: the page", AT, shows());

		wants.raise("approval", "Send the draft?", LATER, gate);

		expect(heard.at(-1)).toMatchObject({
			said: "Send the draft?",
			ask: { choices: [{ value: "allow", label: "Allow" }] },
		});
	});
});
