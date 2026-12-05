/**
 * The code a pi exits with as parked is armed by one listener, and a
 * saying of it is taken back alone: a seat that armed its exit only
 * while it asked its node takes back nothing a park armed.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	exitWith,
	takeBackExit,
} from "../../../../lib/internal/session/parked-exit.ts";

/** The exit listeners armed since the file loaded, beside whatever stood. */
const before = process.listenerCount("exit");
const armed = () => process.listenerCount("exit") - before;

/** What the process would exit with, were its exit listeners run now. */
function exitsWith(): number | string | undefined {
	const was = process.exitCode;
	try {
		process.exitCode = undefined;
		for (const listener of process.listeners("exit").slice(before)) {
			(listener as () => void)();
		}
		return process.exitCode ?? undefined;
	} finally {
		process.exitCode = was;
	}
}

afterEach(() => {
	takeBackExit();
});

describe("the code a pi exits with as parked", () => {
	it("is armed by one listener however often it is said, and taken back whole", () => {
		exitWith(75);
		exitWith(75);

		expect(armed()).toBe(1);
		expect(exitsWith()).toBe(75);
		takeBackExit();
		expect(armed()).toBe(0);
		expect(exitsWith()).toBeUndefined();
	});

	it("is taken back by the saying that armed it", () => {
		const back = exitWith(75);

		back();

		expect(armed()).toBe(0);
		back();
		expect(armed()).toBe(0);
	});

	it("stands as it was said before, once a later saying is taken back", () => {
		exitWith(75);
		const back = exitWith(79);
		expect(exitsWith()).toBe(79);

		back();

		expect(armed()).toBe(1);
		expect(exitsWith()).toBe(75);
	});

	it("is left as a later saying armed it, where an earlier one is taken back", () => {
		const back = exitWith(79);
		exitWith(75);

		back();

		expect(armed()).toBe(1);
		expect(exitsWith()).toBe(75);
	});

	it("is not armed again by a saying taken back after everything was", () => {
		exitWith(75);
		const back = exitWith(79);
		takeBackExit();

		back();

		expect(armed()).toBe(0);
	});
});
