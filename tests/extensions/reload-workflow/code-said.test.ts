/**
 * A follower's teller says a session's code once for each state it
 * comes to: nothing for a session with no id, nothing once its
 * follower has stopped, the version alone where another follows for
 * the session, and again what it could not say.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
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
});

describe("the load a follower's teller says", () => {
	const LOADED = Date.UTC(2026, 11, 8, 2, 0, 0);
	const HOUR = 60 * 60 * 1000;

	afterEach(() => {
		vi.useRealTimers();
		vi.resetModules();
	});

	/**
	 * The teller's code loaded afresh at `at`, as pi loads an extension's
	 * modules at its start and at a reload, and at no other time: a
	 * rollover or a resume in the same process takes them from its cache.
	 */
	async function codeLoadedAt(at: number) {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.resetModules();
		vi.setSystemTime(at);
		return await import("../../../extensions/reload-workflow/code-said.ts");
	}

	/** A bus, and the load each saying on it carried. */
	function loadsHeard() {
		const events = createEventBus();
		const loads: (number | undefined)[] = [];
		onCode(events, ({ code }) => loads.push(code.loaded));
		return { events, loads };
	}

	it("is when its code was loaded, though the teller is made and speaks an hour on", async () => {
		const code = await codeLoadedAt(LOADED);
		const { events, loads } = loadsHeard();
		vi.setSystemTime(LOADED + HOUR);
		const teller = code.codeTeller(events, SESSION, () => "aaaa");
		vi.setSystemTime(LOADED + 2 * HOUR);

		teller.tell("following");

		expect(loads).toEqual([LOADED]);
	});

	it("stays as each later state is said", async () => {
		const code = await codeLoadedAt(LOADED);
		const { events, loads } = loadsHeard();
		const teller = code.codeTeller(events, SESSION, () => "aaaa");

		teller.tell("following");
		vi.setSystemTime(LOADED + HOUR);
		teller.tell("waiting", "its install moved");
		vi.setSystemTime(LOADED + 2 * HOUR);
		teller.tell("following");

		expect(loads).toEqual([LOADED, LOADED, LOADED]);
	});

	it("is the same from a teller made anew on the same code, as a rollover or a resume makes one", async () => {
		const code = await codeLoadedAt(LOADED);
		const { events, loads } = loadsHeard();
		code.codeTeller(events, SESSION, () => "aaaa").tell("following");
		vi.setSystemTime(LOADED + HOUR);

		code.codeTeller(events, SESSION, () => "aaaa").tell("following");

		expect(loads).toEqual([LOADED, LOADED]);
	});

	it("moves once the code is loaded afresh, as a reload loads it", async () => {
		const first = await codeLoadedAt(LOADED);
		const { events, loads } = loadsHeard();
		first.codeTeller(events, SESSION, () => "aaaa").tell("following");

		const second = await codeLoadedAt(LOADED + HOUR);
		second.codeTeller(events, SESSION, () => "bbbb").tell("following");

		expect(loads).toEqual([LOADED, LOADED + HOUR]);
	});

	it("is said by a teller that says the version alone, as a room's seat does", async () => {
		const code = await codeLoadedAt(LOADED);
		const { events, loads } = loadsHeard();
		vi.setSystemTime(LOADED + HOUR);
		const teller = code.codeTeller(events, SESSION, () => "aaaa", {
			versionAlone: true,
		});

		teller.tell("following");

		expect(loads).toEqual([LOADED]);
	});
});
