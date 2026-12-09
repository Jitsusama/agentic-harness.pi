/**
 * The count a quest's strip says by itself: its words, where it isn't
 * fresh, and which quest's a session reads.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	COUNT_STALE_MS,
	counted,
	countFor,
} from "../../../extensions/standing-widget/count.ts";
import {
	keepProposed,
	ownerFolder,
} from "../../../lib/mesh/looks/own-changes.ts";
import {
	keepStands,
	ownChanges,
	type Tally,
} from "../../../lib/mesh/looks/own-landed.ts";

const NOON = Date.parse("2026-12-08T12:00:00Z");
const MINUTE = 60_000;

/** A tally with nothing unknown in it, but for what `over` says. */
function tally(over: Partial<Tally>): Tally {
	return {
		proposed: 0,
		onMain: 0,
		beneath: 0,
		unread: 0,
		unanswered: 0,
		...over,
	};
}

/** A time as its hour and minute in UTC. */
function clock(at: number): string {
	return new Date(at).toISOString().slice(11, 16);
}

describe("the count's words", () => {
	it("say how many are on main, of how many, and when the last landed", () => {
		expect(
			counted(
				tally({ proposed: 5, onMain: 3, last: NOON - 40 * MINUTE }),
				NOON,
				clock,
			),
		).toEqual({
			words: "3 of 5 on main, last 11:20",
			at: NOON - 40 * MINUTE,
		});
	});

	it("say only the count where none has landed", () => {
		expect(counted(tally({ proposed: 2 }), NOON, clock)).toEqual({
			words: "0 of 2 on main",
		});
	});

	it("say how many changes no host was yet asked of", () => {
		expect(
			counted(
				tally({ proposed: 4, onMain: 1, last: NOON, unread: 2 }),
				NOON,
				clock,
			).words,
		).toBe("1 of 4 on main, last 12:00, 2 not yet read");
	});

	// A machine that can't ask a host said "not yet read" for good, as
	// though the next turn would read them.
	it("say how many a host gave no answer for, apart from those never asked of", () => {
		expect(
			counted(
				tally({
					proposed: 5,
					onMain: 1,
					last: NOON,
					unread: 1,
					unanswered: 2,
					readAt: NOON - COUNT_STALE_MS - MINUTE,
				}),
				NOON,
				clock,
			).words,
		).toBe("1 of 5 on main, last 12:00, 1 not yet read, 2 unanswered");
	});

	it("say how many merged beneath another and aren't known on trunk", () => {
		expect(
			counted(
				tally({ proposed: 3, onMain: 1, last: NOON, beneath: 2 }),
				NOON,
				clock,
			).words,
		).toBe("1 of 3 on main, last 12:00, 2 merged beneath another");
	});

	// A host that says no time of a merge: the time is when it was read
	// as landed, which may be long after it did.
	it("say the last was seen landed where its host says no time of it", () => {
		expect(
			counted(
				tally({ proposed: 1, onMain: 1, last: NOON, lastSeen: true }),
				NOON,
				clock,
			).words,
		).toBe("1 of 1 on main, last seen 12:00");
	});

	it("say when the open ones were read, once that is long ago", () => {
		const readAt = NOON - COUNT_STALE_MS - MINUTE;

		expect(
			counted(
				tally({ proposed: 2, onMain: 1, last: readAt, readAt }),
				NOON,
				clock,
			).words,
		).toBe("1 of 2 on main, last 11:39, read 11:39");
	});

	it("say nothing of a read within a few turns of the ask", () => {
		expect(
			counted(
				tally({ proposed: 2, readAt: NOON - COUNT_STALE_MS }),
				NOON,
				clock,
			).words,
		).toBe("0 of 2 on main");
	});
});

describe("which count a session reads", () => {
	let base: string;
	let places: { ownChanges: string; sessions: string };
	beforeEach(() => {
		base = mkdtempSync(join(tmpdir(), "strip-count-"));
		places = {
			ownChanges: join(base, "own-changes"),
			sessions: join(base, "sessions"),
		};
		mkdirSync(places.sessions);
	});
	afterEach(() => rmSync(base, { recursive: true, force: true }));

	/** Record that `session` is on `quest`, as the quest workflow does. */
	function onQuest(session: string, quest?: string): void {
		writeFileSync(
			join(places.sessions, `${session}.json`),
			JSON.stringify({
				sessionId: session,
				instanceId: "an-instance",
				cwd: "/somewhere",
				openedAt: "2026-12-08T10:00:00Z",
				...(quest ? { quest } : {}),
			}),
		);
	}

	it("reads the count of the quest the session is on", async () => {
		const quest = "QEST-20261201-ABC123";
		onQuest("a-session", quest);
		keepProposed(places.ownChanges, quest, [
			"https://github.com/acme/widgets/pull/1",
			"https://github.com/acme/widgets/pull/2",
		]);
		const [first] = ownChanges(places.ownChanges, quest);
		if (first === undefined) throw new Error("nothing kept");
		keepStands(first, {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON,
			onTrunk: true,
		});

		expect(await countFor("a-session", places)).toEqual({
			proposed: 2,
			onMain: 1,
			last: NOON,
			beneath: 0,
			unread: 1,
			unanswered: 0,
		});
	});

	// Read as none, a record that couldn't be read took the count off
	// the strip until the next read.
	it("throws where the session's record is there and can't be read", async () => {
		mkdirSync(join(places.sessions, "a-session.json"));

		await expect(countFor("a-session", places)).rejects.toThrow();
	});

	it("throws where the session's record doesn't parse", async () => {
		writeFileSync(join(places.sessions, "a-session.json"), '{"sessionId":');

		await expect(countFor("a-session", places)).rejects.toThrow();
	});

	it("throws where the quest's record is there and can't be listed", async () => {
		const quest = "QEST-20261201-ABC123";
		onQuest("a-session", quest);
		keepProposed(places.ownChanges, quest, [
			"https://github.com/acme/widgets/pull/1",
		]);
		const folder = ownerFolder(places.ownChanges, quest);
		chmodSync(folder, 0o000);
		try {
			// One who may read anything lists it all the same.
			if (process.getuid?.() === 0) return;
			await expect(countFor("a-session", places)).rejects.toThrow();
		} finally {
			chmodSync(folder, 0o700);
		}
	});

	it("reads none for a session on no quest", async () => {
		onQuest("a-session");
		keepProposed(places.ownChanges, "a-session", [
			"https://github.com/acme/widgets/pull/1",
		]);

		expect(await countFor("a-session", places)).toBeUndefined();
	});

	it("reads none for a quest that proposed nothing", async () => {
		onQuest("a-session", "QEST-20261201-ABC123");

		expect(await countFor("a-session", places)).toBeUndefined();
	});

	it("reads none for a session the quest workflow never saw", async () => {
		expect(await countFor("a-session", places)).toBeUndefined();
	});
});
