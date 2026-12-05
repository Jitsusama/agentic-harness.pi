/**
 * A session's strip said on the bus: heard whole each time, each line
 * held to its words and its time, and anything else left out.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	onStrip,
	type SaidStrip,
	SESSION_STRIP,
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

describe("a strip said on the bus", () => {
	it("is heard whole, the lines that stand and no others", () => {
		const events = bus();
		const heard: SaidStrip[] = [];
		onStrip(events, (strip) => heard.push(strip));

		sayStrip(events, {
			landed: { text: "the fence fix", at: noon },
			now: { text: "the strip", at: noon + 60_000 },
		});
		// A line taken away is heard as gone, and the last as none at all.
		sayStrip(events, { now: { text: "the strip", at: noon + 60_000 } });
		sayStrip(events, {});

		expect(heard).toEqual([
			{
				landed: { text: "the fence fix", at: noon },
				now: { text: "the strip", at: noon + 60_000 },
			},
			{ now: { text: "the strip", at: noon + 60_000 } },
			{},
		]);
	});

	it("leaves out a line that is no line, and hears nothing that is no strip", () => {
		const events = bus();
		const heard: SaidStrip[] = [];
		onStrip(events, (strip) => heard.push(strip));

		events.emit(SESSION_STRIP, {
			landed: "the fence fix",
			now: { text: "the strip", at: "noon" },
			waitingOn: { text: "a check run", at: noon, by: "somebody" },
			later: { text: "no line of the strip", at: noon },
		});
		events.emit(SESSION_STRIP, { now: { text: 7, at: noon } });
		events.emit(SESSION_STRIP, { now: { text: "the strip", at: Number.NaN } });
		events.emit(SESSION_STRIP, "the strip");
		events.emit(SESSION_STRIP, undefined);

		expect(heard).toEqual([
			{ waitingOn: { text: "a check run", at: noon } },
			{},
			{},
		]);
	});

	it("stops hearing once disposed, and says nothing where there is no bus", () => {
		const events = bus();
		const heard: SaidStrip[] = [];
		const stop = onStrip(events, (strip) => heard.push(strip));

		stop();
		sayStrip(events, { now: { text: "the strip", at: noon } });
		sayStrip(undefined, { now: { text: "the strip", at: noon } });

		expect(heard).toEqual([]);
	});
});
