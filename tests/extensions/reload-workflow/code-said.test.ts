/**
 * A follower's teller says a session's code once for each state it
 * comes to: nothing for a session with no id, nothing once its
 * follower has stopped, the version alone where another follows for
 * the session, and again what it could not say.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { codeTeller } from "../../../extensions/reload-workflow/code-said.ts";
import { onCode } from "../../../lib/internal/session/code.ts";

const SESSION = "01a1ecbb-0000-7000-8000-0000000c0de2";

/** A bus, and each saying heard on it as `session|runs|follow|why`. */
function heard() {
	const events = createEventBus();
	const said: string[] = [];
	onCode(events, ({ session, code }) => {
		said.push(
			[session, code.runs, code.follow ?? "", code.why ?? ""].join("|"),
		);
	});
	return { events, said };
}

describe("a follower's teller", () => {
	it("says nothing of a session with no id, which has no presence to say it in", () => {
		const { events, said } = heard();
		const teller = codeTeller(events, undefined, () => "aaaa");

		teller.tell("following");

		expect(said).toEqual([]);
		expect(teller.following()).toBeUndefined();
	});

	it("says again, at the next telling, what it could not say", () => {
		const { events, said } = heard();
		let unread = true;
		const teller = codeTeller(events, SESSION, () => {
			if (unread) throw new Error("its version could not be read");
			return "aaaa";
		});

		teller.tell("following");
		const before = teller.following();
		unread = false;
		teller.tell("following");

		expect(before, "nothing was said yet").toBeUndefined();
		expect(said).toEqual([`${SESSION}|aaaa|following|`]);
		expect(teller.following()).toBe("following");
	});

	it("says nothing more once its follower has stopped, another speaking for the session", () => {
		const { events, said } = heard();
		const teller = codeTeller(events, SESSION, () => "aaaa");

		teller.tell("following");
		teller.stop();
		teller.tell("waiting", "a move waits");

		expect(said).toEqual([`${SESSION}|aaaa|following|`]);
	});

	it("says the version alone, once, where another follows for the session", () => {
		const { events, said } = heard();
		const teller = codeTeller(events, SESSION, () => "aaaa", {
			versionAlone: true,
		});

		teller.tell("following");
		teller.tell("waiting", "its install moved");

		expect(said).toEqual([`${SESSION}|aaaa||`]);
		expect(teller.following()).toBeUndefined();
	});

	it("says with each saying when its runtime loaded, which a later state doesn't move", () => {
		const events = createEventBus();
		const loaded: (number | undefined)[] = [];
		onCode(events, ({ code }) => loaded.push(code.loaded));
		const teller = codeTeller(events, SESSION, () => "aaaa", {
			loaded: 1_000,
		});

		teller.tell("following");
		teller.tell("waiting", "its install moved");
		teller.tell("following");

		expect(loaded).toEqual([1_000, 1_000, 1_000]);
	});

	it("takes its own making as the load where none is named", () => {
		const events = createEventBus();
		const loaded: (number | undefined)[] = [];
		onCode(events, ({ code }) => loaded.push(code.loaded));
		const before = Date.now();
		const teller = codeTeller(events, SESSION, () => "aaaa");
		const after = Date.now();

		teller.tell("following");

		expect(loaded[0]).toBeGreaterThanOrEqual(before);
		expect(loaded[0]).toBeLessThanOrEqual(after);
	});
});
