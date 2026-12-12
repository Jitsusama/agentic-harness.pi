/** A pass over the engine's folders runs only at a moment that may carry it. */
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	lastSwitched,
	SWITCH_LINKS,
	whyNoEnginePass,
} from "../../../lib/core/session/engine-pass-when.ts";
import { LAID_HARNESS } from "../../../lib/internal/reload/laid.ts";

/** A moment on 12 December 2026, at an hour and minute UTC. */
function at(hour: number, minute = 0, second = 0): number {
	return Date.UTC(2026, 11, 12, hour, minute, second);
}

/** A moment a pass may run at: a sweep begun at 07:00Z, the person here. */
const MAY = { began: at(7), now: at(7, 40), away: false };

describe("whyNoEnginePass", () => {
	it("lets a pass ride in a sweep begun from 06:00Z to 10:00Z, to the minute", () => {
		for (const began of [at(6), at(7, 30), at(9, 59, 59), at(10, 0, 59)])
			expect(
				whyNoEnginePass({ ...MAY, began }),
				new Date(began).toISOString(),
			).toBeUndefined();
	});

	it("holds one in a sweep begun outside those hours, saying when it began", () => {
		expect(whyNoEnginePass({ ...MAY, began: at(5, 59, 59) })).toBe(
			"this sweep began at 05:59Z, outside 06:00Z to 10:00Z, and the person is not away",
		);
		expect(whyNoEnginePass({ ...MAY, began: at(10, 1) })).toBe(
			"this sweep began at 10:01Z, outside 06:00Z to 10:00Z, and the person is not away",
		);
	});

	it("lets one ride at any hour while the person is away", () => {
		expect(
			whyNoEnginePass({ ...MAY, began: at(15), away: true }),
		).toBeUndefined();
	});

	it("holds one beside an armed act, away or not", () => {
		expect(
			whyNoEnginePass({ ...MAY, away: true, armed: "an armed switch" }),
		).toBe("the machine has an armed switch");
	});

	it("holds one within three minutes of a switch, and lets it go at three", () => {
		const within = { ...MAY, switched: MAY.now - 3 * 60 * 1000 + 1 };
		expect(whyNoEnginePass(within)).toBe(
			"the machine switched or took an install within three minutes",
		);
		expect(
			whyNoEnginePass({ ...MAY, switched: MAY.now - 3 * 60 * 1000 }),
			"at three minutes",
		).toBeUndefined();
		expect(
			whyNoEnginePass({ ...MAY, switched: MAY.now + 60_000 }),
			"a switch dated ahead of the clock",
		).toBe("the machine switched or took an install within three minutes");
	});
});

it("reads a switch from the system's link and the one a harness is laid under", () => {
	expect(SWITCH_LINKS).toEqual(["/run/current-system", LAID_HARNESS]);
});

describe("lastSwitched", () => {
	let root = "";
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "engine-pass-when-"));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	it("says when a link was put in place, whatever it leads to", () => {
		const before = Date.now();
		symlinkSync("/nowhere/at/all", join(root, "system"));

		const switched = lastSwitched([join(root, "absent"), join(root, "system")]);

		expect(switched, "the link's own date").toBeGreaterThanOrEqual(
			before - 2_000,
		);
		expect(switched, "and no later than now").toBeLessThanOrEqual(
			Date.now() + 2_000,
		);
	});

	it("says nothing where none of the links stands", () => {
		expect(lastSwitched([join(root, "absent")])).toBeUndefined();
	});
});
