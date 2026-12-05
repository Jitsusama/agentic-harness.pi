/**
 * A session's strip said on the bus: heard whole each time, each line
 * held to its words and its time, and anything else left out.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	onStrip,
	SESSION_STRIP,
	type StripSaid,
	sayStrip,
} from "../../../../lib/internal/session/strip.ts";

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

const noon = Date.parse("2026-12-05T17:00:00.000Z");

const session = "the-session";

describe("a strip said on the bus", () => {
	it("is heard whole with its session, the lines that stand and no others", () => {
		const events = bus();
		const heard: StripSaid[] = [];
		onStrip(events, (said) => heard.push(said));

		sayStrip(events, session, {
			landed: { text: "the fence fix", at: noon },
			now: { text: "the strip", at: noon + 60_000 },
		});
		// A line taken away is heard as gone, and the last as none at all.
		sayStrip(events, session, {
			now: { text: "the strip", at: noon + 60_000 },
		});
		sayStrip(events, "another", {});

		expect(heard).toEqual([
			{
				session,
				strip: {
					landed: { text: "the fence fix", at: noon },
					now: { text: "the strip", at: noon + 60_000 },
				},
			},
			{ session, strip: { now: { text: "the strip", at: noon + 60_000 } } },
			{ session: "another", strip: {} },
		]);
	});

	it("leaves out a line that is no line, and hears nothing that is no strip", () => {
		const events = bus();
		const heard: StripSaid[] = [];
		onStrip(events, (said) => heard.push(said));
		const says = (strip: unknown) =>
			events.emit(SESSION_STRIP, { session, strip });

		says({
			landed: "the fence fix",
			now: { text: "the strip", at: "noon" },
			waitingOn: { text: "a check run", at: noon, by: "somebody" },
			later: { text: "no line of the strip", at: noon },
		});
		says({ now: { text: 7, at: noon } });
		says({ now: { text: "the strip", at: Number.NaN } });
		says("the strip");
		says(undefined);
		events.emit(SESSION_STRIP, "the strip");
		events.emit(SESSION_STRIP, undefined);

		expect(heard.map((said) => said.strip)).toEqual([
			{ waitingOn: { text: "a check run", at: noon } },
			{},
			{},
		]);
	});

	it("hears nothing of a strip that names no session", () => {
		const events = bus();
		const heard: StripSaid[] = [];
		onStrip(events, (said) => heard.push(said));
		const strip = { now: { text: "the strip", at: noon } };

		events.emit(SESSION_STRIP, strip);
		events.emit(SESSION_STRIP, { strip });
		events.emit(SESSION_STRIP, { session: 7, strip });

		expect(heard).toEqual([]);
	});

	it("stops hearing once disposed, and says nothing where there is no bus", () => {
		const events = bus();
		const heard: StripSaid[] = [];
		const stop = onStrip(events, (said) => heard.push(said));

		stop();
		sayStrip(events, session, { now: { text: "the strip", at: noon } });
		sayStrip(undefined, session, { now: { text: "the strip", at: noon } });

		expect(heard).toEqual([]);
	});
});
