/**
 * The stash guard as the interceptor applies it: a `git stash` that
 * saves work runs, and its result says where the work now is and how
 * to bring it back.
 *
 * It was refused once, and the same command sent again went through.
 * On 7 December the person said a guard may not hold their work for a
 * second word, and "stash that and pull" is work they ask for. What
 * the refusal gave, that the session knows a stash is seen by no other
 * session and no quest, the result says as well. Set to block, it
 * refuses every time, as before.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import shellHabitInterceptor from "../../../extensions/shell-habit-interceptor/index.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { JOBS_ASK } from "../../../lib/jobs/index.ts";

type Context = { cwd: string; mode?: string };
type Handler = (event: unknown, ctx: Context) => Promise<unknown>;

/**
 * The interceptor's handlers, by the event each hears, in a session
 * whose job host answers.
 */
function interceptor(): Map<string, Handler> {
	const handlers = new Map<string, Handler>();
	shellHabitInterceptor({
		on: (name: string, fn: Handler) => {
			handlers.set(name, fn);
		},
		events: {
			emit: (channel: string, answer: unknown) => {
				if (channel === JOBS_ASK && typeof answer === "function") answer({});
			},
		},
	} as unknown as ExtensionAPI);
	return handlers;
}

/** What the interceptor answers a bash call given `input`. */
const call = (handlers: Map<string, Handler>, input: Record<string, unknown>) =>
	handlers.get("tool_call")?.(
		{ type: "tool_call", toolName: "bash", toolCallId: "t1", input },
		{ cwd: "/nowhere", mode: "interactive" },
	) as Promise<{ block?: boolean; reason?: string } | undefined>;

/** The texts of the call's result once the interceptor has read it. */
async function result(handlers: Map<string, Handler>) {
	const answered = (await handlers.get("tool_result")?.(
		{
			type: "tool_result",
			toolName: "bash",
			toolCallId: "t1",
			input: {},
			content: [{ type: "text", text: "Saved working directory" }],
			isError: false,
		},
		{ cwd: "/nowhere" },
	)) as { content: { text: string }[] } | undefined;
	return answered?.content.map(({ text }) => text);
}

let reports: GuardReport[];

beforeEach(() => {
	restoreSessionModes({});
	forgetRedirects();
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => setGuardReportSink(undefined));

describe("a git stash that saves work", () => {
	it("runs the first time, and its result says where the work is and how to bring it back", async () => {
		const handlers = interceptor();

		const verdict = await call(handlers, { command: "git stash" });
		const said = await result(handlers);

		expect(verdict).toBeUndefined();
		expect(said).toEqual([
			"Saved working directory",
			expect.stringMatching(
				/^This command stashes work, which no other session and no quest can see.*If its output says it saved something.*the top of the list may be another session's.*`git stash pop stash@\{N\}` it back/,
			),
		]);
		expect(reports).toMatchObject([{ guard: "stash", kind: "said" }]);
	});

	it("names no bare pop as the way back, since the list is every worktree's", async () => {
		// Our council, 8 December: the line is said whatever the command
		// did, and a stash that saved nothing followed by a bare pop
		// takes whichever stash is on top, which may be another session's.
		const handlers = interceptor();

		await call(handlers, { command: "git stash" });
		const said = (await result(handlers))?.at(-1);

		expect(said).not.toContain("`git stash pop` brings it back");
		expect(said).toContain("and did not bring it back itself");
	});

	it("says it once, on the call that stashed", async () => {
		const handlers = interceptor();

		await call(handlers, { command: "git stash push -m wip" });
		const first = await result(handlers);

		expect(first, "the stashing call's result").toHaveLength(2);
		expect(await result(handlers), "a later result").toBeUndefined();
	});

	it("says it beside the line of a sleep sent to the background", async () => {
		const handlers = interceptor();

		await call(handlers, { command: "git stash; sleep 120" });
		const said = await result(handlers);

		expect(said).toEqual([
			"Saved working directory",
			expect.stringMatching(/^It sleeps ten seconds or more/),
			expect.stringMatching(/^This command stashes work/),
		]);
	});

	it("forgets what it would say when another guard blocks the call", async () => {
		const handlers = interceptor();

		await call(handlers, { command: "git stash" });
		await handlers.get("tool_execution_end")?.(
			{ type: "tool_execution_end", toolCallId: "t1" },
			{ cwd: "/nowhere" },
		);

		expect(await result(handlers), "after its end").toBeUndefined();
	});

	it("still holds the call to the checks after it", async () => {
		// The stash check once ended the handler, so a stash sent twice
		// took a long sleep through with it.
		const handlers = interceptor();
		const input: Record<string, unknown> = { command: "git stash; sleep 120" };

		const verdict = await call(handlers, input);

		expect(verdict).toBeUndefined();
		expect(input.background, "the sleep sent to the background").toBe(true);
		expect(reports.map(({ guard, kind }) => [guard, kind])).toEqual([
			["sleep", "fixed"],
			["stash", "said"],
		]);
	});

	it("says nothing of a stash a later check here refuses", async () => {
		const handlers = interceptor();

		const verdict = await call(handlers, {
			command: "git stash; read -t 9 < /dev/zero",
		});

		expect(verdict?.reason).toMatch(/^This pauses by reading /);
		expect(reports.map(({ guard }) => guard)).toEqual(["sleep"]);
	});

	it("adds nothing to a call that reads or restores a stash", async () => {
		const handlers = interceptor();

		expect(await call(handlers, { command: "git stash pop" })).toBeUndefined();
		expect(await result(handlers)).toBeUndefined();
		expect(reports).toEqual([]);
	});

	it("is refused every time when set to block", async () => {
		setSessionMode("stash", "block");
		const handlers = interceptor();

		for (const _ of [1, 2]) {
			const verdict = await call(handlers, { command: "git stash" });
			expect(verdict).toMatchObject({ block: true });
			expect(verdict?.reason).toMatch(/^git stash keeps work/);
		}
		expect(await result(handlers)).toBeUndefined();
	});
});
