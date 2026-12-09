/**
 * The senses a session's log keeps, so a carry to another machine takes
 * them with it and a start there says them again.
 */
import { describe, expect, it } from "vitest";
import { type Sense, senseOf } from "../../../lib/mesh/sense.ts";
import {
	carriedSaid,
	SENSES_KEPT,
	sensesCarriedIn,
	sensesToKeep,
} from "../../../lib/mesh/senses-kept.ts";

const NOW = Date.parse("2026-12-09T18:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

/** A sense of one change, begun `number` milliseconds into 9 December. */
function sense(number: number, watch = false): Sense {
	const made = senseOf(
		`changes/git.example/jsama/tern/${number} on=state`,
		new Date(Date.parse("2026-12-09T00:00:00.000Z") + number),
		[],
	);
	if (typeof made === "string") throw new Error(made);
	return watch ? { ...made, watch: true } : made;
}

/** The log entry keeping `senses` said on `machine`, `ago` before now. */
function kept(senses: readonly Sense[], machine: string, ago = 0) {
	return {
		type: "custom",
		customType: SENSES_KEPT,
		data: sensesToKeep(senses, machine, NOW - ago),
	};
}

describe("the senses a log keeps", () => {
	it("leaves a watch's out, as its job lowers it where it was said", () => {
		expect(sensesToKeep([sense(1), sense(2, true)], "home", NOW)).toEqual({
			senses: [sense(1)],
			at: "2026-12-09T18:00:00.000Z",
			machine: "home",
		});
	});

	it("are taken up on another machine, the newest entry's alone", () => {
		const entries = [
			kept([sense(1)], "home", 60_000),
			{ type: "message" },
			kept([sense(2), sense(3)], "home"),
			{ type: "custom", customType: "mesh-presence-kept", data: {} },
		];

		expect(sensesCarriedIn(entries, "room", NOW)).toEqual({
			senses: [sense(2), sense(3)],
			machine: "home",
		});
	});

	it("are none on the machine that kept them, whose presence stands", () => {
		expect(
			sensesCarriedIn([kept([sense(1)], "home")], "home", NOW),
		).toBeUndefined();
	});

	it("are none where the newest keeps none, though an older one did", () => {
		const entries = [kept([sense(1)], "home", 60_000), kept([], "home")];

		expect(sensesCarriedIn(entries, "room", NOW)).toBeUndefined();
	});

	it("are none past a week, or with no time they were kept", () => {
		const old = kept([sense(1)], "home", 7 * DAY + 1);
		const timeless = {
			...kept([sense(1)], "home"),
			data: { senses: [sense(1)], machine: "home" },
		};

		expect(sensesCarriedIn([old], "room", NOW)).toBeUndefined();
		expect(sensesCarriedIn([timeless], "room", NOW)).toBeUndefined();
		expect(
			sensesCarriedIn([kept([sense(1)], "home", 7 * DAY)], "room", NOW),
			"a week to the millisecond still counts",
		).toBeDefined();
	});

	it("are read to the grammar, a line that isn't a sense left out", () => {
		const entry = kept([sense(1)], "home");
		const written = {
			...entry,
			data: {
				...entry.data,
				senses: [sense(1), { id: "x", kind: "sense", said: "no unit" }],
			},
		};

		expect(sensesCarriedIn([written], "room", NOW)?.senses).toEqual([sense(1)]);
	});

	it("are none where the log names no machine", () => {
		const entry = kept([sense(1)], "home");
		const unnamed = {
			...entry,
			data: { senses: entry.data.senses, at: entry.data.at },
		};

		expect(sensesCarriedIn([unnamed], "room", NOW)).toBeUndefined();
	});

	it("are told once in words that say a first word is no move", () => {
		const said = carriedSaid({ senses: [sense(1)], machine: "home" });

		expect(said).toContain("carried here from home");
		expect(said).toContain(`${sense(1).id}: ${sense(1).said}`);
		expect(said).toContain("not that it moved");
		expect(said).toContain("mesh_sense read");
	});
});
