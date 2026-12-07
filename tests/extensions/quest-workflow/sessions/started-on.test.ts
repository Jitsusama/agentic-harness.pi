import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	noteStartedOn,
	startedOn,
} from "../../../../extensions/quest-workflow/sessions/started-on.ts";

/** A context that is `session`'s. */
function ctxOf(session: string): ExtensionContext {
	return {
		sessionManager: { getSessionId: () => session },
	} as unknown as ExtensionContext;
}

afterEach(() => {
	delete (globalThis as Record<symbol, unknown>)[
		Symbol.for("pi:quest-started-on")
	];
});

describe("the quest a session was started on", () => {
	it("is the one its start named", () => {
		noteStartedOn(ctxOf("one"), "QEST-A");

		expect(startedOn(ctxOf("one"))).toBe("QEST-A");
	});

	it("is none before any start was read", () => {
		expect(startedOn(ctxOf("one"))).toBeUndefined();
	});

	it("is kept through a later start of the same session that names none, as a reload's does", () => {
		noteStartedOn(ctxOf("one"), "QEST-A");

		noteStartedOn(ctxOf("one"), undefined);

		expect(startedOn(ctxOf("one"))).toBe("QEST-A");
	});

	it("stays none for a session whose first start named none, whatever a later one names", () => {
		noteStartedOn(ctxOf("one"), undefined);

		noteStartedOn(ctxOf("one"), "QEST-B");

		expect(startedOn(ctxOf("one"))).toBeUndefined();
	});

	it("is not another session's that the same pi carries on", () => {
		noteStartedOn(ctxOf("one"), "QEST-A");

		expect(startedOn(ctxOf("two")), "before its own start").toBeUndefined();
		noteStartedOn(ctxOf("two"), undefined);
		expect(startedOn(ctxOf("two")), "after it").toBeUndefined();
		expect(
			startedOn(ctxOf("one")),
			"the first, which this pi no longer runs",
		).toBeUndefined();
	});
});
