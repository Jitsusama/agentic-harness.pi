/**
 * The sleep guard as the interceptor applies it: a long sleep that
 * would hold the session is sent to the background, its result saying
 * so in one line, and one already in the background goes as it is.
 * Where nothing would hand it off (no job host, a print or JSON run, a
 * call under a script's) it is refused as before. Set to block, a long
 * sleep is refused. A pause that spins a core is turned back wherever
 * it runs.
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

type Verdict = { block?: boolean; reason?: string } | undefined;
type Context = { cwd: string; mode?: string };
type Handler = (event: unknown, ctx: Context) => Promise<unknown>;

/**
 * The interceptor's handlers, by the event each hears, in a session
 * whose job host answers unless `hosted` is false.
 */
function interceptor({ hosted = true } = {}): Map<string, Handler> {
	const handlers = new Map<string, Handler>();
	const pi = {
		on: (name: string, fn: Handler) => {
			handlers.set(name, fn);
		},
		events: {
			emit: (channel: string, answer: unknown) => {
				if (hosted && channel === JOBS_ASK && typeof answer === "function") {
					answer({});
				}
			},
		},
	} as unknown as ExtensionAPI;
	shellHabitInterceptor(pi);
	return handlers;
}

const bash = (input: Record<string, unknown>, toolCallId = "t1") => ({
	type: "tool_call",
	toolName: "bash",
	toolCallId,
	input,
});

/** What the interceptor answers a bash call of `input`. */
async function call(
	handlers: Map<string, Handler>,
	input: Record<string, unknown>,
	{ mode = "interactive", toolCallId = "t1" } = {},
): Promise<Verdict> {
	const verdict = await handlers.get("tool_call")?.(bash(input, toolCallId), {
		cwd: "/",
		mode,
	});
	return verdict === undefined ? undefined : (verdict as Verdict);
}

/** What the interceptor makes of the call's result. */
const finish = (handlers: Map<string, Handler>) =>
	handlers.get("tool_result")?.(
		{
			type: "tool_result",
			toolName: "bash",
			toolCallId: "t1",
			input: {},
			content: [{ type: "text", text: "Moved to the background as j1." }],
			isError: false,
		},
		{ cwd: "/" },
	);

let reports: GuardReport[];

beforeEach(() => {
	restoreSessionModes({});
	forgetRedirects();
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => setGuardReportSink(undefined));

describe("the sleep guard", () => {
	it("sends a long sleep that would hold the session to the background", async () => {
		const handlers = interceptor();
		const input: Record<string, unknown> = {
			command: "sleep 120; gh run list",
		};

		expect(await call(handlers, input), "nothing refused").toBeUndefined();
		expect(input.background, "sent to the background").toBe(true);
		expect(reports).toMatchObject([{ guard: "sleep", kind: "fixed" }]);
		expect(await finish(handlers), "its result says why").toEqual({
			content: [
				{ type: "text", text: "Moved to the background as j1." },
				{
					type: "text",
					text: expect.stringContaining("sent to the background"),
				},
			],
		});
	});

	it("does the same when background is only false", async () => {
		const input: Record<string, unknown> = {
			command: "sleep 1500; echo fired",
			background: false,
		};

		expect(await call(interceptor(), input)).toBeUndefined();
		expect(input.background, "sent to the background").toBe(true);
	});

	it("lets a long sleep through as it is in a call already in the background", async () => {
		const handlers = interceptor();
		const verdict = await call(handlers, {
			command: "for i in $(seq 1 60); do test -f done && break; sleep 45; done",
			background: true,
		});

		expect(verdict).toBeUndefined();
		expect(reports, "nothing to mend").toEqual([]);
		expect(await finish(handlers), "its result untouched").toBeUndefined();
	});

	it.each([
		["with no job host", { hosted: false }, {}],
		["in a JSON run", {}, { mode: "json" }],
		["in a print run", {}, { mode: "print" }],
		["under a script's call", {}, { toolCallId: "t1/2" }],
	])(
		"refuses a long sleep as before %s, where nothing would hand it off",
		async (_, session, where) => {
			const handlers = interceptor(session);
			const input: Record<string, unknown> = {
				command: "sleep 120; gh run list",
			};

			const verdict = await call(handlers, input, where);

			expect(verdict).toMatchObject({ block: true });
			expect(verdict?.reason).toContain("A sleep of 120 s holds this session");
			expect(input.background, "left as it was").toBeUndefined();
			expect(reports).toMatchObject([{ guard: "sleep", kind: "refused" }]);
			expect(await finish(handlers), "its result untouched").toBeUndefined();
		},
	);

	it("mends nothing in a call another check here refuses", async () => {
		setSessionMode("stash", "block");
		const handlers = interceptor();
		const input: Record<string, unknown> = {
			command: "sleep 120; git stash",
		};

		const verdict = await call(handlers, input);

		expect(verdict).toMatchObject({ block: true });
		expect(input.background, "left as it was").toBeUndefined();
		expect(
			reports.filter((report) => report.guard === "sleep"),
			"no mend reported",
		).toEqual([]);
	});

	it("leaves a short sleep in the foreground", async () => {
		const input: Record<string, unknown> = { command: "sleep 5; gh run list" };

		expect(await call(interceptor(), input)).toBeUndefined();
		expect(input.background).toBeUndefined();
	});

	it("refuses a long sleep when set to block, sending nothing back", async () => {
		setSessionMode("sleep", "block");
		const input: Record<string, unknown> = {
			command: "sleep 120; gh run list",
		};

		const verdict = await call(interceptor(), input);

		expect(verdict).toMatchObject({ block: true });
		expect(verdict?.reason).toContain("A sleep of 120 s holds this session");
		expect(input.background).toBeUndefined();
	});

	it("turns back a pause that spins, even in the background", async () => {
		const verdict = await call(interceptor(), {
			command:
				"until gh pr view 3 | grep -q MERGED; do read -t 120 < /dev/zero; done",
			background: true,
		});

		expect(verdict).toMatchObject({ block: true });
		expect(verdict?.reason).toContain("keeps a core busy");
	});
});
