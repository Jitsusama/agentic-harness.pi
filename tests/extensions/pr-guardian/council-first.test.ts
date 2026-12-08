/**
 * A shell gh pr that asks people to look goes to review_offer, which
 * waits for our own council; one that asks nobody goes through.
 *
 * review_offer holds every door it has until a council of ours has read
 * the change, and the shell had the same doors beside it. Each case runs
 * through the gate as pi runs it: the quoted data stripped for
 * detection, the fail-closed check, then the reading and the refusal.
 */

import { afterEach, describe, expect, it } from "vitest";
import { councilFirstGuardian } from "../../../extensions/pr-guardian/council-first.ts";
import prGuardianExtension from "../../../extensions/pr-guardian/index.ts";
import { registerGuardian } from "../../../lib/guardian/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Verdict = { block?: boolean; reason?: string } | undefined;
type ToolCall = (event: unknown, ctx: unknown) => Promise<Verdict>;

/** The tool_call handlers a registration left on a fake pi, in order. */
function toolCalls(pi: ReturnType<typeof fakePi>): ToolCall[] {
	return (pi.recorded.handlers.get("tool_call") ?? []) as ToolCall[];
}

/** A bash call carrying `command`, as pi hands it to a handler. */
function bash(command: string) {
	return {
		type: "tool_call",
		toolCallId: "t1",
		toolName: "bash",
		input: { command },
	};
}

/** The council-first guard as pi runs it, headless. */
function gate(): (command: string) => Promise<Verdict> {
	const pi = fakePi();
	registerGuardian(pi, councilFirstGuardian, {
		declaration: GUARDS.councilFirst,
		enforceWithoutUI: true,
	});
	const [handler] = toolCalls(pi);
	if (!handler) throw new Error("no tool_call handler registered");
	return (command) => handler(bash(command), { hasUI: false });
}

afterEach(() => {
	restoreSessionModes({});
	setGuardReportSink(undefined);
});

describe("a shell gh pr that asks people to look", () => {
	const asking: [command: string, move: string, instead: string][] = [
		[
			"gh pr create --title T --body B",
			"without --draft",
			"propose with draft",
		],
		["gh pr create --fill", "without --draft", "propose with draft"],
		["gh pr new --fill", "without --draft", "propose with draft"],
		[
			"gh pr create --draft=false --fill",
			"without --draft",
			"propose with draft",
		],
		["gh pr create -d=false --fill", "without --draft", "propose with draft"],
		[
			"gh pr create --title --draft --fill",
			"without --draft",
			"propose with draft",
		],
		[
			"gh pr create --fill # not --draft yet",
			"without --draft",
			"propose with draft",
		],
		[
			"gh pr create --draft --reviewer evan --fill",
			"--reviewer",
			"then review_offer reviewers",
		],
		[
			"gh pr create -d -r evan --fill",
			"--reviewer",
			"then review_offer reviewers",
		],
		["gh pr create -dfr evan", "--reviewer", "then review_offer reviewers"],
		["gh pr ready 1797", "gh pr ready", "review_offer ready"],
		["gh pr ready 1797 --undo=false", "gh pr ready", "review_offer ready"],
		[
			"gh pr -R Jitsusama/agentic-harness.pi ready 1797",
			"gh pr ready",
			"review_offer ready",
		],
		['gh pr "ready" 1797', "gh pr ready", "review_offer ready"],
		["timeout 60 gh pr ready 1797", "gh pr ready", "review_offer ready"],
		[
			"env GH_REPO=a/b /usr/bin/gh pr ready 1797",
			"gh pr ready",
			"review_offer ready",
		],
		[
			"gh pr ready 1797 # with --undo if wrong",
			"gh pr ready",
			"review_offer ready",
		],
		[
			"gh pr edit 1797 --add-reviewer evan",
			"--add-reviewer",
			"review_offer reviewers",
		],
		[
			"git push -u origin topic && gh pr create --fill",
			"without --draft",
			"propose with draft",
		],
		["gh pr view 1 && gh pr ready 1", "gh pr ready", "review_offer ready"],
	];

	for (const [command, move, instead] of asking) {
		it(`is sent to review_offer: ${command}`, async () => {
			const result = await gate()(command);

			expect(result).toMatchObject({ block: true });
			expect(result?.reason).toContain(`${move} puts the change`);
			expect(result?.reason).toContain("Use review_offer ");
			expect(result?.reason).toContain(instead);
			expect(result?.reason).toContain("our own council");
			expect(result?.reason, "what the refusal gives the person").toContain(
				"It is refused here so that nobody outside is asked to read a change before our own council has.",
			);
		});
	}

	it("says what else an edit did, which still wants running", async () => {
		const result = await gate()(
			"gh pr edit 1797 --title 'A Better Title' --add-reviewer evan",
		);

		expect(result?.reason).toContain(
			"its other edits (--title) still want running",
		);
	});

	it("asks for a simpler form of one inside a subshell or control flow", async () => {
		for (const command of [
			"(gh pr ready 1797)",
			"true && { gh pr ready 1797; }",
			"if true; then gh pr ready 1797; fi",
		]) {
			const result = await gate()(command);

			expect(result?.block, command).toBe(true);
			expect(result?.reason, command).toContain("simple form");
		}
	});
});

describe("a shell gh pr that asks nobody", () => {
	const quiet = [
		"gh pr create --draft --fill",
		"gh pr create -d --fill",
		"gh pr create -fd",
		"gh pr create --draft=true --fill",
		"gh pr create --draft --title T --body-file - <<'EOF'\nBody.\nEOF",
		"gh pr create --web",
		"gh pr create --dry-run --fill",
		"gh pr ready 1797 --undo",
		"gh pr edit 1797 --title 'A Better Title'",
		"gh pr edit 1797 --title --add-reviewer",
		"gh pr view 1797",
		"gh pr list --author @me",
		"gh issue create --title T --body B",
		"echo gh pr ready",
		"git commit -m 'gh pr ready'",
	];

	for (const command of quiet) {
		it(`goes through: ${command}`, async () => {
			expect(await gate()(command)).toBeUndefined();
		});
	}
});

describe("a shape the gate can't read that asks nobody", () => {
	const reads = [
		"for n in 12 13; do gh pr view $n; done",
		"n=$(gh pr list --json number -q '.[0].number')",
		"if gh pr checks 1797; then echo green; fi",
		"(gh pr diff 1797 | wc -l)",
		"{ gh pr status; }",
		"for n in 12 13; do gh -R o/r pr view $n --json title; done",
		"for n in 12 13; do gh pr view $n --jq '.title'; done",
		"(gh issue create --title 'T' --body 'B')",
		"for n in 12 13; do gh pr view $n --json title | jq '.title'; done",
		"for n in 12 13; do gh pr view $n --json title | jq -r '.title'; done",
		"(gh pr list --json number | grep -c 'number')",
		"for n in 12 13; do grep 'ready' notes-$n; gh pr view $n; done",
		"(gh pr view 'my-branch')",
		"(gh --repo='o/r' pr view 1797)",
		// A double-quoted word that holds no substitution is only data.
		'for n in 12 13; do gh pr view "$n" --json title; done',
		"for n in 12 13\ndo\n  gh pr view $n\ndone",
		"while read n; do gh pr view $n 2>&1 | head -3; done < numbers.txt",
		"(gh pr view 1797 --json title -q .title | tr a-z A-Z | cut -c1-40)",
		"title=$(gh pr view 1797 --json title -q .title); echo $title",
		"if ! gh pr view 12 > /dev/null; then echo none; fi",
		"(gh pr view 12; gh pr view 13) | { grep -c OPEN; }",
		"for n in 12 13; do gh pr view $n >&2; done",
		"(gh pr view 12 2>&1)",
		// Another kind of gh asks nobody to read a change.
		"for n in 12 13; do gh issue comment \"$n\" --body 'seen'; done",
	];

	for (const command of reads) {
		it(`runs: ${command}`, async () => {
			expect(await gate()(command)).toBeUndefined();
		});
	}
});

describe("a shape the gate can't read that may ask people", () => {
	const unread = [
		"for n in 12 13; do gh pr view $n && gh pr ready $n; done",
		"v=ready; for n in 12; do gh pr $v $n; done",
		"x=pr; (gh $x ready 1)",
		"(gh pr 'view' 1797)",
		"n=$(gh pr view 1 --json number -q .number); gh pr comment $n -b hi",
		"(gh pr viewer 1797)",
		// A double-quoted word may hold a substitution the gate can't see.
		'for n in 12 13; do gh pr view "$(gh pr ready 2)"; done',
		'for n in 12 13; do gh pr view "`gh pr ready 2`"; done',
		"(gh 'pr' ready 1797)",
		"(gh pr view 1 && gh 'pr' ready 2)",
		"gh pr view `gh 'pr' ready 2`",
		"gh pr view $(gh 'pr' ready 2)",
		"(gh -R 'o/r' 'pr' ready 2)",
		// A quoted word handed to a program that runs it is not read.
		"(gh pr view 1 && sh -c 'gh pr ready 2')",
		"(gh pr list --json number -q '.[].number' | xargs -I '{}' gh 'pr' ready)",
		"(gh pr view 1; x='pr'; gh $x ready 2)",
		// A read's output, or a quoted word, handed on to what runs it.
		"(gh pr view 1 --json title -q '.title' | sh)",
		"(gh pr list --json number -q '.[].number' | xargs gh pr ready)",
		"for n in 12; do eval gh pr view $n '; gh pr ready 2'; done",
		"(bash -c 'gh pr ready 2' gh pr view 1)",
		"(gh -Ro/r 'pr' ready 2)",
		// A second command on the loop's next line.
		"for n in 12; do gh pr view $n\ngh pr ready $n; done",
		"for n in 12; do PATH=/tmp/x gh pr view $n; done",
		"for n in 12; do gh pr view $n; g\\h pr ready $n; done",
		"(gh pr view 1 | sort --compress-program='sh')",
		// An ask inside a substitution, or after a group's close.
		"(echo $(gh pr ready 2))",
		"(echo `gh pr ready 2`)",
		"if (gh pr view 1) then gh pr ready 2; fi",
		"for n in 12; do x=1 gh pr ready $n; done",
		// A quote of the kind whose escapes the gate's reading of data
		// doesn't follow, so what stands after it is read as quoted.
		"(gh pr view 1; echo $'\\'' ; gh pr ready 2 ; echo 'x')",
		// A redirect the shell takes out from between gh's words.
		"for n in 12; do gh -R > log o/r pr ready $n; done",
		"for n in 12; do gh -R>log pr ready $n; done",
		// A redirect to a file whose name opens with a digit: the shell
		// reads the whole word as the file, and `ready` as gh's verb.
		"for n in 5; do gh pr >&2view ready $n; done",
		"for n in 5; do gh pr 1>&2view ready $n; done",
		"(PATH=/tmp/x; gh pr view 1)",
		"(gh pr view 1 > run.sh; . run.sh)",
		"for n in 12; do gh pr view $n & gh pr ready $n; done",
		"(gh pr view 1) && gh pr ready 2 || (true)",
		"while gh pr ready 12; do sleep 1; done",
		"(gh pr\tready 12)",
		"(gh pr view\vready 12)",
	];

	for (const command of unread) {
		it(`is still asked for in a simple form: ${command}`, async () => {
			const result = await gate()(command);

			expect(result?.block, command).toBe(true);
			expect(result?.reason).toContain("simple form");
			expect(result?.reason, "what the refusal gives the person").toContain(
				"so that nothing a guard here holds runs unread inside it.",
			);
		});
	}
});

describe("a line the gate can read whose pr is quoted", () => {
	const named = [
		"X=pr view=1 gh 'pr' ready 1",
		"gh 'pr' ready 1 # gh pr view 2",
	];

	for (const command of named) {
		it(`is refused by name: ${command}`, async () => {
			const result = await gate()(command);

			expect(result?.block, command).toBe(true);
			expect(result?.reason).toContain("review_offer ready");
		});
	}
});

describe("a refusal let through under redirect", () => {
	it("lets only the command it refused through on a repeat, not another change's", async () => {
		setSessionMode(GUARDS.councilFirst.name, "redirect");
		setGuardReportSink(() => {});
		const ask = gate();

		expect(await ask("gh pr ready 1")).toMatchObject({ block: true });
		expect(await ask("gh pr ready 2")).toMatchObject({ block: true });
		expect(await ask("gh pr ready 1")).toBeUndefined();
	});

	it("only reports one under off", async () => {
		setSessionMode(GUARDS.councilFirst.name, "off");
		const reported: unknown[] = [];
		setGuardReportSink((report) => reported.push(report));

		expect(await gate()("gh pr ready 1")).toBeUndefined();
		expect(reported).toHaveLength(1);
	});
});

describe("the pr guardian's order", () => {
	it("refuses a create before its description panel would ask anyone", async () => {
		const pi = fakePi();
		prGuardianExtension(pi);
		const [first] = toolCalls(pi);

		const result = await first?.(
			bash("gh pr create --title T --body-file - <<'EOF'\nBody.\nEOF"),
			{ hasUI: true },
		);

		expect(result?.reason).toContain("our own council");
	});
});
