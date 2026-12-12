/**
 * What memory holds a walk of World's objects to: the lines the
 * desktop's switch stops on, MemAvailable and the person's programs all
 * stalling, not the machine's pressure every agent's own limit fills
 * (WCJQSG, 2 December).
 */

import { describe, expect, it } from "vitest";
import {
	LEAST_AVAILABLE_FOR_WALKS_GIB,
	MOST_FLOORS_FULL_FOR_WALKS,
	walkHeldByMemory,
} from "../../../../lib/internal/priority/bounds.ts";
import {
	MOST_MEMORY_PRESSURE,
	nextTurn,
	waitReasons,
} from "../../../../lib/internal/priority/queue.ts";
import { job, NOW, ROOMY } from "./queue-line.ts";

/** The desktop at 21:50Z on 2 December: pressed by the machine's figure. */
const PRESSED = {
	...ROOMY,
	availableGib: 8.4,
	memoryPressure: 55,
	memoryFullMinute: 0,
	floorsPressure: 0,
	floorsCpuPressure: 0,
	floorsMemoryFull: 0,
	memAvailableGib: 17.7,
};

const fetch = job("fetch", {
	kind: "world-walk",
	what: "git fetch origin main",
});
const build = job("build");

describe("memory's hold on a walk of World's objects", () => {
	it("lets a walk go while MemAvailable is past 12 GiB and the person's programs don't stall", () => {
		expect(PRESSED.memoryPressure, "the machine reads pressed").toBeGreaterThan(
			MOST_MEMORY_PRESSURE,
		);
		expect(walkHeldByMemory(PRESSED), "held by the switch's lines").toBe(false);
		expect(nextTurn([fetch], PRESSED, NOW)?.id, "the walk's turn").toBe(
			"fetch",
		);
		expect(
			nextTurn([fetch], { ...PRESSED, memoryFullMinute: 20 }, NOW)?.id,
			"the walk's turn with the machine stalling, short of thrashing",
		).toBe("fetch");
	});

	it("still holds a build by the machine's pressure, with the one heavy lane shut", () => {
		const stalled = { ...PRESSED, memoryFullMinute: 45 };
		expect(
			waitReasons([build], stalled, NOW).get("build"),
			"the build's wait",
		).toBe("memory");
	});

	it("holds a walk while MemAvailable is under 12 GiB", () => {
		const short = {
			...PRESSED,
			memAvailableGib: LEAST_AVAILABLE_FOR_WALKS_GIB - 0.5,
		};
		expect(walkHeldByMemory(short), "held").toBe(true);
		expect(
			waitReasons([fetch], short, NOW).get("fetch"),
			"the walk's wait",
		).toBe("memory");
	});

	it("holds a walk while the person's programs all stall past 1%", () => {
		const stalled = {
			...PRESSED,
			memoryPressure: 0,
			floorsMemoryFull: MOST_FLOORS_FULL_FOR_WALKS + 0.5,
		};
		expect(
			waitReasons([fetch], stalled, NOW).get("fetch"),
			"the walk's wait",
		).toBe("memory");
	});

	it("still lets a quick light push through while MemAvailable is short", () => {
		const push = job("push", {
			kind: "world-walk",
			walk: "push",
			what: "git push origin HEAD",
			quick: true,
			needsGib: 0.25,
		});
		const short = {
			...PRESSED,
			memAvailableGib: LEAST_AVAILABLE_FOR_WALKS_GIB - 0.5,
		};
		expect(nextTurn([push], short, NOW)?.id, "the push's turn").toBe("push");
	});

	it("holds a walk while the machine itself stalls, whatever MemAvailable says", () => {
		const thrashing = { ...PRESSED, memoryFullMinute: 45 };
		expect(
			waitReasons([fetch], thrashing, NOW).get("fetch"),
			"the walk's wait",
		).toBe("memory");
	});

	it("keeps the machine's rule for a walk where the switch's lines aren't read, as on a Mac", () => {
		const { floorsMemoryFull: _, memAvailableGib: __, ...mac } = PRESSED;
		expect(walkHeldByMemory(mac), "nothing read").toBeUndefined();
		expect(
			waitReasons([fetch], { ...mac, memoryFullMinute: 50 }, NOW).get("fetch"),
			"the walk's wait",
		).toBe("memory");
	});
});
