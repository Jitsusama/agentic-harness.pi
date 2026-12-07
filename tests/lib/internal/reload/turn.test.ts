/**
 * A reload's turn on the machine: one session holds it, the rest are
 * refused until it is given back, its holder's process has gone, or
 * it has been held too long.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	giveTurnBack,
	TURN_MS,
	takeTurn,
} from "../../../../lib/internal/reload/turn.ts";

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "turns-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** A take at `now` by a process that every holder outlives. */
const at = (now: number, more: { pid?: number; atOnce?: number } = {}) => ({
	folder,
	now,
	alive: () => true,
	...more,
});

describe("a reload's turn on the machine", () => {
	it("goes to the first session that asks, and to no other while it is held", () => {
		expect(takeTurn("first", at(0)), "the first").toBe(true);
		expect(takeTurn("second", at(1)), "the second").toBe(false);
		expect(takeTurn("third", at(2)), "the third").toBe(false);
	});

	it("lets eighteen sessions whose runs end together reload one at a time", () => {
		const waiting = Array.from({ length: 18 }, (_, n) => `session-${n}`);
		let now = 0;
		while (waiting.length > 0) {
			now += 1;
			const took = waiting.filter((one) => takeTurn(one, at(now)));
			expect(
				took,
				`who took the turn with ${waiting.length} left`,
			).toHaveLength(1);
			const holder = took[0] ?? "";
			waiting.splice(waiting.indexOf(holder), 1);
			giveTurnBack(holder, folder);
		}
	});

	it("is its holder's still when the holder asks again, with the time it was taken", () => {
		takeTurn("first", at(0));

		expect(takeTurn("first", at(TURN_MS - 1)), "the holder again").toBe(true);
		expect(
			takeTurn("second", at(TURN_MS)),
			"the asking again did not hold it longer",
		).toBe(true);
	});

	it("is free once given back, and only its holder gives it back", () => {
		takeTurn("first", at(0));

		giveTurnBack("second", folder);
		expect(takeTurn("second", at(1)), "after another's give-back").toBe(false);

		giveTurnBack("first", folder);
		expect(takeTurn("second", at(2)), "after its holder's").toBe(true);
	});

	it("is free once its holder's process has gone", () => {
		takeTurn("first", at(0, { pid: 111 }));

		expect(
			takeTurn("second", { folder, now: 1, alive: (pid) => pid !== 111 }),
			"a holder whose process has gone",
		).toBe(true);
		expect(
			takeTurn("third", { folder, now: 2, alive: (pid) => pid !== 111 }),
			"the one who took it over holds it",
		).toBe(false);
	});

	it("asks the machine itself whether a holder's process still runs", () => {
		const gone = spawnSync(process.execPath, ["-e", ""]).pid ?? 0;
		takeTurn("first", { folder, now: 0, pid: gone });
		expect(takeTurn("second", { folder, now: 1 }), "its holder has gone").toBe(
			true,
		);

		expect(takeTurn("third", { folder, now: 2 }), "its holder runs").toBe(
			false,
		);
	});

	it("takes a holder it may not signal for one that still runs", () => {
		// The first process of the machine, which no test's account owns.
		takeTurn("first", { folder, now: 0, pid: 1 });

		expect(takeTurn("second", { folder, now: 1 }), "its holder runs").toBe(
			false,
		);
	});

	it("is free once it has been held too long, given back or not", () => {
		takeTurn("first", at(0));

		expect(takeTurn("second", at(TURN_MS - 1)), "just short of it").toBe(false);
		expect(takeTurn("second", at(TURN_MS)), "at it").toBe(true);
		expect(takeTurn("first", at(TURN_MS + 1)), "the one who lost it").toBe(
			false,
		);
	});

	it("lets as many reload at once as it is asked to, and no more", () => {
		expect(takeTurn("first", at(0, { atOnce: 2 })), "the first").toBe(true);
		expect(takeTurn("second", at(1, { atOnce: 2 })), "the second").toBe(true);
		expect(takeTurn("third", at(2, { atOnce: 2 })), "the third").toBe(false);
		expect(
			takeTurn("first", at(3, { atOnce: 2 })),
			"a holder asking again takes no second turn",
		).toBe(true);

		giveTurnBack("second", folder, 2);
		expect(takeTurn("third", at(4, { atOnce: 2 })), "once one is back").toBe(
			true,
		);
	});

	it("reads a file nobody can read as a holder as a free turn", () => {
		writeFileSync(join(folder, "0.json"), "not a holder");
		expect(takeTurn("first", at(0)), "over a file of nonsense").toBe(true);
		expect(takeTurn("second", at(1)), "which the taker now holds").toBe(false);

		rmSync(join(folder, "0.json"));
		writeFileSync(join(folder, "0.json"), JSON.stringify({ pid: "1" }));
		expect(takeTurn("second", at(2)), "over a holder half written").toBe(true);
	});

	it("leaves nothing behind but the turn itself", () => {
		takeTurn("first", at(0));
		takeTurn("second", at(1));

		expect(readdirSync(folder)).toEqual(["0.json"]);
	});

	it("refuses nobody where turns can't be kept", () => {
		const file = join(folder, "a-file");
		writeFileSync(file, "");

		expect(
			takeTurn("first", { folder: join(file, "turns"), now: 0 }),
			"a folder that can't be made",
		).toBe(true);
		expect(
			() => giveTurnBack("first", join(file, "turns")),
			"and giving back there",
		).not.toThrow();
	});
});
