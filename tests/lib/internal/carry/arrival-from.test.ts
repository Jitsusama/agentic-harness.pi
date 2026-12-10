/**
 * The machine a session was last carried here from, read from this
 * machine's own records of its arrivals, whichever quest's scratch
 * holds them.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { arrivedFrom } from "../../../../lib/internal/carry/arrival-from.ts";
import {
	ARRIVALS,
	recordArrival,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrived";

/** Records under `quest`'s scratch in `workspaces` that the session arrived from `from` at `at`. */
function arrived(workspaces: string, quest: string, from: string, at: string) {
	recordArrival(join(workspaces, quest), SESSION, {
		at,
		from,
		whole: true,
		said: [],
	});
}

describe("the machine a session was last carried here from", () => {
	it("is the one its arrival's record names, under whichever quest's scratch", () => {
		const workspaces = folder(made, "workspaces");
		mkdirSync(join(workspaces, "QEST-1"));
		arrived(workspaces, "QEST-2", "elsewhere", "2026-12-09T18:00:00.000Z");

		expect(arrivedFrom(SESSION, workspaces)).toBe("elsewhere");
	});

	// Whichever order a disk lists the quests in, by name or as made.
	it.each(["QEST-1", "QEST-2", "QEST-3"])(
		"is the newest arrival's, where more than one quest's scratch records one and %s holds the newest",
		(newest) => {
			const workspaces = folder(made, "workspaces");
			for (const quest of ["QEST-1", "QEST-2", "QEST-3"]) {
				if (quest === newest) {
					arrived(workspaces, quest, "later", "2026-12-09T19:00:00.000Z");
				} else {
					arrived(workspaces, quest, quest, "2026-12-09T18:00:00.000Z");
				}
			}

			expect(arrivedFrom(SESSION, workspaces)).toBe("later");
		},
	);

	// A record lies where a quest's own commands can write one, and a
	// time far ahead would outrank every true arrival after it.
	it("is never one whose record says a time ahead of now, which no arrival here could have written", () => {
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, "QEST-1", "elsewhere", "2026-12-09T18:00:00.000Z");
		arrived(workspaces, "QEST-2", "ahead", "9999-01-01T00:00:00.000Z");

		expect(arrivedFrom(SESSION, workspaces)).toBe("elsewhere");
		expect(
			arrivedFrom(SESSION, workspaces, Date.parse("2026-12-09T17:00:00.000Z")),
			"read an hour before the first of them",
		).toBeUndefined();
	});

	// A clock set back a little since the arrival must not lose it.
	it("is still one whose record says a time within a minute ahead of now", () => {
		const now = Date.parse("2026-12-09T18:00:00.000Z");
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, "QEST-1", "just-ahead", "2026-12-09T18:00:30.000Z");
		arrived(workspaces, "QEST-2", "too-far", "2026-12-09T18:01:30.000Z");

		expect(arrivedFrom(SESSION, workspaces, now)).toBe("just-ahead");
	});

	it("is none where no arrival of the session is recorded", () => {
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, "QEST-1", "elsewhere", "2026-12-09T18:00:00.000Z");

		expect(arrivedFrom("01a19111-another", workspaces)).toBeUndefined();
		expect(arrivedFrom(SESSION, join(workspaces, "none"))).toBeUndefined();
	});

	it.each([
		["no record at all", "not a record"],
		["one naming no machine", JSON.stringify({ at: "2026-12-09T18:00:00Z" })],
		[
			"one naming what no machine goes by",
			JSON.stringify({ at: "2026-12-09T18:00:00Z", from: "../elsewhere" }),
		],
		[
			"one that says no time it was",
			JSON.stringify({ at: "then", from: "elsewhere" }),
		],
	])("is none where the record is %s", (_what, written) => {
		const workspaces = folder(made, "workspaces");
		mkdirSync(join(workspaces, "QEST-1", ARRIVALS), { recursive: true });
		writeFileSync(
			join(workspaces, "QEST-1", ARRIVALS, `${SESSION}.json`),
			written,
		);

		expect(arrivedFrom(SESSION, workspaces)).toBeUndefined();
	});

	it("reads no file for a session whose id is no plain name", () => {
		const workspaces = folder(made, "workspaces");
		arrived(workspaces, "QEST-1", "elsewhere", "2026-12-09T18:00:00.000Z");

		expect(
			arrivedFrom(`../${ARRIVALS}/${SESSION}`, workspaces),
		).toBeUndefined();
	});
});
