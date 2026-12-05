import { describe, expect, it } from "vitest";
import { coresSaidOf } from "../../../../lib/internal/priority/cores-said.ts";
import {
	nextTurn,
	roomLeft,
	waitingInOrder,
	waitReasons,
} from "../../../../lib/internal/priority/next-turn.ts";
import { BUSY, job, NOW, ROOMY, startedAgo } from "./queue-line.ts";

describe("the cores a heavy step says it will use", () => {
	const home = "/home/j";
	const where = { cwd: `${home}/src/core.nix`, home };

	it("reads a whole number set for the heavy step, or exported before it", () => {
		expect(coresSaidOf("PI_HEAVY_CORES=24 cargo test", where)).toBe(24);
		expect(
			coresSaidOf("export PI_HEAVY_CORES=8; cd x && cargo build", where),
		).toBe(8);
		// The harness reads the words, so sudo's reset takes nothing from it.
		expect(coresSaidOf("PI_HEAVY_CORES=4 sudo cargo build", where)).toBe(4);
	});

	it("reads none where the step that does the heavy work sees none", () => {
		expect(coresSaidOf("cargo build", where)).toBeUndefined();
		// A plain assignment reaches the command only once exported.
		expect(coresSaidOf("PI_HEAVY_CORES=8; cargo build", where)).toBeUndefined();
		expect(
			coresSaidOf(
				"export PI_HEAVY_CORES=8; unset PI_HEAVY_CORES; cargo build",
				where,
			),
		).toBeUndefined();
		// Said for a light step, it says nothing of the heavy one after.
		expect(
			coresSaidOf("PI_HEAVY_CORES=8 git status; cargo build", where),
		).toBeUndefined();
		// Through `env` it is part of the work's name, by which the queue
		// knows work it has seen: read there, saying it would change a
		// job's turn, so it is not read.
		expect(
			coresSaidOf("env PI_HEAVY_CORES=1 cargo build", where),
		).toBeUndefined();
		// Heavy work in a shell's quoted word has no step to read it at.
		expect(
			coresSaidOf("PI_HEAVY_CORES=8 bash -c 'cargo build'", where),
		).toBeUndefined();
		// No step here is heavy, so there is no step to read it at.
		expect(coresSaidOf("PI_HEAVY_CORES=8 echo hi", where)).toBeUndefined();
	});

	it("reads a command of several heavy steps by all of them", () => {
		// The command runs under one job, so a step that said none leaves
		// the whole command's cores not said: the first step's number
		// would otherwise stand for a later step using every core.
		expect(
			coresSaidOf("PI_HEAVY_CORES=2 cargo build -p x && cargo test", where),
		).toBeUndefined();
		expect(
			coresSaidOf("cargo build && PI_HEAVY_CORES=2 cargo test", where),
		).toBeUndefined();
		// Where each says its own, the most any one uses at a time.
		expect(
			coresSaidOf(
				"PI_HEAVY_CORES=2 cargo build && PI_HEAVY_CORES=8 cargo test",
				where,
			),
		).toBe(8);
		expect(
			coresSaidOf("export PI_HEAVY_CORES=6; cargo build && cargo test", where),
		).toBe(6);
		expect(
			coresSaidOf(
				"PI_HEAVY_CORES=4 cargo build && PI_HEAVY_CORES=all cargo test",
				where,
			),
		).toBeUndefined();
	});

	it("gives no job its turn differently for the cores it said", () => {
		const jobs = (said: boolean) => {
			const cores = (count: number) => (said ? { cores: count } : {});
			return [
				job("runs", { started: startedAgo(120_000), ...cores(16) }),
				job("vm", { kind: "vm-test", ...cores(99) }),
				job("old", cores(1)),
				job("newer", { since: startedAgo(10_000), ...cores(12) }),
				job("timed", { kind: "benchmark", since: startedAgo(5_000) }),
			];
		};
		const tight = { ...ROOMY, availableGib: 1 };
		for (const room of [ROOMY, BUSY, tight]) {
			const read = (said: boolean) => ({
				next: nextTurn(jobs(said), room, NOW)?.id,
				order: waitingInOrder(jobs(said), NOW).map(({ id }) => id),
				left: roomLeft(jobs(said), room, NOW),
				reasons: [...waitReasons(jobs(said), room, NOW)],
			});
			expect(read(true), JSON.stringify(room)).toEqual(read(false));
		}
	});

	it("reads anything but a plain whole number from 1 as not said", () => {
		for (const said of [
			"0",
			"-4",
			"+4",
			"1.5",
			"08",
			"all",
			"",
			"4 ",
			"$N",
			"1e2",
			"99999",
		]) {
			expect(
				coresSaidOf(`PI_HEAVY_CORES='${said}' cargo build`, where),
				`said as ${JSON.stringify(said)}`,
			).toBeUndefined();
		}
	});
});
