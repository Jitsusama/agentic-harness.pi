/**
 * Where an `elsewhere run` runs: refused on the person's own machine
 * once it would stay there, naming a cloud room, and left alone where it
 * leaves, where elsewhere itself refuses it, and on every other machine.
 */

import { describe, expect, it } from "vitest";
import {
	elsewhereHereRefusal,
	elsewhereKindsOf,
	elsewhereRunsOf,
} from "../../../../lib/internal/priority/elsewhere-here.ts";

/** optimus, on a quest, with elsewhere placing every kind far, or here. */
const placed = (far: boolean, quest: string | null = "QEST-1") => ({
	machine: "optimus",
	...(quest === null ? {} : { quest }),
	placedFar: () => far,
});
const FAR = placed(true);
const HERE = placed(false);

const RUN = "elsewhere run harness-check -- pnpm typecheck";

describe("an elsewhere run on the person's machine", () => {
	it("goes ahead where elsewhere places it on another machine", () => {
		expect(elsewhereHereRefusal(RUN, FAR)).toBeUndefined();
	});

	it("is refused where mycelium places it here, naming the kind and a room", () => {
		const refusal = elsewhereHereRefusal(RUN, HERE);

		expect(refusal).toContain("would run on optimus");
		expect(refusal).toContain("mycelium places a harness-check job here now");
		expect(refusal).toContain("bash scripts/lent-check.sh");
		expect(refusal).toContain("mesh_sprout");
	});

	it("is refused from a session on no quest, which nothing carries", () => {
		expect(elsewhereHereRefusal(RUN, placed(true, null))).toContain(
			"this session is on no quest",
		);
	});

	it("is refused when told to stay, wherever elsewhere would place it", () => {
		for (const command of [
			"elsewhere run harness-check --here -- pnpm typecheck",
			"elsewhere run harness-check --lasts 20m --here -- pnpm exec vitest run tests/x",
			'elsewhere run harness-check "--here" -- pnpm typecheck',
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
			);
		}
	});

	it("is refused when the command changes what elsewhere reads, so where it goes can't be told", () => {
		for (const command of [
			`PI_QUEST= ${RUN}`,
			`export PATH=/tmp/bin:$PATH; ${RUN}`,
			`unset PI_QUEST && ${RUN}`,
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"would run on optimus",
			);
		}
	});

	it("is read past what it runs under, in a later step and in a shell's body", () => {
		for (const command of [
			"timeout 600 elsewhere run harness-check --here -- pnpm typecheck",
			"nice -n 19 elsewhere run harness-check --here -- pnpm typecheck",
			"cd ~/src/harness && elsewhere run harness-check --here -- pnpm typecheck",
			"git status --short; elsewhere run harness-check --here -- pnpm typecheck 2>&1 | tail -5",
			"bash -c 'elsewhere run harness-check --here -- pnpm typecheck'",
			"env CI=1 elsewhere run harness-check --here -- pnpm typecheck",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
			);
		}
	});

	it("is refused when the shell works part of it out first, asking for it plain", () => {
		for (const command of [
			"elsewhere run harness-check $WHERE -- pnpm typecheck",
			"elsewhere run harness-check -- pnpm exec vitest run $(git diff --name-only)",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"write the run plain",
			);
		}
	});

	it("goes ahead told `--there`, which elsewhere never makes here", () => {
		expect(
			elsewhereHereRefusal(
				"elsewhere run harness-check --there -- pnpm typecheck",
				HERE,
			),
		).toBeUndefined();
	});

	it("leaves alone what makes no job: a question, a run elsewhere refuses, and a mention", () => {
		for (const command of [
			"elsewhere where harness-check",
			"elsewhere kinds --json",
			"elsewhere run harness-check",
			"elsewhere --help",
			'echo "elsewhere run harness-check --here -- pnpm typecheck"',
			"git commit -m 'elsewhere run harness-check --here -- x'",
			"rg -n 'elsewhere run' docs",
		]) {
			expect(elsewhereHereRefusal(command, HERE), command).toBeUndefined();
		}
	});

	it("says nothing on any other machine", () => {
		for (const machine of ["v2s-gcp-provider-pur3w9-1796380160", "penelope"]) {
			expect(
				elsewhereHereRefusal(
					"elsewhere run harness-check --here -- pnpm typecheck",
					{ machine, placedFar: () => false },
				),
				machine,
			).toBeUndefined();
		}
	});

	it("quotes a long run cut short", () => {
		const long = `elsewhere run harness-check --here -- pnpm exec vitest run ${"tests/a-long-path ".repeat(20)}`;

		const refusal = elsewhereHereRefusal(long, FAR) ?? "";

		expect(refusal).toContain("...` would run on optimus");
		expect(refusal.indexOf("`", 1), "the quoted run's length").toBe(121);
	});
});

describe("the runs a command makes", () => {
	it("are each read once, with the kind each names", () => {
		const command =
			"elsewhere run harness-check -- pnpm typecheck && timeout 900 elsewhere run model-check -- tla-rs Spec.tla; elsewhere run harness-check -- pnpm typecheck";

		expect(elsewhereRunsOf(command).map((words) => words[2])).toEqual([
			"harness-check",
			"model-check",
		]);
		expect(elsewhereKindsOf(command)).toEqual(["harness-check", "model-check"]);
		expect(elsewhereKindsOf("ls")).toEqual([]);
	});
});
