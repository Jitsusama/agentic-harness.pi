/**
 * A session's footer said on the bus: heard whole each time with its
 * session, each part held to its words and its rank, and anything
 * that is no footer not heard at all.
 */

import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
	type FooterSaid,
	onFooter,
	SESSION_FOOTER,
	sayFooter,
} from "../../../../lib/internal/session/footer.ts";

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

const session = "the-session";

describe("a footer said on the bus", () => {
	it("is heard whole with its session, each side's parts in order", () => {
		const events = bus();
		const heard: FooterSaid[] = [];
		onFooter(events, (said) => heard.push(said));

		sayFooter(events, session, {
			drawn: true,
			left: [
				{ text: "~/work", rank: 0 },
				{ text: "opus", rank: 110 },
			],
			right: [{ text: "main", rank: 80 }],
		});
		sayFooter(events, "another", { drawn: false, left: [], right: [] });

		expect(heard).toEqual([
			{
				session,
				footer: {
					drawn: true,
					left: [
						{ text: "~/work", rank: 0 },
						{ text: "opus", rank: 110 },
					],
					right: [{ text: "main", rank: 80 }],
				},
			},
			{ session: "another", footer: { drawn: false, left: [], right: [] } },
		]);
	});

	it("leaves out a part that is no part, and what a part says beside its words and rank", () => {
		const events = bus();
		const heard: FooterSaid[] = [];
		onFooter(events, (said) => heard.push(said));

		events.emit(SESSION_FOOTER, {
			session,
			footer: {
				drawn: true,
				left: [
					"~/work",
					{ text: "opus" },
					{ text: 7, rank: 1 },
					{ text: "high", rank: 160, role: "accent" },
				],
				right: [null, { rank: 3 }],
			},
		});

		expect(heard).toEqual([
			{
				session,
				footer: { drawn: true, left: [{ text: "high", rank: 160 }], right: [] },
			},
		]);
	});

	it("hears nothing that is no footer, or names no session", () => {
		const events = bus();
		const heard: FooterSaid[] = [];
		onFooter(events, (said) => heard.push(said));
		const footer = { drawn: true, left: [], right: [] };

		events.emit(SESSION_FOOTER, "~/work  opus");
		events.emit(SESSION_FOOTER, { footer });
		events.emit(SESSION_FOOTER, { session: 7, footer });
		events.emit(SESSION_FOOTER, { session, footer: "~/work" });
		events.emit(SESSION_FOOTER, { session, footer: { left: [], right: [] } });
		events.emit(SESSION_FOOTER, {
			session,
			footer: { drawn: "yes", left: [], right: [] },
		});
		events.emit(SESSION_FOOTER, { session, footer: { drawn: true, left: [] } });
		events.emit(SESSION_FOOTER, {
			session,
			footer: { drawn: true, left: "~/work", right: [] },
		});

		expect(heard).toEqual([]);
	});

	it("hears no more once its listener is taken away, and says nothing with no bus", () => {
		const events = bus();
		const heard: FooterSaid[] = [];
		const stop = onFooter(events, (said) => heard.push(said));
		const footer = { drawn: true, left: [], right: [] };

		sayFooter(events, session, footer);
		stop();
		sayFooter(events, session, footer);
		sayFooter(undefined, session, footer);

		expect(heard).toEqual([{ session, footer }]);
	});
});
