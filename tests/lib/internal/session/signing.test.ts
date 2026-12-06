/**
 * What a session signs with, asked over the bus: the answer a listener
 * gives before the ask returns, and nothing where none answers.
 */
import { describe, expect, it } from "vitest";
import {
	askSigning,
	isSigningAsk,
	SIGNING_ASK,
} from "../../../../lib/internal/session/signing.ts";

/** A bus whose one listener is `answer`. */
const busOf = (answer: (data: unknown) => void) => ({
	emit: (channel: string, data: unknown) => {
		if (channel === SIGNING_ASK) answer(data);
	},
});

describe("what a session signs with, asked over the bus", () => {
	it("is what a listener says for the session asked about", () => {
		const bus = busOf((data) => {
			if (isSigningAsk(data) && data.session === "session-1") {
				data.signs = "7M6JKG";
			}
		});

		expect(askSigning(bus, "session-1")).toBe("7M6JKG");
		expect(askSigning(bus, "session-2")).toBeUndefined();
	});

	it("is nothing where no bus is there, none answers or one says nothing", () => {
		expect(askSigning(undefined, "session-1")).toBeUndefined();
		expect(
			askSigning(
				busOf(() => {}),
				"session-1",
			),
		).toBeUndefined();
		const empty = busOf((data) => {
			if (isSigningAsk(data)) data.signs = "";
		});
		expect(askSigning(empty, "session-1")).toBeUndefined();
	});

	it("is nothing where the bus can't be said on", () => {
		const gone = {
			emit: () => {
				throw new Error("the bus was closed by a reload");
			},
		};

		expect(askSigning(gone, "session-1")).toBeUndefined();
	});

	it("takes only a payload that names a session for an ask", () => {
		expect(
			[{ session: "session-1" }, { session: 1 }, {}, null, "session-1"].map(
				isSigningAsk,
			),
		).toEqual([true, false, false, false, false]);
	});
});
