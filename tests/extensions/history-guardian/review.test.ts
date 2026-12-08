import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	destructiveHistoryGuardian,
	findHistoryMatches,
	type HistoryFindings,
	riskyHistoryGuardian,
} from "../../../extensions/history-guardian/review.ts";
import { indexBehind } from "../../../lib/core/work/stale-index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	goAway,
	heldCalls,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { fakeExec } from "../../support/fake-exec.ts";
import { commandsIn, refusal } from "../../support/index-found.ts";

type Ctx = Parameters<typeof riskyHistoryGuardian.review>[1];
const ctx = { hasUI: false } as unknown as Ctx;

let reports: GuardReport[] = [];
beforeEach(() => {
	reports = [];
	setGuardReportSink((r) => reports.push(r));
});

function parsedBy(
	guardian: typeof riskyHistoryGuardian,
	command: string,
): HistoryFindings {
	const parsed = guardian.parse(command);
	if (!parsed) throw new Error(`nothing found in ${command}`);
	return parsed;
}

describe("finding history commands", () => {
	it("finds a reset chained after a rebase", () => {
		const severities = findHistoryMatches(
			"git rebase main && git reset --hard origin/main",
		).map((m) => m.severity);

		expect(severities).toEqual(["risky", "irrecoverable"]);
	});

	// A way out this guard refuses is one the seat told of it can't
	// take: the first the record's net named held a hard reset.
	it("finds nothing in the commands a record names to bring a stale index up", async () => {
		const one = "1".repeat(40);
		const { exec } = fakeExec([
			{ when: ["--diff-filter=D"] },
			{ when: ["diff", "--cached"], stdout: "out/theirs.ts\0" },
			{ when: ["rev-parse", "--show-toplevel"], stdout: "/trees/one\n" },
			{
				when: ["ls-files"],
				stdout: `S 100644 ${one} 0\tout/theirs.ts\0`,
			},
			{ when: ["write-tree"], stdout: `${one}\n` },
			{
				when: ["log", "--first-parent"],
				stdout: `${"b".repeat(40)} ${"2".repeat(40)}\n${"a".repeat(40)} ${one}\n`,
			},
			{
				when: ["read-tree"],
				code: 128,
				stderr: "error: Entry 'in/a.ts' not uptodate. Cannot merge.\n",
			},
		]);

		const commands = commandsIn(refusal(await indexBehind(exec, "/trees/one")));

		expect(commands).toHaveLength(5);
		expect(commands.flatMap((command) => findHistoryMatches(command))).toEqual(
			[],
		);
	});

	it("finds nothing in the command a record names to put a file back before a bringing up", async () => {
		const one = "1".repeat(40);
		const { exec } = fakeExec([
			{ when: ["--diff-filter=D"] },
			{ when: ["diff", "--cached"], stdout: "out/theirs.ts\0in/gone.ts\0" },
			{ when: ["rev-parse", "--show-toplevel"], stdout: "/trees/one\n" },
			{
				when: ["ls-files"],
				stdout: `S 100644 ${one} 0\tout/theirs.ts\0H 100644 ${one} 0\tin/gone.ts\0`,
			},
			{ when: ["write-tree"], stdout: `${one}\n` },
			{
				when: ["log", "--first-parent"],
				stdout: `${"b".repeat(40)} ${"2".repeat(40)}\n${"a".repeat(40)} ${one}\n`,
			},
			{ when: ["ls-tree"], stdout: "in/gone.ts\0" },
		]);

		const commands = commandsIn(refusal(await indexBehind(exec, "/trees/one")));

		expect(commands).toEqual(["git checkout-index -- FILE"]);
		expect(findHistoryMatches("git checkout-index -- in/gone.ts")).toEqual([]);
	});

	it("ignores a command named inside a commit message", () => {
		expect(
			findHistoryMatches('git commit -m "never git reset --hard here"'),
		).toEqual([]);
	});

	it("sends each severity to its own guardian", () => {
		const command = "git rebase main && git reset --hard origin/main";

		expect(
			riskyHistoryGuardian.detect(command),
			"the risky guardian takes the rebase",
		).toBe(true);
		expect(
			destructiveHistoryGuardian.detect(command),
			"the destructive guardian takes the hard reset",
		).toBe(true);
		expect(
			destructiveHistoryGuardian.detect("git rebase main"),
			"the destructive guardian leaves a rebase alone",
		).toBe(false);
	});
});

describe("a risky command", () => {
	it("is reported and runs outside block", async () => {
		const result = await riskyHistoryGuardian.review(
			parsedBy(riskyHistoryGuardian, "git rebase main"),
			ctx,
			"redirect",
		);

		expect(result).toBeUndefined();
		expect(reports.map((r) => [r.guard, r.kind])).toEqual([
			["history", "shown"],
		]);
	});

	it("is held, not run, while the person is away and it blocks", async () => {
		declareGuards(GUARDS.history);
		setSessionMode(GUARDS.history.name, "block");
		goAway("finish the plan");
		try {
			const result = await riskyHistoryGuardian.review(
				parsedBy(riskyHistoryGuardian, "git rebase main"),
				ctx,
				"block",
			);

			expect(result).toMatchObject({ block: true });
			expect(heldCalls().map((h) => h.guard)).toEqual(["history"]);
		} finally {
			resetAway();
			restoreSessionModes({});
		}
	});
});

describe("an irrecoverable command", () => {
	// Switched as a session switches it, which is where a refusal reads it.
	beforeEach(() => setSessionMode(GUARDS.historyDestructive.name, "block"));
	afterEach(() => restoreSessionModes({}));

	it("is refused with the safe form in block mode", async () => {
		const result = await destructiveHistoryGuardian.review(
			parsedBy(destructiveHistoryGuardian, "git reset --hard"),
			ctx,
			"block",
		);

		expect(result && "reason" in result && result.reason).toMatch(
			/git reset --keep/,
		);
		expect(result && "reason" in result && result.reason).toMatch(
			/\/guards history-destructive off/,
		);
	});

	it("never offers a stash, which the stash guard refuses", async () => {
		for (const command of [
			"git reset --hard",
			"git clean -fd",
			"git checkout -- .",
		]) {
			const result = await destructiveHistoryGuardian.review(
				parsedBy(destructiveHistoryGuardian, command),
				ctx,
				"block",
			);

			expect(result, command).toMatchObject({ block: true });
			expect(
				result && "reason" in result && result.reason,
				command,
			).not.toMatch(/git stash/);
		}
	});

	it("is reported and runs when its guard is off", async () => {
		const result = await destructiveHistoryGuardian.review(
			parsedBy(destructiveHistoryGuardian, "git branch -D old"),
			ctx,
			"off",
		);

		expect(result).toBeUndefined();
		expect(reports.map((r) => r.kind)).toEqual(["waved"]);
	});

	it("leases a bare force push instead of refusing it", async () => {
		const result = await destructiveHistoryGuardian.review(
			parsedBy(
				destructiveHistoryGuardian,
				"git fetch && git push --force origin topic",
			),
			ctx,
			"block",
		);

		expect(result).toEqual({
			rewrite: "git fetch && git push --force-with-lease origin topic",
		});
		expect(reports.map((r) => r.kind)).toEqual(["fixed"]);
	});

	it("refuses a chain when any part of it has no safe rewrite", async () => {
		const result = await destructiveHistoryGuardian.review(
			parsedBy(
				destructiveHistoryGuardian,
				"git push -f origin topic && git clean -fd",
			),
			ctx,
			"block",
		);

		expect(result).toMatchObject({ block: true });
	});
});
