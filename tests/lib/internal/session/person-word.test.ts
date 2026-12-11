/**
 * The person's word said on the bus by the session they said it in:
 * heard with its session, and anything else left out.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	onPersonWord,
	type PersonWordSaid,
	SESSION_PERSON_WORD,
	sayPersonWord,
} from "../../../../lib/internal/session/person-word.ts";

/** A bus as pi's: emit and on, with a disposer. */
function bus() {
	const emitter = new EventEmitter();
	return {
		emit: (channel: string, data: unknown) => emitter.emit(channel, data),
		on: (channel: string, handler: (data: unknown) => void) => {
			emitter.on(channel, handler);
			return () => emitter.off(channel, handler);
		},
	};
}

const LEFT = "2026-12-11T08:00:00.000Z";

describe("the person's word said on the bus", () => {
	it("is heard with its session, each time it is said", () => {
		const events = bus();
		const heard: PersonWordSaid[] = [];
		onPersonWord(events, (said) => heard.push(said));

		sayPersonWord(events, "the-session", { mark: "away", since: LEFT });
		sayPersonWord(events, "the-session", { mark: "here", since: LEFT });

		expect(heard).toEqual([
			{ session: "the-session", word: { mark: "away", since: LEFT } },
			{ session: "the-session", word: { mark: "here", since: LEFT } },
		]);
	});

	it("hears nothing that names no session, no side or no time", () => {
		const events = bus();
		const heard: PersonWordSaid[] = [];
		onPersonWord(events, (said) => heard.push(said));

		events.emit(SESSION_PERSON_WORD, { word: { mark: "away", since: LEFT } });
		events.emit(SESSION_PERSON_WORD, {
			session: "s",
			word: { mark: "gone", since: LEFT },
		});
		events.emit(SESSION_PERSON_WORD, { session: "s", word: { mark: "away" } });
		events.emit(SESSION_PERSON_WORD, "away");

		expect(heard).toEqual([]);
	});

	it("hears no goal, which is the seat's own", () => {
		const events = bus();
		const heard: PersonWordSaid[] = [];
		onPersonWord(events, (said) => heard.push(said));

		events.emit(SESSION_PERSON_WORD, {
			session: "s",
			word: { mark: "away", since: LEFT, goal: "carry on" },
		});

		expect(heard).toEqual([
			{ session: "s", word: { mark: "away", since: LEFT } },
		]);
	});

	it("stops hearing once its listener is let go", () => {
		const events = bus();
		const heard: PersonWordSaid[] = [];
		const stop = onPersonWord(events, (said) => heard.push(said));

		stop();
		sayPersonWord(events, "the-session", { mark: "here", since: LEFT });

		expect(heard).toEqual([]);
	});
});
