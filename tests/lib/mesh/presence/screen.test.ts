/**
 * Whether the window showing a session has its person's focus, as its
 * presence says it for a node that would put the session to sleep or
 * carry it: said only once it is known, with the time focus last
 * changed, and read back from disk only in its shape.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { screenSaid } from "../../../../lib/mesh/presence-screen.ts";
import { session, surroundingsAt } from "./support/presences.ts";

const NOON = Date.parse("2026-12-08T12:00:00.000Z");
const MINUTE = 60_000;

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-screen-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("whether its window has focus, as this session's peer says it", () => {
	const here = () => ({
		...surroundingsAt(root),
		owner: { pid: 4100, startedAt: 1000 },
	});

	it("says nothing until it is told", () => {
		const at = here();
		localPeer(at);

		expect(at.presences.of(session), "it is on the mesh").toBeDefined();
		expect(at.presences.of(session)).not.toHaveProperty("screen");
	});

	it("says it has focus and since when, then that it lost it and when", () => {
		const at = here();
		const peer = localPeer(at);

		peer.setScreen(true, NOON);
		expect(at.presences.of(session)?.screen).toEqual({
			focused: true,
			since: "2026-12-08T12:00:00.000Z",
		});

		peer.setScreen(false, NOON + MINUTE);
		expect(at.presences.of(session)?.screen).toEqual({
			focused: false,
			since: "2026-12-08T12:01:00.000Z",
		});
	});

	it("keeps the time focus last changed, however often it is told the same", () => {
		const at = here();
		const peer = localPeer(at);

		peer.setScreen(false, NOON);
		peer.setScreen(false, NOON + MINUTE);

		expect(at.presences.of(session)?.screen).toEqual({
			focused: false,
			since: "2026-12-08T12:00:00.000Z",
		});
	});

	it.each([
		["not a number", Number.NaN],
		["past any date", 9e15],
	])("keeps what it said where the time it is told is %s", (_, time) => {
		const at = here();
		const peer = localPeer(at);
		peer.setScreen(true, NOON);

		peer.setScreen(false, time);

		expect(at.presences.of(session)?.screen).toEqual({
			focused: true,
			since: "2026-12-08T12:00:00.000Z",
		});
	});

	it("keeps what it said through a reload in its own process, and says nothing in another's", () => {
		const at = here();
		localPeer(at).setScreen(false, NOON);

		// A reload makes its peer anew under the same window.
		localPeer(at);
		expect(at.presences.of(session)?.screen, "a reload").toEqual({
			focused: false,
			since: "2026-12-08T12:00:00.000Z",
		});

		// Another process shows it in whatever window that one has.
		localPeer({ ...at, owner: { pid: 5200, startedAt: 2000 } });
		expect(at.presences.of(session), "another process").not.toHaveProperty(
			"screen",
		);
	});

	it("says nothing in a later process that was given the same pid", () => {
		const at = here();
		// Killed, it left its presence as it stood.
		localPeer(at).setScreen(false, NOON);

		localPeer({ ...at, owner: { pid: 4100, startedAt: 1000 + 60 * MINUTE } });

		expect(at.presences.of(session), "it is on the mesh").toBeDefined();
		expect(at.presences.of(session)).not.toHaveProperty("screen");
	});

	it("says again exactly what it is handed back, or nothing", () => {
		const at = here();
		const peer = localPeer(at);
		peer.setScreen(true, NOON);
		const before = peer.screen;
		peer.setScreen(false, NOON + MINUTE);

		peer.sayScreen(before);
		expect(at.presences.of(session)?.screen, "handed back").toEqual({
			focused: true,
			since: "2026-12-08T12:00:00.000Z",
		});

		peer.sayScreen(undefined);
		expect(at.presences.of(session), "it is on the mesh").toBeDefined();
		expect(at.presences.of(session)).not.toHaveProperty("screen");
		expect(peer.screen, "as the peer holds it").toBeUndefined();
	});

	it("still says it once parked, which is what a node reads of a sleeper", () => {
		const at = here();
		const peer = localPeer(at);
		peer.setScreen(false, NOON);

		peer.park();

		expect(at.presences.of(session)).toMatchObject({
			state: "parked",
			screen: { focused: false, since: "2026-12-08T12:00:00.000Z" },
		});
	});

	it("says nothing of a window as it starts again after a park, shown wherever it is opened next", () => {
		const at = here();
		const parked = localPeer(at);
		parked.setScreen(false, NOON);
		parked.park();

		// A host wakes its conversation in the process that parked it.
		localPeer(at);

		expect(at.presences.of(session)?.state, "awake again").not.toBe("parked");
		expect(at.presences.of(session)).not.toHaveProperty("screen");
	});

	it("says nothing of a window once it has ended", () => {
		const at = here();
		const peer = localPeer(at);
		peer.setScreen(true, NOON);

		peer.end();

		expect(at.presences.of(session), "its last word stands").toBeDefined();
		expect(at.presences.of(session)).not.toHaveProperty("screen");
	});
});

describe("whether a window has focus, as a presence read from disk says it", () => {
	it("is read as it was said, its time in UTC", () => {
		expect(
			screenSaid({ focused: false, since: "2026-12-08T07:00:00-05:00" }),
		).toEqual({
			screen: { focused: false, since: "2026-12-08T12:00:00.000Z" },
		});
	});

	it.each([
		["nothing", undefined],
		["null", null],
		["a list", [true, "2026-12-08T12:00:00.000Z"]],
		["a bare boolean", true],
		[
			"a focus that is no boolean",
			{ focused: "yes", since: "2026-12-08T12:00:00.000Z" },
		],
		["no focus", { since: "2026-12-08T12:00:00.000Z" }],
		["no time", { focused: true }],
		["a time with no zone", { focused: true, since: "2026-12-08T12:00:00" }],
		["a time that is a number", { focused: true, since: NOON }],
	])("reads as unsaid where it holds %s", (_, value) => {
		expect(screenSaid(value)).toEqual({});
	});
});
