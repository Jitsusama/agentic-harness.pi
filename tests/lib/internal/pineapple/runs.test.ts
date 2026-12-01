/**
 * Where the words a wrapper runs begin, and the wrappers left whole for
 * `runs` to read each way.
 */
import { describe, expect, it } from "vitest";
import { unwrapped } from "../../../../lib/internal/pineapple/runs.ts";

describe("unwrapped", () => {
	it("reads past a wrapper, env or su given whole options", () => {
		expect(unwrapped(["time", "--output", "f", "pi"])).toEqual(["pi"]);
		expect(unwrapped(["env", "--unset", "A", "pi"])).toEqual(["pi"]);
		expect(unwrapped(["su", "--shell", "/bin/sh", "joel"])).toEqual(["sh"]);
	});

	it("leaves one given a shortened valued option whole, for runs to read each way", () => {
		for (const argv of [
			["time", "--out", "f", "pi"],
			["env", "--un", "A", "pi"],
			["su", "--sh", "/bin/sh", "joel"],
		]) {
			expect(unwrapped(argv), argv.join(" ")).toEqual(argv);
			// Behind another wrapper, from where that one ends.
			expect(unwrapped(["nohup", ...argv]), `nohup ${argv.join(" ")}`).toEqual(
				argv,
			);
		}
	});
});
