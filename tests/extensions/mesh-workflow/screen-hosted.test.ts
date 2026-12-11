/**
 * What a hosted conversation says of its windows in its presence. Every
 * window on it sends down one stream, so focus leaving one says nothing
 * of the others: it says it has focus, or nothing. And what its park
 * leaves there: a host keeps its conversations' windows, so the desktop
 * is asked nothing, and what is said is whether a window views it.
 * And what the clock's look leaves there between parks: a window that
 * closes sends nothing, so only its host can say no window views it.
 */

import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { PARKING } from "../../../lib/internal/session/park.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { FOCUS_IN, FOCUS_OUT } from "../../../lib/ui/terminal-reports.ts";
import { hosted, inHost, peer } from "./support/hosted.ts";

vi.mock("../../../lib/mesh/present.ts", () => ({
	keepPresent() {},
	whenPresent: () => () => {},
}));

const ALPHA = "alpha-AAAAAAAA";
/** The clock's look comes once a minute. */
const LOOK_MS = 60_000;

afterEach(() => {
	vi.useRealTimers();
});

/** The clock's looks alone are stepped by hand, from before a start. */
const clockByHand = () =>
	vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
/** A key, as a terminal sends one. */
const KEY = "a";

const presence = () =>
	createPresences(join(hosted.paths.mesh, "presence")).of(ALPHA);

/** Alpha with windows on it, and the way to say what they send. */
async function viewedAlpha() {
	let heard: ((data: string) => unknown) | undefined;
	const ui = new Proxy(
		{},
		{
			get: (_, name) =>
				name === "onTerminalInput"
					? (handler: (data: string) => unknown) => {
							heard = handler;
							return () => {};
						}
					: () => undefined,
		},
	);
	const alpha = await peer(ALPHA, [], { hasUI: true, ui });
	return {
		...alpha,
		sends: (data: string) => {
			expect(heard, "it listens to its windows").toBeDefined();
			heard?.(data);
		},
	};
}

it("says it has focus when a window on it reports it", async () => {
	await inHost();
	const { sends } = await viewedAlpha();

	sends(FOCUS_IN);

	expect(presence()?.screen).toMatchObject({ focused: true });
});

it("hears no resize of its host's process, which runs every conversation", async () => {
	await inHost();
	const before = process.stdout.listenerCount("resize");

	await viewedAlpha();

	expect(process.stdout.listenerCount("resize")).toBe(before);
});

it("says nothing of its windows once one reports focus left, which says nothing of the others", async () => {
	await inHost();
	const { sends } = await viewedAlpha();
	sends(FOCUS_IN);

	sends(FOCUS_OUT);

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
});

it("never says no focus for two windows whose reports cross as focus moves between them", async () => {
	await inHost();
	const { sends } = await viewedAlpha();
	sends(FOCUS_IN);

	// Focus moves from one window to another: the second's report lands
	// before the first's.
	sends(FOCUS_IN);
	sends(FOCUS_OUT);

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
});

it("says no focus as it parks where no window views it, whatever a window last reported", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	const { sends, emit } = await viewedAlpha();
	// Closed while focused, a window reports nothing more.
	sends(FOCUS_IN);

	emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()).toMatchObject({
		state: "parked",
		screen: { focused: false },
	});
});

it("says the focus last reported as it parks where a window views it", async () => {
	const { host } = await inHost();
	host.viewed = () => true;
	const { sends, emit } = await viewedAlpha();
	sends(FOCUS_IN);

	emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()).toMatchObject({
		state: "parked",
		screen: { focused: true },
	});
});

it("says its window has no focus, since the park, where no window views it", async () => {
	const from = Date.now();
	const { host } = await inHost();
	const asked: string[] = [];
	host.viewed = (id) => {
		asked.push(id);
		return false;
	};
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(asked, "asked of its own conversation").toEqual([ALPHA]);
	expect(presence()).toMatchObject({
		state: "parked",
		screen: { focused: false },
	});
	const since = Date.parse(presence()?.screen?.since ?? "");
	expect(since, "since the park").toBeGreaterThanOrEqual(from);
	expect(since, "and no later than now").toBeLessThanOrEqual(Date.now());
});

it("says nothing where a window views it and its terminal said nothing of focus", async () => {
	const { host } = await inHost();
	host.viewed = () => true;
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()?.state).toBe("parked");
	expect(presence()).not.toHaveProperty("screen");
});

it("says nothing under a host that can't say what its windows view", async () => {
	await inHost();
	const alpha = await peer(ALPHA);

	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()?.state).toBe("parked");
	expect(presence()).not.toHaveProperty("screen");
});

it("says no focus at the clock's look where no window views it, though it never parks", async () => {
	const from = Date.now();
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	const { sends } = await viewedAlpha();
	// Closed while focused, a window reports nothing more.
	sends(FOCUS_IN);

	vi.advanceTimersByTime(LOOK_MS);

	expect(presence()?.state, "it runs on").not.toBe("parked");
	expect(presence()).toMatchObject({ screen: { focused: false } });
	const since = Date.parse(presence()?.screen?.since ?? "");
	expect(since, "since that look").toBeGreaterThanOrEqual(from);
});

it("sets one clock's look, by the name a host's proof counts it by", async () => {
	await inHost();
	clockByHand();
	const set = vi.spyOn(globalThis, "setInterval");

	await peer(ALPHA);

	// A host's proof of one copy running counts the timers that call a
	// function of this name: one wrapped in another reads as none.
	const looks = set.mock.calls.filter(
		([calls]) => typeof calls === "function" && calls.name === "lookOnTheClock",
	);
	set.mockRestore();
	expect(looks.length).toBe(1);
});

it("says so since the first look that found it, however many follow", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	await peer(ALPHA);
	vi.advanceTimersByTime(LOOK_MS);
	const since = presence()?.screen?.since;
	expect(since, "the first look said it").toBeDefined();

	// Three more looks, each read off a clock minutes on.
	const now = vi.spyOn(Date, "now");
	const first = Date.parse(since ?? "");
	for (const minutes of [1, 2, 3]) {
		now.mockReturnValue(first + minutes * LOOK_MS);
		vi.advanceTimersByTime(LOOK_MS);
	}
	now.mockRestore();

	expect(presence()?.screen).toEqual({ focused: false, since });
});

it("unsays it at the next look once a window views it again, which may or may not have focus", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	await peer(ALPHA);
	vi.advanceTimersByTime(LOOK_MS);
	expect(presence()?.screen?.focused, "no window viewed it").toBe(false);

	host.viewed = () => true;
	vi.advanceTimersByTime(LOOK_MS);

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
});

it("keeps the focus a window reported through a look where one views it", async () => {
	const { host } = await inHost();
	host.viewed = () => true;
	clockByHand();
	const { sends } = await viewedAlpha();
	sends(FOCUS_IN);

	vi.advanceTimersByTime(LOOK_MS);

	expect(presence()).toMatchObject({ screen: { focused: true } });
});

it("says nothing at a look under a host that can't say what its windows view", async () => {
	await inHost();
	clockByHand();
	await peer(ALPHA);

	vi.advanceTimersByTime(LOOK_MS);

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
});

it("asks its host of its own conversation at each look, and of no other", async () => {
	const { host } = await inHost();
	const asked: string[] = [];
	host.viewed = (id) => {
		asked.push(id);
		return false;
	};
	clockByHand();
	await peer(ALPHA);

	vi.advanceTimersByTime(2 * LOOK_MS);

	expect(asked).toEqual([ALPHA, ALPHA]);
});

it("leaves a look's no focus behind as it parks with a window on it again", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	const alpha = await peer(ALPHA);
	vi.advanceTimersByTime(LOOK_MS);
	expect(presence()?.screen?.focused, "no window viewed it").toBe(false);

	// A window joins and says nothing; it parks before the next look.
	host.viewed = () => true;
	alpha.emit(PARKING, { session: ALPHA, addresses: [] });

	expect(presence()?.state).toBe("parked");
	expect(presence()).not.toHaveProperty("screen");
});

it("takes no look once its park has begun, while its host may know of no screen for it", async () => {
	const { host } = await inHost();
	host.viewed = () => true;
	clockByHand();
	const { sends, emit } = await viewedAlpha();
	sends(FOCUS_IN);
	emit(PARKING, { session: ALPHA, addresses: [] });

	// The host has let its screen go and not yet kept it as a sleeper's.
	host.viewed = () => false;
	vi.advanceTimersByTime(LOOK_MS);

	expect(presence()).toMatchObject({
		state: "parked",
		screen: { focused: true },
	});
});

it("unsays a look's no focus at the first thing a window on it sends, and takes no key for focus", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	const { sends } = await viewedAlpha();
	vi.advanceTimersByTime(LOOK_MS);
	expect(presence()?.screen?.focused, "no window viewed it").toBe(false);

	// A window joins; its terminal never reported focus, so a key from
	// it says a window is there and no more.
	host.viewed = () => true;
	sends(KEY);

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
	sends(KEY);
	expect(presence()).not.toHaveProperty("screen");
});

it("keeps a look's no focus through what is sent while its host still says no window views it", async () => {
	const { host } = await inHost();
	host.viewed = () => false;
	clockByHand();
	const { sends } = await viewedAlpha();
	vi.advanceTimersByTime(LOOK_MS);

	sends(KEY);

	expect(presence()).toMatchObject({ screen: { focused: false } });
});

it("still looks for what it missed where its host's answer throws", async () => {
	const { host } = await inHost();
	host.viewed = () => {
		throw new Error("no answer");
	};
	clockByHand();
	await peer(ALPHA);

	expect(() => vi.advanceTimersByTime(LOOK_MS)).not.toThrow();

	expect(presence(), "it is on the mesh").toBeDefined();
	expect(presence()).not.toHaveProperty("screen");
});
