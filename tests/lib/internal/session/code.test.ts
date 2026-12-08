/**
 * What code a session runs, said on the bus: heard with its session
 * and held to its shape, and anything else left out.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	type CodeSaid,
	onCode,
	SESSION_CODE,
	sayCode,
} from "../../../../lib/internal/session/code.ts";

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

const noon = Date.parse("2026-12-07T17:00:00.000Z");

const session = "the-session";

describe("what code a session runs, said on the bus", () => {
	it("is heard with when its runtime loaded, and without one that is no time", () => {
		const events = bus();
		const heard: CodeSaid[] = [];
		onCode(events, (said) => heard.push(said));

		sayCode(events, session, { runs: "aaaa", at: noon, loaded: noon - 5_000 });
		events.emit(SESSION_CODE, {
			session,
			code: { runs: "aaaa", at: noon, loaded: "noon" },
		});
		events.emit(SESSION_CODE, {
			session,
			code: { runs: "aaaa", at: noon, loaded: Number.NaN },
		});

		expect(heard).toEqual([
			{ session, code: { runs: "aaaa", at: noon, loaded: noon - 5_000 } },
			{ session, code: { runs: "aaaa", at: noon } },
			{ session, code: { runs: "aaaa", at: noon } },
		]);
	});

	it("is heard with its session, what it runs, whether it follows and why", () => {
		const events = bus();
		const heard: CodeSaid[] = [];
		onCode(events, (said) => heard.push(said));

		sayCode(events, session, { runs: "aaaa", at: noon });
		sayCode(events, session, { runs: "aaaa", follow: "following", at: noon });
		sayCode(events, "another", {
			runs: "bbbb",
			follow: "cannot",
			why: "its extension links moved",
			at: noon + 60_000,
		});

		expect(heard).toEqual([
			{ session, code: { runs: "aaaa", at: noon } },
			{ session, code: { runs: "aaaa", follow: "following", at: noon } },
			{
				session: "another",
				code: {
					runs: "bbbb",
					follow: "cannot",
					why: "its extension links moved",
					at: noon + 60_000,
				},
			},
		]);
	});

	it("leaves out a state that is none and a reason that is no words", () => {
		const events = bus();
		const heard: CodeSaid[] = [];
		onCode(events, (said) => heard.push(said));

		events.emit(SESSION_CODE, {
			session,
			code: { runs: "aaaa", follow: "sideways", why: 7, at: noon },
		});

		expect(heard).toEqual([{ session, code: { runs: "aaaa", at: noon } }]);
	});

	it("hears nothing that names no session, no code or no time", () => {
		const events = bus();
		const heard: CodeSaid[] = [];
		onCode(events, (said) => heard.push(said));

		events.emit(SESSION_CODE, { code: { runs: "aaaa", at: noon } });
		events.emit(SESSION_CODE, { session, code: { runs: "", at: noon } });
		events.emit(SESSION_CODE, { session, code: { runs: 7, at: noon } });
		events.emit(SESSION_CODE, { session, code: { runs: "aaaa" } });
		events.emit(SESSION_CODE, {
			session,
			code: { runs: "aaaa", at: Number.NaN },
		});
		events.emit(SESSION_CODE, { session, code: "aaaa" });
		events.emit(SESSION_CODE, "aaaa");

		expect(heard).toEqual([]);
	});

	it("is heard no more once its listener is taken away", () => {
		const events = bus();
		const heard: CodeSaid[] = [];
		const stop = onCode(events, (said) => heard.push(said));

		stop();
		sayCode(events, session, { runs: "aaaa", at: noon });

		expect(heard).toEqual([]);
	});
});
