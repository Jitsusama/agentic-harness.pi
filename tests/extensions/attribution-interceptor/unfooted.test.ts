/**
 * A gh pr or gh issue create or edit whose body the footer can't be
 * spliced into.
 *
 * It was refused, so that nothing an agent wrote went up unsaid. On
 * 7 December the person said a guard may not turn down work they
 * asked for, and an issue for each of several things, written as a
 * loop, is that work. So a command in a shape the footer can't join
 * runs as written, and its result says what went up without the
 * footer. A body file that can't be read from here is still refused:
 * no content gate read it either, and naming a file that exists is
 * one step. The cases load the guard on gh's shape beside the
 * interceptor, in the order pi loads them, since what a session sees
 * is what every guard together lets through.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import attributionExtension from "../../../extensions/attribution-interceptor/index.ts";
import githubCliInterceptor from "../../../extensions/github-cli-interceptor/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Answer =
	| { block?: boolean; reason?: string; content?: { text?: string }[] }
	| undefined;

const GUARD = "attribution";

let folder: string;
let reports: GuardReport[];

/** What the attribution guard told the person, by kind. */
const told = () =>
	reports.filter(({ guard }) => guard === GUARD).map(({ kind }) => kind);

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "unfooted-"));
	restoreSessionModes({});
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => {
	setGuardReportSink(undefined);
	rmSync(folder, { recursive: true, force: true });
});

/**
 * A session with these extensions loaded in order: a call is heard by
 * each until one refuses it, and a refused call ends with no result.
 */
function session(...extensions: ((pi: ExtensionAPI) => void)[]) {
	const pi = fakePi();
	for (const load of extensions) load(pi);
	const ctx = { cwd: folder, model: { id: "made-up-model" } };
	const hearing = (name: string) => pi.recorded.handlers.get(name) ?? [];
	return {
		call: async (command: string, toolCallId = "t1") => {
			const input = { command };
			let verdict: Answer;
			for (const hear of hearing("tool_call")) {
				verdict = (await hear(
					{ type: "tool_call", toolName: "bash", toolCallId, input },
					ctx,
				)) as Answer;
				if (verdict?.block) break;
			}
			if (verdict?.block)
				for (const hear of hearing("tool_execution_end"))
					await hear({ toolCallId }, ctx);
			return { verdict, ran: input.command };
		},
		/** What the call's result reads, when a guard added to it. */
		result: async (toolCallId = "t1") => {
			let content: { text?: string }[] = [{ text: "done" }];
			for (const hear of hearing("tool_result")) {
				const answer = (await hear({ toolCallId, content }, ctx)) as Answer;
				if (answer?.content) content = answer.content;
			}
			return content.length > 1 ? content.map(({ text }) => text) : undefined;
		},
	};
}

/** The interceptor and the guard on gh's shape, as a session loads them. */
const both = () => session(attributionExtension, githubCliInterceptor);

const LOOP =
	"for t in one two; do gh issue create --title $t --body 'renamed'; done";
const BARE = "gh issue create --title Rename --body renamed";
const UNWRITTEN = "gh pr create --title Rename --body-file not-written.md";

describe("a gh body in a shape the footer can't be spliced into", () => {
	it("runs as written, its result saying what went up unfooted and unread", async () => {
		const { call, result } = both();

		const { verdict, ran } = await call(LOOP);
		const said = await result();

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(LOOP);
		expect(said).toHaveLength(2);
		expect(said?.[1]).toMatch(
			/^Any body this gh issue command sent went up without the footer that says an agent wrote it; the command was not held for that\. Why: shell control flow \(for\) is not supported\./,
		);
		expect(said?.[1]).toContain("no content gate read it either");
		expect(said?.[1]).toMatch(/do not run a create again\.$/);
	});

	it("tells the person only once the call has a result", async () => {
		const { call, result } = both();

		await call(LOOP);
		expect(told(), "told of a call that hadn't run").toEqual([]);
		await result();

		expect(told()).toEqual(["said"]);
	});

	it("tells the person nothing of a call another guard refused", async () => {
		const { call, result } = both();

		const { verdict } = await call(BARE);

		expect(verdict, "the guard on gh's shape let it by").toMatchObject({
			block: true,
		});
		expect(told(), "said to have gone up, though refused").toEqual([]);
		expect(await result(), "the line outlived its call").toBeUndefined();
	});

	it("says an unquoted inline body went up unfooted where no other guard holds it", async () => {
		const { call, result } = session(attributionExtension);

		const { verdict, ran } = await call(BARE);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(BARE);
		const [, line] = (await result()) ?? [];
		expect(line).toContain("Why: inline --body is unquoted");
		expect(line, "a gate read this one").not.toContain("no content gate");
		expect(line, "a remedy that reads as running it again").not.toContain(
			"use --body-file",
		);
	});

	it("says nothing of a wrapped command that sends no body", async () => {
		const { call, result } = both();

		const { verdict } = await call(
			"for n in 3 4; do gh issue edit $n --add-label bug; done",
		);

		expect(verdict, "not refused").toBeUndefined();
		expect(await result(), "nothing went up unfooted").toBeUndefined();
		expect(told()).toEqual([]);
	});

	it.each([
		'(gh issue create -t T -b"words here")',
		"(gh issue create -t T -F- <<'EOF'\nwords\nEOF\n)",
		"(gh issue create -t T -F/tmp/body.md)",
		'for n in 1 2; do gh issue create -t "$n" -b"b $n"; done',
	])(
		"says a wrapped body sent by a short flag joined to its value: %s",
		async (wrapped) => {
			const { call, result } = session(attributionExtension);

			const { verdict } = await call(wrapped);

			expect(verdict, "not refused").toBeUndefined();
			const [, line] = (await result()) ?? [];
			expect(line, "went up unfooted and unsaid").toMatch(
				/^Any body this gh issue command sent went up without the footer/,
			);
		},
	);

	it("foots the body it can join beside one it can't", async () => {
		const { call, result } = session(attributionExtension);

		const { verdict, ran } = await call(
			"gh pr edit 7 --body renamed; gh issue create --title Rename --body-file - <<'EOF'\nrenamed\nEOF",
		);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran, "the issue's body went up bare").toContain(
			"Co-Authored-By AI (",
		);
		expect((await result())?.[1]).toMatch(/^Any body this gh pr command sent/);
	});

	it("puts its line under its own call and no other", async () => {
		const { call, result } = both();

		await call(LOOP, "first");
		await call("gh issue view 7", "second");

		expect(await result("second"), "under another call").toBeUndefined();
		expect(await result("first")).toHaveLength(2);
	});

	it("is refused every time when the guard is set to block", async () => {
		setSessionMode(GUARD, "block");
		const { call, result } = both();

		const first = await call(LOOP);
		const second = await call(LOOP);

		expect(first.verdict).toMatchObject({
			block: true,
			reason: expect.stringContaining("Attribution cannot be applied"),
		});
		expect(second.verdict).toMatchObject({ block: true });
		expect(await result(), "nothing rides a result").toBeUndefined();
	});

	it("runs with nothing said to the session when the guard is off", async () => {
		setSessionMode(GUARD, "off");
		const { call, result } = both();

		const { verdict, ran } = await call(LOOP);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(LOOP);
		expect(await result(), "said though off").toBeUndefined();
		expect(told()).toEqual(["waved"]);
	});
});

describe("a body file that can't be read from here", () => {
	it("is refused every time, since no gate read it and naming one that exists is one step", async () => {
		const { call, result } = both();

		const first = await call(UNWRITTEN);
		const second = await call(UNWRITTEN);

		expect(first.verdict).toMatchObject({
			block: true,
			reason: expect.stringContaining(
				"the body file not-written.md cannot be read from here",
			),
		});
		expect(first.verdict?.reason).toContain("What this gives:");
		expect(second.verdict, "let by at the second ask").toMatchObject({
			block: true,
		});
		expect(await result(), "nothing rides a result").toBeUndefined();
		expect(told()).toEqual(["refused", "refused"]);
	});

	it("runs with the guard off, the person told", async () => {
		setSessionMode(GUARD, "off");
		const { call } = both();

		const { verdict, ran } = await call(UNWRITTEN);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(UNWRITTEN);
		expect(told()).toEqual(["waved"]);
	});
});

describe("a gh body the footer joins", () => {
	it("is footed, and nothing is said under its result", async () => {
		const { call, result } = both();

		const { verdict, ran } = await call(
			"gh issue create --title Rename --body-file - <<'EOF'\nrenamed\nEOF",
		);

		expect(verdict).toBeUndefined();
		expect(ran).toContain("Co-Authored-By AI (");
		expect(await result(), "nothing to say").toBeUndefined();
		expect(reports).toEqual([]);
	});
});
