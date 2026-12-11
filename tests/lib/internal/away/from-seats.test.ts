/**
 * The machine's word taken from what the person said in a seat on
 * another machine: the newest word of the seats, taken only where it
 * is newer than what this machine says, once, with a line that traces
 * it.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type SeatWord,
	seatsLogPath,
	takeSeatsWord,
} from "../../../../lib/internal/away/from-seats.ts";
import {
	hereMarkPath,
	publishMachineWord,
	readMachineWord,
} from "../../../../lib/internal/away/machine.ts";

let dir: string;
let path: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "away-from-seats-"));
	path = join(dir, "away", "machine.json");
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const HOME_SAID = new Date("2026-12-11T07:00:00.000Z");
const LEFT = "2026-12-11T08:00:00.000Z";
const BACK = "2026-12-11T09:00:00.000Z";
const NOW = new Date("2026-12-11T09:00:30.000Z");

/** A seat on a room saying the person left, with `over` set over it. */
function seat(over: Partial<SeatWord> = {}): SeatWord {
	return {
		session: "seat-1",
		machine: "room-a",
		person: { mark: "away", since: LEFT, goal: "carry on" },
		...over,
	};
}

/** The lines of the log kept beside the word, none where there is none. */
function logged(): string[] {
	try {
		return readFileSync(seatsLogPath(path), "utf8").trim().split("\n");
	} catch {
		return [];
	}
}

describe("the machine's word taken from a seat's", () => {
	it("says he left where a seat said so after this machine's last word", () => {
		publishMachineWord(undefined, HOME_SAID, path, "a line typed");

		const taken = takeSeatsWord([seat()], NOW, path);

		expect(taken).toEqual({ mark: "away", seat: seat() });
		expect(readMachineWord(path)).toEqual({
			away: { since: LEFT, goal: "carry on" },
			at: NOW.toISOString(),
			from: { session: "seat-1", machine: "room-a", since: LEFT },
		});
		expect(readFileSync(hereMarkPath(path), "utf8").trim()).toBe("away");
	});

	it("says he is back where a seat said so after he left", () => {
		publishMachineWord({ since: LEFT }, new Date(LEFT), path);
		const back = seat({ person: { mark: "here", since: BACK } });

		const taken = takeSeatsWord([back], NOW, path);

		expect(taken?.mark).toBe("here");
		expect(readMachineWord(path)).toEqual({
			at: NOW.toISOString(),
			by: "said in session seat-1 on machine room-a",
			from: { session: "seat-1", machine: "room-a", since: BACK },
		});
		expect(readFileSync(hereMarkPath(path), "utf8").trim()).toBe("here");
	});

	it("takes the newest of the seats' words", () => {
		publishMachineWord(undefined, HOME_SAID, path);
		const back = seat({
			session: "seat-2",
			machine: "room-b",
			person: { mark: "here", since: BACK },
		});

		// Away at eight, back at nine: he is here, and nothing is written.
		expect(takeSeatsWord([seat(), back], NOW, path)).toBe(undefined);
		expect(readMachineWord(path)?.at).toBe(HOME_SAID.toISOString());
	});

	it("leaves the first leave of a machine that has said nothing", () => {
		const taken = takeSeatsWord([seat()], NOW, path);

		expect(taken?.mark).toBe("away");
		expect(readMachineWord(path)?.away?.since).toBe(LEFT);
	});
});

describe("a seat's word that changes nothing here", () => {
	it("is one said before this machine's own last word", () => {
		publishMachineWord(undefined, new Date(BACK), path, "a line typed");

		expect(takeSeatsWord([seat()], NOW, path)).toBe(undefined);
		expect(readMachineWord(path)).toEqual({
			at: BACK,
			by: "a line typed",
		});
		expect(logged()).toEqual([]);
	});

	it("is a back said where this machine says he is here, or says nothing", () => {
		const back = seat({ person: { mark: "here", since: BACK } });

		expect(takeSeatsWord([back], NOW, path), "no word here").toBe(undefined);
		expect(readMachineWord(path), "a word written").toBe(undefined);

		publishMachineWord(undefined, HOME_SAID, path);
		expect(takeSeatsWord([back], NOW, path), "here over here").toBe(undefined);
		expect(readMachineWord(path)?.at).toBe(HOME_SAID.toISOString());
	});

	it("is any word while this machine's own can't be read", () => {
		publishMachineWord(undefined, HOME_SAID, path);
		writeFileSync(path, "{ torn");

		expect(takeSeatsWord([seat()], NOW, path)).toBe(undefined);
		expect(readFileSync(path, "utf8")).toBe("{ torn");
	});

	it("is the word already taken, however often it is read", () => {
		publishMachineWord(undefined, HOME_SAID, path);
		takeSeatsWord([seat()], NOW, path);
		const later = new Date(NOW.getTime() + 60_000);

		expect(takeSeatsWord([seat()], later, path)).toBe(undefined);
		expect(readMachineWord(path)?.at).toBe(NOW.toISOString());
		expect(logged()).toHaveLength(1);
	});

	it("is no seat at all", () => {
		expect(takeSeatsWord([], NOW, path)).toBe(undefined);
	});
});

describe("a seat whose clock runs ahead", () => {
	const ahead = "2026-12-11T12:00:00.000Z";

	it("is taken as said now, and once", () => {
		publishMachineWord(undefined, HOME_SAID, path);
		const fast = seat({ person: { mark: "away", since: ahead } });

		const taken = takeSeatsWord([fast], NOW, path);
		const again = takeSeatsWord([fast], new Date(NOW.getTime() + 60_000), path);

		expect(taken?.mark).toBe("away");
		expect(again, "taken a second time").toBe(undefined);
		expect(readMachineWord(path)).toEqual({
			away: { since: NOW.toISOString() },
			at: NOW.toISOString(),
			from: { session: "seat-1", machine: "room-a", since: ahead },
		});
	});
});

describe("the line that traces a seat's word taken", () => {
	it("says when, which side, and the seat and machine it came from", () => {
		publishMachineWord(undefined, HOME_SAID, path);

		takeSeatsWord([seat()], NOW, path);

		expect(logged()).toEqual([
			`${NOW.toISOString()} away since ${LEFT}, said in session seat-1 on machine room-a`,
		]);
	});

	it("keeps only its newest lines", () => {
		publishMachineWord(undefined, HOME_SAID, path);
		let at = NOW.getTime();
		let side: "away" | "here" = "away";
		for (let turn = 0; turn < 260; turn += 1) {
			at += 60_000;
			const since = new Date(at - 1000).toISOString();
			takeSeatsWord(
				[seat({ person: { mark: side, since } })],
				new Date(at),
				path,
			);
			side = side === "away" ? "here" : "away";
		}

		expect(logged().length, "lines kept").toBeLessThanOrEqual(200);
		expect(logged().at(-1)).toContain(new Date(at).toISOString());
	});
});
