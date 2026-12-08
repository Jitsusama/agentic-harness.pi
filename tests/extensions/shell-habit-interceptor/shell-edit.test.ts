/**
 * The shell-edit guard as the interceptor applies it: a shell rewrite
 * of a file git tracks runs, and its result says which files it wrote
 * past the edit path.
 *
 * It was refused once, and the same command sent again went through.
 * On 7 December the person said a guard may not hold their work for a
 * second word, and "sed that name across the repo" is work they ask
 * for. What the refusal gave, that the session knows the language
 * server and the edit gates never saw the change, the result says as
 * well. Set to block, it refuses every time, as before.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

/** A checkout holding one tracked file, `kept.ts`. */
function checkout(): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "shell-edit-")));
	execFileSync("git", ["init", "-q", root]);
	writeFileSync(join(root, "kept.ts"), "export const colour = 1;\n");
	execFileSync("git", ["-C", root, "add", "kept.ts"]);
	return root;
}

/**
 * What the interceptor answers a bash call of `command` run in `cwd`,
 * in a session that can hand a call to the background unless `mode`
 * says it prints.
 */
const call = (
	handlers: Map<string, Handler>,
	command: string,
	cwd: string,
	{ id = "t1", mode = "interactive" } = {},
) =>
	handlers.get("tool_call")?.(
		{
			type: "tool_call",
			toolName: "bash",
			toolCallId: id,
			input: { command },
		},
		{ cwd, mode },
	) as Promise<{ block?: boolean; reason?: string } | undefined>;

/** The texts of the call's result once the interceptor has read it. */
async function result(handlers: Map<string, Handler>, cwd: string, id = "t1") {
	const answered = (await handlers.get("tool_result")?.(
		{
			type: "tool_result",
			toolName: "bash",
			toolCallId: id,
			input: {},
			content: [{ type: "text", text: "(no output)" }],
			isError: false,
		},
		{ cwd },
	)) as { content: { text: string }[] } | undefined;
	return answered?.content.map(({ text }) => text);
}

const REWRITE = "sed -i s/colour/shade/ kept.ts";

let reports: GuardReport[];

beforeEach(() => {
	restoreSessionModes({});
	forgetRedirects();
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => setGuardReportSink(undefined));

describe("a shell rewrite of a tracked file", () => {
	it("runs the first time, and its result names the file and what never saw it", async () => {
		const root = checkout();
		const handlers = interceptor();

		const verdict = await call(handlers, REWRITE, root);
		const said = await result(handlers, root);

		expect(verdict).toBeUndefined();
		expect(said).toEqual([
			"(no output)",
			expect.stringMatching(
				/^This command writes `[^`]*kept\.ts` from the shell, which git tracks\. A shell rewrite skips the edit path, so the language server /,
			),
		]);
		// It changed nothing, so the person is not told it fixed anything.
		expect(reports).toMatchObject([{ guard: "shell-edit", kind: "said" }]);
	});

	it("keeps the note for the call that wrote, beside another in flight", async () => {
		const root = checkout();
		const handlers = interceptor();

		await call(handlers, REWRITE, root, { id: "wrote" });
		await call(handlers, "git status", root, { id: "read" });

		expect(await result(handlers, root, "read"), "the read").toBeUndefined();
		expect(await result(handlers, root, "wrote"), "the rewrite").toHaveLength(
			2,
		);
	});

	it("says nothing of a rewrite a later check here refuses", async () => {
		// A print run can't hand a sleep to the background, so the sleep
		// is refused and the rewrite never ran: a report saying it was
		// let through would count a write that was not made.
		const root = checkout();
		const handlers = interceptor();

		const verdict = await call(handlers, `${REWRITE}; sleep 120`, root, {
			mode: "print",
		});

		expect(verdict?.reason).toMatch(/^A sleep of 120 s /);
		expect(reports.map(({ guard, kind }) => [guard, kind])).toEqual([
			["sleep", "refused"],
		]);
		expect(await result(handlers, root), "no result waits").toBeUndefined();
	});

	it("says both lines on a rewrite that also sleeps", async () => {
		const root = checkout();
		const handlers = interceptor();

		await call(handlers, `${REWRITE}; sleep 120`, root);
		const said = await result(handlers, root);

		expect(said?.[1]).toMatch(/^It sleeps ten seconds or more, /);
		expect(said?.[2]).toMatch(/^This command writes `[^`]*kept\.ts` /);
		expect(said).toHaveLength(3);
		expect(reports.map(({ guard, kind }) => [guard, kind])).toEqual([
			["sleep", "fixed"],
			["shell-edit", "said"],
		]);
	});

	it("says it once, on the call that wrote", async () => {
		const root = checkout();
		const handlers = interceptor();

		await call(handlers, REWRITE, root);
		await result(handlers, root);

		expect(await result(handlers, root), "a later result").toBeUndefined();
	});

	it("forgets what it would say when another guard blocks the call", async () => {
		// A blocked call has no result, only its end, so the note would
		// wait for a call that never answers.
		const root = checkout();
		const handlers = interceptor();

		await call(handlers, REWRITE, root);
		await handlers.get("tool_execution_end")?.(
			{ type: "tool_execution_end", toolCallId: "t1" },
			{ cwd: root },
		);

		expect(await result(handlers, root), "after its end").toBeUndefined();
	});

	it("adds nothing to a call that wrote no tracked file", async () => {
		const root = checkout();
		const handlers = interceptor();

		expect(await call(handlers, "echo x > new.ts", root)).toBeUndefined();
		expect(await result(handlers, root)).toBeUndefined();
		expect(reports).toEqual([]);
	});

	it("is refused every time when set to block", async () => {
		setSessionMode("shell-edit", "block");
		const root = checkout();
		const handlers = interceptor();

		for (const _ of [1, 2]) {
			const verdict = await call(handlers, REWRITE, root);
			expect(verdict).toMatchObject({ block: true });
			expect(verdict?.reason).toMatch(/^This rewrites `[^`]*kept\.ts`/);
		}
		expect(await result(handlers, root)).toBeUndefined();
	});
});
