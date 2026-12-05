/**
 * Where an `elsewhere run` runs: refused on the person's own machine
 * once it would stay there, naming a cloud room, and left alone where it
 * leaves, where elsewhere itself refuses it, and on every other machine.
 */

import { describe, expect, it } from "vitest";
import {
	elsewhereHereRefusal,
	elsewhereRunsOf,
	namesElsewhere,
} from "../../../../lib/internal/priority/elsewhere-here.ts";

/** optimus, on a quest, with elsewhere placing every kind far, or here. */
const placed = (far: boolean | undefined, quest: string | null = "QEST-1") => ({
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

	it("is refused where elsewhere gave no answer, said as none and not as placed here", () => {
		const refusal = elsewhereHereRefusal(RUN, placed(undefined));

		expect(refusal).toContain(
			"elsewhere didn't say where it places a harness-check job",
		);
		expect(refusal).not.toContain("mycelium places");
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
			// Escaped, which reaches the reading with its backslashes on.
			"elsewhere run harness-check \\-\\-here -- pnpm typecheck",
			"elsewhere run harness-check --he\\re -- pnpm typecheck",
			// Outranks a word to leave.
			"elsewhere run harness-check --there --here -- pnpm typecheck",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
			);
		}
	});

	it("is refused when the command names what elsewhere reads, so where it goes can't be told", () => {
		for (const command of [
			`PI_QUEST= ${RUN}`,
			`export PATH=/tmp/bin:$PATH; ${RUN}`,
			`unset PI_QUEST && ${RUN}`,
			`echo $PATH; ${RUN}`,
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"the command names PI_QUEST or PATH, or changes HOME",
			);
		}
	});

	it("is refused under what may not hand it its quest, naming it", () => {
		for (const [command, under] of [
			[`env -i ${RUN}`, "env"],
			[`env -u PI_SESSION ${RUN}`, "env"],
			[`env CI=1 --ignore-environment ${RUN}`, "env"],
			[`systemd-run --user --scope ${RUN}`, "systemd-run"],
			[`sudo -E ${RUN}`, "sudo"],
		] as const) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				`runs something under \`${under}\`, which may not hand the run its quest`,
			);
		}
	});

	it("goes ahead under an env that only sets, and with the job's own options", () => {
		for (const command of [
			`env CI=1 ${RUN}`,
			"elsewhere run harness-check -- env -i pnpm typecheck",
			"elsewhere run harness-check -- grep -i -u env docs",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toBeUndefined();
		}
	});

	it("is read as the one line the shell makes of a line continued with a backslash", () => {
		for (const command of [
			"elsewhere run harness-check --here \\\n  -- pnpm typecheck",
			"elsewhere run harness-check \\\n  --here -- pnpm typecheck",
			"elsewhere run \\\r\n harness-check --here \\\r\n -- pnpm typecheck",
			"else\\\nwhere run harness-check --here -- pnpm typecheck",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
			);
		}
		expect(
			elsewhereHereRefusal(
				"elsewhere run harness-check \\\n  -- pnpm typecheck",
				HERE,
			),
		).toContain("mycelium places a harness-check job here now");
	});

	it("is read with its `--` and its name however they are quoted", () => {
		for (const command of [
			"elsewhere run harness-check --here \\-- pnpm typecheck",
			'elsewhere run harness-check --here "--" pnpm typecheck',
			'e"lse"where run harness-check --here -- pnpm typecheck',
			"'elsewhere' run harness-check --here -- pnpm typecheck",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
			);
		}
	});

	it("is read in a substitution of a step that only looks", () => {
		for (const command of [
			'echo "$(elsewhere run harness-check --here -- pnpm typecheck)"',
			"printf '%s\\n' $(elsewhere run harness-check --here -- pnpm typecheck)",
			"tail -5 <(elsewhere run harness-check --here -- pnpm typecheck 2>&1)",
			"out=$(elsewhere run harness-check --here -- pnpm typecheck)",
			"find . -name '*.ts' -exec elsewhere run harness-check --here -- pnpm typecheck \\;",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"it asks for `--here`",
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

	it("is refused when the shell works its kind or an option out first, asking for them plain", () => {
		for (const command of [
			"elsewhere run harness-check $WHERE -- pnpm typecheck",
			"elsewhere run $KIND -- pnpm typecheck",
			"elsewhere run harness-check --lasts $(cat lasts) -- pnpm typecheck",
			"elsewhere run harness-check $WHERE --there -- pnpm typecheck",
		]) {
			expect(elsewhereHereRefusal(command, FAR), command).toContain(
				"write them plain",
			);
		}
	});

	it("goes ahead with the shell working out the job's own words, which say nothing of where", () => {
		expect(
			elsewhereHereRefusal(
				"elsewhere run harness-check -- pnpm exec vitest run $(git diff --name-only)",
				FAR,
			),
		).toBeUndefined();
	});

	it("goes ahead told `--there`, which elsewhere never makes here, whatever else holds", () => {
		for (const [command, where] of [
			["elsewhere run harness-check --there -- pnpm typecheck", HERE],
			[
				"elsewhere run harness-check --there -- pnpm typecheck",
				placed(false, null),
			],
			[
				"elsewhere run harness-check --there -- pnpm typecheck",
				placed(undefined),
			],
			[
				"PI_QUEST= elsewhere run harness-check --lasts 20m --there -- pnpm typecheck",
				HERE,
			],
			["elsewhere run harness-check --there -- echo $(date)", HERE],
		] as const) {
			expect(elsewhereHereRefusal(command, where), command).toBeUndefined();
		}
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
			"echo elsewhere run harness-check --here -- pnpm typecheck",
			"which elsewhere",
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
	});

	it("are looked for only in a command that names elsewhere, however it is written", () => {
		for (const command of [
			"elsewhere where harness-check",
			'e"lse"where run x -- y',
			"else\\\nwhere run x -- y",
		]) {
			expect(namesElsewhere(command), command).toBe(true);
		}
		expect(
			namesElsewhere("git status"),
			"a command that names it nowhere",
		).toBe(false);
	});
});
