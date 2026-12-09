/**
 * Which raising of its want an ask is: the count each ask says, and
 * that an answer naming one is taken only while the want says it.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	answerWant,
	askFrom,
	createWants,
	forgetWants,
	type GivenAnswer,
	onWants,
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
	// Counting from nothing, so a case can say a raising by its number.
	const wants = createWants(0);
	wants.bind(bus);
	return { bus, heard, wants };
}

afterEach(() => {
	vi.useRealTimers();
	forgetWants();
});

describe("the raising an ask says", () => {
	// An answer is read off one ask and sent a moment later: an ask raised
	// over it meanwhile, offering the same value, took it as its own.
	it("says which raising an ask is, and takes an answer naming one only while the want says it", () => {
		const { heard, wants } = bound();
		const send: GivenAnswer[] = [];
		const remove: GivenAnswer[] = [];
		const raisedNow = () => {
			const last = heard.at(-1);
			return last !== undefined && "ask" in last ? last.ask?.raised : undefined;
		};
		wants.raise("approval", "Send the draft?", AT, {
			choices: [{ value: "yes", label: "Yes" }],
			take: (given) => send.push(given),
		});
		const first = raisedNow();
		const lowerSecond = wants.raise("approval", "Remove the tree?", LATER, {
			choices: [{ value: "yes", label: "Yes" }],
			take: (given) => remove.push(given),
		});
		const second = raisedNow();
		const id = wantId("approval", AT.toISOString());
		const yes = { value: "yes" };

		expect(
			[typeof first, typeof second, first !== second],
			"each ask names a raising of its own",
		).toEqual(["number", "number", true]);
		expect(
			answerWant(id, yes, wants, first),
			"an answer to the ask beneath",
		).toBe(false);
		expect(answerWant(id, yes, wants, second), "one to the ask said").toBe(
			true,
		);
		lowerSecond();
		expect(raisedNow(), "the first is said again as itself").toBe(first);
		expect(answerWant(id, yes, wants, second), "one to the ask lowered").toBe(
			false,
		);
		expect(answerWant(id, yes, wants, first), "one to the ask now said").toBe(
			true,
		);
		expect(answerWant(id, yes, wants), "one naming none, as before").toBe(true);
		expect({ send, remove }, "what each panel took").toEqual({
			send: [yes, yes],
			remove: [yes],
		});
	});

	// Council 000065: a count kept by each want would give a third ask
	// the number of the second, once that was lowered.
	it("gives an ask raised once another was lowered a raising neither had", () => {
		const { heard, wants } = bound();
		const taken: GivenAnswer[] = [];
		const ask = () => ({
			choices: [{ value: "yes", label: "Yes" }],
			take: (given: GivenAnswer) => taken.push(given),
		});
		const raisedNow = () => {
			const last = heard.at(-1);
			return last !== undefined && "ask" in last ? last.ask?.raised : undefined;
		};
		const id = wantId("approval", AT.toISOString());
		wants.raise("approval", "Send the draft?", AT, ask());
		const first = raisedNow();
		const lowerSecond = wants.raise("approval", "Remove it?", LATER, ask());
		const second = raisedNow();
		lowerSecond();

		wants.raise("approval", "Push the branch?", LATER, ask());

		const third = raisedNow();
		expect(typeof third, "the third says a raising").toBe("number");
		expect([first, second], "one of its own").not.toContain(third);
		expect(
			answerWant(id, { value: "yes" }, wants, second),
			"an answer to the ask lowered",
		).toBe(false);
		expect(taken, "no panel took it").toEqual([]);
	});

	it("refuses an answer naming a raising of a want since ended and raised afresh", () => {
		const { heard, wants } = bound();
		const taken: GivenAnswer[] = [];
		const ask = () => ({
			choices: [{ value: "yes", label: "Yes" }],
			take: (given: GivenAnswer) => taken.push(given),
		});
		const id = wantId("approval", AT.toISOString());
		wants.raise("approval", "Send the draft?", AT, ask());
		const last = heard.at(-1);
		const first = last !== undefined && "ask" in last ? last.ask?.raised : 0;
		wants.end("approval");

		// The same kind at the same moment: the same id.
		wants.raise("approval", "Remove the tree?", AT, ask());

		expect(
			answerWant(id, { value: "yes" }, wants, first),
			"an answer to the want as it stood before it ended",
		).toBe(false);
		expect(taken, "the ask raised afresh took nothing").toEqual([]);
	});

	// Council 000065: a question kept through a park or a host's restart
	// is said again under its old id by wants made anew, whose count began
	// at one again, so an answer written before named an ask raised after.
	it("counts from when the wants were made, so wants made anew repeat no raising", () => {
		vi.useFakeTimers({ now: AT });
		const yes = { value: "yes" };
		const raisedBy = (wants: ReturnType<typeof createWants>) => {
			const bus = createEventBus();
			const heard: WantEvent[] = [];
			onWants(bus, (want) => heard.push(want));
			wants.bind(bus);
			const taken: GivenAnswer[] = [];
			wants.raise("question", "Keep the bar?", AT, {
				choices: [{ value: "yes", label: "Yes" }],
				take: (given) => taken.push(given),
			});
			const last = heard.at(-1);
			const raised =
				last !== undefined && "ask" in last ? last.ask?.raised : undefined;
			return { raised, taken };
		};
		const before = createWants();
		const first = raisedBy(before);
		vi.setSystemTime(LATER);

		const anew = createWants();
		const second = raisedBy(anew);

		expect(first.raised, "counted from its making").toBe(AT.getTime() + 1);
		expect(second.raised, "and from its own").toBe(LATER.getTime() + 1);
		expect(
			answerWant(wantId("question", AT.toISOString()), yes, anew, first.raised),
			"an answer written before the wants were made anew",
		).toBe(false);
		expect(second.taken, "the ask raised since took nothing").toEqual([]);
	});

	// Two raisings of one ask in the same words differ only by their
	// raising, and the want must still say which stands.
	it("says the raising beneath again where it differs from the one lowered by its raising alone", () => {
		const { heard, wants } = bound();
		const ask = {
			choices: [{ value: "yes", label: "Yes" }],
			take: () => {},
		};
		const raisedNow = () => {
			const last = heard.at(-1);
			return last !== undefined && "ask" in last ? last.ask?.raised : undefined;
		};
		wants.raise("approval", "Send the draft?", AT, ask);
		const first = raisedNow();
		const lowerSecond = wants.raise("approval", "Send the draft?", AT, ask);
		const said = heard.length;

		lowerSecond();

		expect(heard.length, "said again").toBe(said + 1);
		expect(raisedNow(), "as the raising beneath").toBe(first);
	});

	it("reads a raising from outside only where it is a count", () => {
		const read = (raised: unknown) => askFrom({ choices: [], raised });

		expect(read(3), "a count").toEqual({ choices: [], raised: 3 });
		for (const none of ["3", 0, -1, 1.5, null]) {
			expect(read(none), `no count: ${String(none)}`).toEqual({ choices: [] });
		}
	});
});
