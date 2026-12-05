import { describe, expect, it } from "vitest";
import { coresSaidOf } from "../../../../lib/internal/priority/cores-said.ts";

describe("the cores a heavy step says it will use", () => {
	const home = "/home/j";
	const where = { cwd: `${home}/src/core.nix`, home };

	it("reads a whole number set for the heavy step, or exported before it", () => {
		expect(coresSaidOf("PI_HEAVY_CORES=24 cargo test", where)).toBe(24);
		expect(coresSaidOf("env PI_HEAVY_CORES=1 cargo build", where)).toBe(1);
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
			coresSaidOf("PI_HEAVY_CORES=8 echo hi; cargo build", where),
		).toBeUndefined();
		// No step here is heavy, so there is no step to read it at.
		expect(coresSaidOf("PI_HEAVY_CORES=8 echo hi", where)).toBeUndefined();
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
