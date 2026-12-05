/**
 * What a watch of one change asks a node's receptors for, and what it
 * takes their word to mean: only a change plainly said open, its checks
 * plainly said running, is left unread.
 */

import { describe, expect, it } from "vitest";
import type { Sensed, Told } from "../../../lib/mesh/sensed.ts";
import {
	changeSense,
	changeStillOpen,
	checksStillRun,
} from "../../../lib/mesh/sensed-change.ts";

const UNIT = "changes/github.com/shop/app/7";

/** A record telling of `units` as a node's tray holds it. */
function sensed(...units: Partial<Told>[]): Sensed {
	return {
		want: "sense@2026-12-05T14:00:00Z",
		state: "taken",
		told: units.map((told) => ({
			unit: UNIT,
			at: "2026-12-05T14:00:01Z",
			changed: [],
			fields: {},
			...told,
		})),
		unread: 0,
	};
}

describe("the sense a watch of a change goes by", () => {
	it("wants word when its checks, its state or its place in a queue moves", () => {
		expect(changeSense(UNIT)).toBe(`${UNIT} on=checks,state,queue`);
	});
});

describe("whether a change's checks still run, by the node's word", () => {
	const running = { checks: ["pending"], state: ["open"] };

	it("is so for an open change whose checks are pending", () => {
		expect(
			checksStillRun(sensed({ fields: running }), UNIT),
			"its checks still run",
		).toBe(true);
	});

	it.each([
		["its checks passed", { checks: ["passing"], state: ["open"] }],
		["its checks failed", { checks: ["failing"], state: ["open"] }],
		["it has no checks", { checks: ["none"], state: ["open"] }],
		["it merged under them", { checks: ["pending"], state: ["merged"] }],
		["its checks are left out", { state: ["open"] }],
		["its state is left out", { checks: ["pending"] }],
		["a field holds two words", { checks: ["pending", "x"], state: ["open"] }],
	])("is not so where %s", (_what, fields) => {
		expect(
			checksStillRun(sensed({ fields }), UNIT),
			"its checks still run",
		).toBe(false);
	});

	it("is not so where some of what it held was left out", () => {
		const record = sensed({ fields: running, cut: true });

		expect(checksStillRun(record, UNIT), "its checks still run").toBe(false);
	});

	it("is not so where the record tells of another change alone", () => {
		const record = sensed({ unit: `${UNIT}8`, fields: running });

		expect(checksStillRun(record, UNIT), "its checks still run").toBe(false);
		expect(checksStillRun(sensed(), UNIT), "its checks still run").toBe(false);
	});
});

describe("whether a change is still open, by the node's word", () => {
	it("is so for one said open, whatever else it holds", () => {
		const record = sensed({ fields: { state: ["open"], queue: ["queued"] } });

		expect(changeStillOpen(record, UNIT), "it is still open").toBe(true);
	});

	it.each([
		["it merged", { state: ["merged"] }],
		["it closed", { state: ["closed"] }],
		["its state is left out", { queue: ["ejected"] }],
		["its state holds two words", { state: ["open", "merged"] }],
	])("is not so where %s", (_what, fields) => {
		expect(changeStillOpen(sensed({ fields }), UNIT), "it is still open").toBe(
			false,
		);
	});

	it("is not so where some of what it held was left out", () => {
		const record = sensed({ fields: { state: ["open"] }, cut: true });

		expect(changeStillOpen(record, UNIT), "it is still open").toBe(false);
	});

	it("is not so where the record tells of another change alone", () => {
		const record = sensed({ unit: `${UNIT}8`, fields: { state: ["open"] } });

		expect(changeStillOpen(record, UNIT), "it is still open").toBe(false);
		expect(changeStillOpen(sensed(), UNIT), "it is still open").toBe(false);
	});
});
