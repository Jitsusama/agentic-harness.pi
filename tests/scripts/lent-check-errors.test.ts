/**
 * The lent check's reporter of errors outside any test: it writes their
 * count where LENT_CHECK_ERRORS names, with the test files they came
 * from beside it, and nothing where it names none.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import UnhandledErrors from "../../scripts/lent-check-errors.ts";

const made: string[] = [];
afterEach(() => {
	vi.unstubAllEnvs();
	for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});

/** A fresh folder, removed after the test. */
function place(): string {
	const folder = mkdtempSync(join(tmpdir(), "lent-check-errors-"));
	made.push(folder);
	return folder;
}

describe("lent-check-errors.ts", () => {
	it("writes how many errors the run raised outside its tests", () => {
		const file = join(place(), "errors");
		vi.stubEnv("LENT_CHECK_ERRORS", file);

		new UnhandledErrors().onTestRunEnd([], [new Error("a"), new Error("b")]);

		expect(readFileSync(file, "utf8")).toBe("2\n");
	});

	it("writes beside the count the test file each error came from, as the run's folder names it", () => {
		const file = join(place(), "errors");
		vi.stubEnv("LENT_CHECK_ERRORS", file);
		const from = Object.assign(new Error("a"), {
			VITEST_TEST_PATH: join(process.cwd(), "tests", "b.test.ts"),
		});

		new UnhandledErrors().onTestRunEnd([], [from, new Error("c")]);

		expect(readFileSync(`${file}.from`, "utf8")).toBe(
			`${join("tests", "b.test.ts")}\n?\n`,
		);
	});

	it("writes a run with none as none, so the check can tell it from one cut short", () => {
		const file = join(place(), "errors");
		vi.stubEnv("LENT_CHECK_ERRORS", file);

		new UnhandledErrors().onTestRunEnd([], []);

		expect(readFileSync(file, "utf8")).toBe("0\n");
	});

	it("writes nothing for a run outside the check", () => {
		const folder = place();
		vi.stubEnv("LENT_CHECK_ERRORS", "");

		new UnhandledErrors().onTestRunEnd([], [new Error("a")]);

		expect(existsSync(join(folder, "errors")), "no file written").toBe(false);
	});
});
