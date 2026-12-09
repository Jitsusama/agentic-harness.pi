/**
 * The unit and process lanes can run in one vitest, whatever number of
 * files the process lane is given to run at once.
 *
 * vitest refuses to start where two projects in one group differ in
 * their workers, and runs no test at all; a project of one worker in
 * the first group is the exception, set aside to run after the rest.
 * A lent builder's check runs both lanes in one vitest,
 * so until the process lane had a group of its own that check could
 * only run it a file at a time: about 52 minutes for a change that
 * reaches every test, against under 12 for the two lanes run apart on
 * the same cores (9 December).
 *
 * These cases read the config against vitest's rule as its
 * `groupSpecs` holds it; tests/setup/lanes-start-together.test.ts
 * starts vitest itself on both lanes.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../../../scripts/gate-there-run.sh";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.doUnmock("node:os");
	vi.resetModules();
});

/** The cores of the room the sixteen were measured on. */
const MEASURED_CORES = 88;

/** What a lane's project says of how it runs beside the others. */
interface Lane {
	name: string;
	workers: number;
	group: number;
}

/**
 * The config's lanes where `PI_HOST_WORKERS` is `count`, or unset, on a
 * machine of `cores`.
 */
async function lanes(
	count: string | undefined,
	cores: number = MEASURED_CORES,
): Promise<Lane[]> {
	vi.stubEnv("PI_HOST_WORKERS", count);
	vi.resetModules();
	vi.doMock("node:os", async (original) => ({
		...(await original<typeof import("node:os")>()),
		cpus: () => new Array(cores).fill({}),
	}));
	const { default: config } = await import("../../../vitest.config.ts");
	const read: Lane[] = [];
	for (const project of config.test?.projects ?? []) {
		if (typeof project !== "object" || !("test" in project)) continue;
		read.push({
			name: String(project.test?.name),
			workers: Number(project.test?.maxWorkers),
			group: project.test?.sequence?.groupOrder ?? 0,
		});
	}
	return read;
}

/**
 * The pairs of lanes vitest would refuse to run in one group, as its
 * `groupSpecs` reads them.
 */
function refused(read: readonly Lane[]): string[] {
	const grouped = read.filter((lane) => lane.group > 0 || lane.workers > 1);
	const pairs: string[] = [];
	for (const [at, one] of grouped.entries())
		for (const other of grouped.slice(at + 1))
			if (one.group === other.group && one.workers !== other.workers)
				pairs.push(`${one.name} and ${other.name}`);
	return pairs;
}

describe("the lanes of one vitest", () => {
	it("are the unit lane and the process lane", async () => {
		const read = await lanes(undefined);

		expect(read.map((lane) => lane.name)).toEqual(["unit", "process"]);
	});

	it("run in one group where the process lane runs a file at a time", async () => {
		const read = await lanes(undefined);

		expect(read.map((lane) => lane.workers)[1]).toBe(1);
		expect(read.map((lane) => lane.group)).toEqual([0, 0]);
		expect(refused(read)).toEqual([]);
	});

	it("run the process lane in a group of its own where it is given files to run at once", async () => {
		const read = await lanes("5");

		expect(read.map((lane) => lane.workers)[1]).toBe(5);
		expect(refused(read)).toEqual([]);
		expect(read.map((lane) => lane.group)).toEqual([0, 1]);
	});

	// A lent check names a file for each two cores, 96 on a lender of
	// 192, and each process file starts hosts of its own, so the config
	// holds the count whatever is named.
	it("run at most sixteen process files at once on a machine of 64 cores or more, whatever count is named", async () => {
		const most = async (cores: number) =>
			(await lanes("96", cores)).map((lane) => lane.workers)[1];

		expect([await most(88), await most(64), await most(192)]).toEqual([
			16, 16, 16,
		]);
		expect((await lanes("96")).map((lane) => lane.group)).toEqual([0, 1]);
	});

	// Sixteen was measured where each file had more than five cores, and
	// eight where each had four (a lender of 32). Nothing measured a
	// file on fewer, so a smaller machine stays at eight.
	it("run at most eight where sixteen would leave a file fewer than four cores", async () => {
		const most = async (cores: number) =>
			(await lanes("96", cores)).map((lane) => lane.workers)[1];

		expect([await most(63), await most(32), await most(16)]).toEqual([8, 8, 8]);
	});

	// The gate says its cores to a room's door before it starts, and
	// the figure is the most host files it runs at once.
	it("are what a gate tells a room's door it takes", async () => {
		const said = /^GATE_CORES=(\d+)$/m.exec(
			readFileSync(
				join(import.meta.dirname, "../../../scripts/gate-there-run.sh"),
				"utf8",
			),
		)?.[1];

		expect(Number(said)).toBe(
			(await lanes("96")).map((lane) => lane.workers)[1],
		);
	});

	it("are told apart from a pair vitest would refuse", () => {
		const one = { name: "a", workers: 4, group: 0 };

		expect(refused([one, { ...one, name: "b", workers: 8 }])).toEqual([
			"a and b",
		]);
		expect(refused([one, { ...one, name: "b", workers: 1 }])).toEqual([]);
		expect(refused([one, { name: "b", workers: 8, group: 1 }])).toEqual([]);
	});
});
