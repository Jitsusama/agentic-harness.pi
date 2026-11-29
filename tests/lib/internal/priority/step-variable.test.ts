import { describe, expect, it } from "vitest";
import {
	markedStepsOf,
	valuesAtSteps,
} from "../../../../lib/internal/priority/step-variable.ts";

/** The variable every case reads. */
const NAME = "PI_DUE_TO_START";

/** What `NAME` is for each of `command`'s steps, the shell giving `inherited`. */
const seen = (command: string, inherited?: string) =>
	valuesAtSteps(markedStepsOf(command), NAME, inherited);

describe("a variable as each step of a command sees it", () => {
	it("is what a step sets for its own command, and that step's alone", () => {
		expect(seen("PI_DUE_TO_START=+5 cargo build; cargo test")).toEqual([
			"+5",
			undefined,
		]);
		expect(seen("A=1 PI_DUE_TO_START=+5 B=2 cargo build")).toEqual(["+5"]);
		expect(seen("env PI_DUE_TO_START=+5 cargo build")).toEqual(["+5"]);
		expect(seen("timeout 600 env PI_DUE_TO_START=+5 cargo build")).toEqual([
			"+5",
		]);
		// Past a program that runs its next word, an assignment is that word.
		expect(seen("nice PI_DUE_TO_START=+5 cargo build")).toEqual([undefined]);
	});

	it("is what an earlier step exported, or assigned once exported", () => {
		expect(seen("export PI_DUE_TO_START=+5; cargo build")).toEqual([
			undefined,
			"+5",
		]);
		expect(
			seen("PI_DUE_TO_START=+5; export PI_DUE_TO_START; cargo build"),
		).toEqual([undefined, undefined, "+5"]);
		expect(
			seen("export PI_DUE_TO_START=+5; PI_DUE_TO_START=+7; cargo build"),
		).toEqual([undefined, "+5", "+7"]);
		// Assigned but never exported, the commands the shell runs see none.
		expect(seen("PI_DUE_TO_START=+5; cargo build")).toEqual([
			undefined,
			undefined,
		]);
	});

	it("is kept from the commands after an export -n", () => {
		expect(seen("export -n PI_DUE_TO_START; cargo build", "+5")).toEqual([
			"+5",
			undefined,
		]);
		expect(
			seen("export PI_DUE_TO_START=+5; export -n PI_DUE_TO_START; cargo build"),
		).toEqual([undefined, "+5", undefined]);
	});

	it("is gone after an unset, however it came", () => {
		expect(seen("unset PI_DUE_TO_START; cargo build", "+5")).toEqual([
			"+5",
			undefined,
		]);
		expect(
			seen("export PI_DUE_TO_START=+5; unset PI_DUE_TO_START; cargo build"),
		).toEqual([undefined, "+5", undefined]);
		// An unset of another name leaves it be.
		expect(seen("unset OTHER; cargo build", "+5")).toEqual(["+5", "+5"]);
	});

	it("is kept from a command env empties the environment for or takes it out of", () => {
		for (const env of [
			"env -i",
			"env -",
			"env --ignore-environment",
			"env -u PI_DUE_TO_START",
			"env -uPI_DUE_TO_START",
			"env --unset=PI_DUE_TO_START",
		]) {
			expect(seen(`${env} cargo build`, "+5"), env).toEqual([undefined]);
		}
		// What env sets after emptying it is what the command sees.
		expect(seen("env -i PI_DUE_TO_START=+7 cargo build", "+5")).toEqual(["+7"]);
		expect(seen("env -u OTHER cargo build", "+5")).toEqual(["+5"]);
	});

	it("is not what a subshell exported, once the subshell ends", () => {
		expect(seen("(export PI_DUE_TO_START=+5); cargo build")).toEqual([
			undefined,
			undefined,
		]);
		expect(seen("(PI_DUE_TO_START=+5 cargo build)")).toEqual(["+5"]);
	});

	it("is what the shell gives the command, inherited, until a step changes it", () => {
		expect(seen("cd x && cargo build", "+5")).toEqual(["+5", "+5"]);
		expect(seen("PI_DUE_TO_START=+7 cargo build", "+5")).toEqual(["+7"]);
		// An inherited variable is exported, so a plain assignment reaches.
		expect(seen("PI_DUE_TO_START=+7; cargo build", "+5")).toEqual(["+5", "+7"]);
		expect(seen("cargo build")).toEqual([undefined]);
	});

	it("is read off steps whose lines a backslash joins", () => {
		expect(seen("PI_DUE_TO_START=+5 \\\n cargo build")).toEqual(["+5"]);
	});
});
