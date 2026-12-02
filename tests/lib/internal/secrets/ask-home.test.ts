/**
 * A secret ask sent home goes as a want whose whole ask is the body the
 * filing at home reads, unchanged on the way, and ends on the one line
 * that comes back, read as how the ask ended and nothing more.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	askHome,
	HOME_ASK_SAID,
	homeAnswerOf,
	homeAskBody,
} from "../../../../lib/internal/secrets/ask-home.ts";
import {
	type RoomAsk,
	roomAskOf,
} from "../../../../lib/internal/secrets/room-ask.ts";
import {
	ASKED_CHARS,
	createWants,
	HOME_ASK_WANT,
	onWants,
	type WantEvent,
	wantId,
} from "../../../../lib/internal/session/wants.ts";
import { wantFrom } from "../../../../lib/mesh/want.ts";

/** An ask a session makes, with `over` laid on it. */
function ask(over: Partial<RoomAsk> = {}): RoomAsk {
	return {
		item: "op://Work/Registry/token",
		argv: ["curl", "-H", "Authorization: Bearer $TOKEN", "https://example.com"],
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 2,
		...over,
	};
}

/** The body `asked` gives, failing the case where it gives none. */
function bodyOf(asked: RoomAsk): string {
	const made = homeAskBody(asked);
	if ("refused" in made) throw new Error(`refused: ${made.refused}`);
	return made.body;
}

/** Wants bound to a bus, and everything said on it. */
function bound() {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	return { heard, wants };
}

/** The id of the one want said so far, failing the case where none stands. */
function standingId(heard: readonly WantEvent[]): string {
	const [first] = heard;
	if (first === undefined || first.said === null) {
		throw new Error("no want was said");
	}
	return wantId(first.kind, first.since);
}

afterEach(() => {
	vi.useRealTimers();
});

describe("the body an ask sent home carries", () => {
	it("is read at home as the ask that was made", () => {
		expect(roomAskOf(bodyOf(ask()))).toEqual(ask());
	});

	it("is plain ASCII whatever the ask's words hold, and still reads as them", () => {
		const asked = ask({
			why: "Pour lire la liste du registre, s\u2019il te pla\u00eet.",
		});
		const body = bodyOf(asked);

		expect(body, "a character past ASCII went as itself").toMatch(
			/^[\x20-\x7e]+$/,
		);
		expect(roomAskOf(body)).toEqual(asked);
	});

	it("reaches the other machine's presence as it was said", () => {
		const asked = ask();
		const body = bodyOf(asked);
		const { heard, wants } = bound();
		void askHome(body, wants, new AbortController().signal, 60_000);

		const read = wantFrom(JSON.parse(JSON.stringify(heard[0])));

		expect(read?.kind).toBe(HOME_ASK_WANT);
		expect(read?.asked).toBe(body);
		expect(
			read?.said,
			"its line, which agents elsewhere list, says the kind alone",
		).toBe("A secret ask sent to Joel's own machine");
	});

	it("is refused when it runs past what a want's whole ask may hold", () => {
		const made = homeAskBody(ask({ argv: ["echo", "x".repeat(ASKED_CHARS)] }));

		expect(made).toEqual({
			refused: expect.stringContaining(
				`past the ${ASKED_CHARS} an ask sent to Joel's own machine may hold`,
			),
		});
	});

	it("is refused when its words hold what reads as a credential, which the scrub would change on the way", () => {
		const key = `AKIA${"ABCDEFGH".repeat(2)}`;
		const made = homeAskBody(ask({ argv: ["aws-get", key] }));

		expect(made).toEqual({
			refused: expect.stringContaining("reads as a credential"),
		});
	});
});

describe("the line that comes back from home", () => {
	it("is read as how the ask ended, and nothing more than its fields", () => {
		const line = JSON.stringify({
			state: "ran",
			exit: 0,
			output: "TOKEN ****",
			cut: false,
			why: "",
			value: "never read",
		});

		expect(homeAnswerOf(line)).toEqual({
			state: "ran",
			exit: 0,
			output: "TOKEN ****",
			cut: false,
			why: "",
		});
	});

	it("keeps an exit of null, as a command stopped at its limit has", () => {
		expect(
			homeAnswerOf(JSON.stringify({ state: "ran", exit: null, why: "" })),
		).toEqual({ state: "ran", exit: null, why: "" });
	});

	it("reads the node's word that it couldn't file the ask", () => {
		expect(
			homeAnswerOf(
				JSON.stringify({ state: "unasked", why: "the command didn't start" }),
			),
		).toEqual({ state: "unasked", why: "the command didn't start" });
	});

	it.each([
		["words that aren't JSON", "Joel said yes"],
		["a list", "[]"],
		["a state nobody names", JSON.stringify({ state: "approved", why: "" })],
		["no why", JSON.stringify({ state: "ran", exit: 0 })],
	])("is no answer when it is %s", (_what, line) => {
		expect(homeAnswerOf(line)).toBeUndefined();
	});
});

describe("an ask sent home", () => {
	it("stands as a want taking words alone, ends on the line that answers it, and is lowered", async () => {
		const asked = ask();
		const { heard, wants } = bound();
		const waited = askHome(
			bodyOf(asked),
			wants,
			new AbortController().signal,
			60_000,
		);

		expect(heard[0]).toMatchObject({
			kind: HOME_ASK_WANT,
			said: HOME_ASK_SAID,
			ask: { choices: [], allowOther: true },
		});
		const took = wants.answer?.(standingId(heard), {
			other: JSON.stringify({ state: "refused", why: "refused by Joel" }),
		});

		expect(took, "the want took no answer in words").toBe(true);
		expect(await waited).toEqual({
			kind: "answered",
			answer: { state: "refused", why: "refused by Joel" },
		});
		expect(heard.at(-1)).toEqual({ kind: HOME_ASK_WANT, said: null });
	});

	it("ends garbled on a line that is no answer, rather than waiting past it", async () => {
		const asked = ask();
		const { heard, wants } = bound();
		const waited = askHome(
			bodyOf(asked),
			wants,
			new AbortController().signal,
			60_000,
		);
		wants.answer?.(standingId(heard), { other: "yes, go ahead" });

		expect(await waited).toEqual({ kind: "garbled" });
		expect(heard.at(-1)).toEqual({ kind: HOME_ASK_WANT, said: null });
	});

	it("is lowered when it is stopped, which takes the ask back at home", async () => {
		const asked = ask();
		const { heard, wants } = bound();
		const stop = new AbortController();
		const waited = askHome(bodyOf(asked), wants, stop.signal, 60_000);
		stop.abort();

		expect(await waited).toEqual({ kind: "stopped" });
		expect(heard.at(-1)).toEqual({ kind: HOME_ASK_WANT, said: null });
	});

	it("says nothing at all when it is stopped before it is asked", async () => {
		const { heard, wants } = bound();
		const stop = new AbortController();
		stop.abort();

		const waited = await askHome("{}", wants, stop.signal, 60_000);

		expect(waited).toEqual({ kind: "stopped" });
		expect(heard, "a want was said").toEqual([]);
	});

	it("ends unanswered and is lowered once nobody at home has answered in time", async () => {
		vi.useFakeTimers();
		const asked = ask();
		const { heard, wants } = bound();
		const waited = askHome(
			bodyOf(asked),
			wants,
			new AbortController().signal,
			60_000,
		);
		vi.advanceTimersByTime(60_000);

		expect(await waited).toEqual({ kind: "unanswered" });
		expect(heard.at(-1)).toEqual({ kind: HOME_ASK_WANT, said: null });
	});
});
