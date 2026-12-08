/**
 * A gh pr or gh issue create or edit whose body the footer can't be
 * spliced into.
 *
 * It was refused, so that nothing an agent wrote went up unsaid. On
 * 7 December the person said a guard may not turn down work they
 * asked for, and a pull request they asked for is that work. So the
 * command runs as written, and its result says it went up without
 * the footer and why. Set to block, it is refused as before.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import attributionExtension from "../../../extensions/attribution-interceptor/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";

type Answer =
	| { block?: boolean; reason?: string; content?: { text?: string }[] }
	| undefined;
type Handler = (event: unknown, ctx: unknown) => Promise<Answer>;

const GUARD = "attribution";

let folder: string;
let reports: GuardReport[];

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

/** The interceptor's handlers, fired by the event each hears. */
function interceptor() {
	const handlers = new Map<string, Handler>();
	attributionExtension({
		on: (name: string, fn: Handler) => {
			handlers.set(name, fn);
		},
	} as unknown as ExtensionAPI);
	const ctx = { cwd: folder, model: { id: "made-up-model" } };
	const fire = (name: string, event: object) =>
		handlers.get(name)?.({ toolCallId: "t1", ...event }, ctx);
	return {
		call: async (command: string) => {
			const input = { command };
			const verdict = await fire("tool_call", {
				type: "tool_call",
				toolName: "bash",
				input,
			});
			return { verdict, ran: input.command };
		},
		result: async () =>
			(
				await fire("tool_result", { content: [{ type: "text", text: "done" }] })
			)?.content?.map(({ text }) => text),
		ended: () => fire("tool_execution_end", {}),
	};
}

const BARE = "gh issue create --title Rename --body renamed";

describe("a gh body the footer can't be spliced into", () => {
	it("runs as written when its inline body is unquoted, and its result says it went up unfooted", async () => {
		const { call, result } = interceptor();

		const { verdict, ran } = await call(BARE);
		const said = await result();

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(BARE);
		expect(said).toHaveLength(2);
		expect(said?.[1]).toMatch(
			/^This gh issue command ran without the footer that says an agent wrote it, and was not held for that\. Why: inline --body is unquoted/,
		);
		expect(said?.[1]).toMatch(
			/Say so to the person, or send the body again in a simple form, which gets the footer\.$/,
		);
		expect(reports).toMatchObject([{ guard: GUARD, kind: "said" }]);
	});

	it("runs when it sits in a shape that can't be read", async () => {
		const { call, result } = interceptor();
		const wrapped =
			"for t in one two; do gh issue create --title $t --body 'renamed'; done";

		const { verdict, ran } = await call(wrapped);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(wrapped);
		expect((await result())?.[1]).toMatch(
			/^This gh issue command ran without.*Why: shell control flow \(for\) is not supported\./,
		);
	});

	it("runs when its body file can't be read from here", async () => {
		const { call, result } = interceptor();
		const missing = "gh pr create --title Rename --body-file not-written.md";

		const { verdict, ran } = await call(missing);

		expect(verdict, "not refused").toBeUndefined();
		expect(ran).toBe(missing);
		expect((await result())?.[1]).toMatch(
			/^This gh pr command ran without.*the body file not-written\.md cannot be read from here/,
		);
	});

	it("is refused every time when the guard is set to block", async () => {
		setSessionMode(GUARD, "block");
		const { call, result } = interceptor();

		const first = await call(BARE);
		const second = await call(BARE);

		expect(first.verdict).toMatchObject({
			block: true,
			reason: expect.stringContaining("Attribution cannot be applied"),
		});
		expect(second.verdict).toMatchObject({ block: true });
		expect(await result(), "nothing rides a result").toBeUndefined();
	});

	it("says nothing under a call that never ran", async () => {
		const { call, result, ended } = interceptor();

		await call(BARE);
		await ended();

		expect(await result(), "the line went with the call").toBeUndefined();
	});
});

describe("a gh body the footer joins", () => {
	it("is footed, and nothing is said under its result", async () => {
		const { call, result } = interceptor();

		const { verdict, ran } = await call(
			"gh issue create --title Rename --body 'renamed'",
		);

		expect(verdict).toBeUndefined();
		expect(ran).toContain("Co-Authored-By AI (");
		expect(await result(), "nothing to say").toBeUndefined();
		expect(reports).toEqual([]);
	});
});
