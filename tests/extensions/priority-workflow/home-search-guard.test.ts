/**
 * The priority workflow's guard on a search of the whole home folder.
 *
 * It refused the search once, naming a narrower folder, and let the
 * same search through when sent again. On 7 December the person said
 * a guard may not hold their work for a second word, and "find where
 * that file is on this machine" is work they ask for. The search
 * already waits its turn as a build does, so it runs the first time
 * and its result says what it took in and what to search next time.
 */

import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { refuseHomeSearches } from "../../../extensions/priority-workflow/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";

type Answer =
	| { block?: boolean; reason?: string; content?: { text?: string }[] }
	| undefined;
type Handler = (event: unknown, ctx: { cwd: string }) => Promise<Answer>;

const IN_SRC = { cwd: join(homedir(), "src") };

/** The guard's handlers, fired by the event each hears. */
function guard() {
	const handlers = new Map<string, Handler>();
	refuseHomeSearches({
		on: (name: string, fn: Handler) => {
			handlers.set(name, fn);
		},
	} as unknown as Pick<ExtensionAPI, "on">);
	const fire = (name: string, event: object) =>
		handlers.get(name)?.({ toolCallId: "t1", ...event }, IN_SRC);
	return {
		call: (command: string) =>
			fire("tool_call", {
				type: "tool_call",
				toolName: "bash",
				input: { command },
			}),
		result: async () =>
			(
				await fire("tool_result", { content: [{ type: "text", text: "done" }] })
			)?.content?.map(({ text }) => text),
		ended: () => fire("tool_execution_end", {}),
	};
}

let reports: GuardReport[];

beforeEach(() => {
	restoreSessionModes({});
	reports = [];
	setGuardReportSink((report) => reports.push(report));
});

afterEach(() => setGuardReportSink(undefined));

describe("a search of the whole home folder", () => {
	it("runs the first time, and its result says what it took in and what to search next time", async () => {
		const { call, result } = guard();

		const verdict = await call("rg cadence ~");
		const said = await result();

		expect(verdict, "not refused").toBeUndefined();
		expect(said).toHaveLength(2);
		expect(said?.[1]).toMatch(
			/^This rg searched every folder from ~, which takes in .*\. It ran, waiting its turn as a build does\. Search a narrower folder next time, such as /,
		);
		expect(reports).toMatchObject([{ guard: "home-search", kind: "said" }]);
	});

	it("says it once, on the call that searched", async () => {
		const { call, result } = guard();
		await call("find ~ -maxdepth 6 -path '*cadence*'");
		await result();

		expect(await result(), "a later result").toBeUndefined();
	});

	it("forgets what it would say when another guard blocks the call", async () => {
		const { call, result, ended } = guard();
		await call("rg cadence ~");
		await ended();

		expect(await result(), "a later call's result").toBeUndefined();
	});

	it("is refused every time when set to block, saying to search a narrower folder", async () => {
		setSessionMode(GUARDS.homeSearch.name, "block");
		const { call } = guard();

		const first = await call("find ~ -maxdepth 6 -path '*cadence*'");
		const again = await call("find ~ -maxdepth 6 -path '*cadence*'");

		expect(first).toMatchObject({ block: true });
		expect(first?.reason).toContain("Search a narrower folder instead");
		expect(again).toMatchObject({ block: true });
	});

	it("adds nothing to a search of a narrower folder", async () => {
		const { call, result } = guard();

		expect(await call("rg cadence ~/src/core.nix")).toBeUndefined();
		expect(await result()).toBeUndefined();
	});

	it("goes ahead with nothing said when the person turns the guard off", async () => {
		setSessionMode(GUARDS.homeSearch.name, "off");
		const { call, result } = guard();

		expect(await call("find ~ -name x")).toBeUndefined();
		expect(await result()).toBeUndefined();
	});
});
