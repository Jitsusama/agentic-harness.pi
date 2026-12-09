/**
 * The extension counts a conversation's reads of a change from each
 * tool result, finds the session's watcher and job host over pi's bus,
 * and says beside the second read that word of the change will come.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import changeReadInterceptor from "../../../extensions/change-read-interceptor/index.ts";
import { WORD_WORK } from "../../../extensions/change-read-interceptor/word.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { announceJobHost } from "../../../lib/jobs/index.ts";
import { offerCarried } from "../../../lib/jobs/take-up.ts";
import { APART_MS } from "../../../lib/mesh/read-watching.ts";
import { announceSenseWatcher } from "../../../lib/mesh/sense-watch.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { standInJobs, standInWatcher } from "../../support/sense-stand-ins.ts";
import { installTestHost } from "../../support/session-host.ts";
import { moves, UNIT } from "./stand-ins.ts";

let host: ReturnType<typeof installTestHost>;
let pi: FakePi;
let senses: ReturnType<typeof standInWatcher>;
let jobs: ReturnType<typeof standInJobs>;
/** Whether the session's cell answers with a watcher. */
let sensing: boolean;

beforeEach(() => {
	// The date alone, so each read can be a look of its own.
	vi.useFakeTimers({ toFake: ["Date"] });
	host = installTestHost();
	pi = fakePi();
	senses = standInWatcher();
	jobs = standInJobs();
	sensing = true;
	announceSenseWatcher(pi.events, () => (sensing ? senses.watcher : undefined));
	announceJobHost(pi.events, jobs.host);
	changeReadInterceptor(pi);
});

afterEach(() => {
	jobs.stop();
	host.dispose();
	vi.useRealTimers();
});

/** A tool's result as pi hands one to its hooks. */
function result(toolName: string, input: unknown, isError = false) {
	return {
		type: "tool_result",
		toolCallId: "t1",
		toolName,
		input,
		isError,
		details: undefined,
		content: [{ type: "text", text: "state: pending" }],
	};
}

/**
 * Hand a result to the extension in `session`, as a look of its own
 * twenty seconds after the last, answering what it returns.
 */
function handed(event: unknown, session = "a"): Promise<unknown> {
	const [hook] = pi.recorded.handlers.get("tool_result") ?? [];
	if (hook === undefined) throw new Error("no tool_result hook");
	vi.setSystemTime(Date.now() + APART_MS);
	return withSession(session, () => Promise.resolve(hook(event, {})));
}

const STATUS = result("bash", { command: "devx ci status --pr 12" });

describe("the change read interceptor", () => {
	it("leaves a first read as it is, and follows a second with the note", async () => {
		expect(await handed(STATUS)).toBeUndefined();

		const second = handed(STATUS);
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		moves(watched, { checks: "pending" });

		expect(watched.said).toBe(`${UNIT} on=checks,state,queue`);
		expect(await second).toEqual({
			content: [
				{ type: "text", text: "state: pending" },
				{
					type: "text",
					text: expect.stringMatching(
						/^\n\[harness\] This session has read the state of shop\/world#12 more than once in ten minutes\. .*\(job j1\)/,
					),
				},
			],
		});
	});

	it("counts a read by another tool or another form of the command with it", async () => {
		await handed(STATUS);

		void handed(
			result("merge_garden_get_pull_request", {
				owner: "Shopify",
				repo: "world",
				pr_number: 12,
			}),
		);

		expect(senses.watches).toHaveLength(1);
	});

	it("counts each change one call reads, and notes each that is watched", async () => {
		const both = result("bash", {
			command: "devx ci status --pr 12; dt pr checks 13",
		});
		await handed(both);

		const second = handed(both);
		expect(senses.watches.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
			"changes/delta/shop/world/13 on=checks,state,queue",
		]);
		for (const watched of senses.watches) {
			const [unit] = watched.said.split(" ");
			moves(watched, { checks: "pending", unit });
		}

		expect(await second).toMatchObject({
			content: [
				{},
				{
					text: expect.stringMatching(
						/shop\/world#12 more than once[^\n]*\n[^\n]*shop\/world#13 more than once/,
					),
				},
			],
		});
	});

	// `gh pr checks` ends in an error while checks run or fail.
	it("counts a command's read that ended in an error", async () => {
		await handed(result("bash", { command: "devx ci status --pr 12" }, true));

		void handed(STATUS);

		expect(senses.watches).toHaveLength(1);
	});

	it("counts neither a tool's read that failed nor a call that reads no change", async () => {
		await handed(
			result(
				"merge_garden_get_pull_request",
				{ owner: "Shopify", repo: "world", pr_number: 12 },
				true,
			),
		);
		await handed(result("bash", { command: "devx ci run --pr=12 -n" }));
		await handed(result("read", { path: "notes.md" }));

		expect(await handed(STATUS)).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	it("counts each conversation's reads apart", async () => {
		await handed(STATUS, "a");

		expect(await handed(STATUS, "b")).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	it("says nothing, and starts no job, where the session has no watcher", async () => {
		sensing = false;
		await handed(STATUS);

		expect(await handed(STATUS)).toBeUndefined();
		expect(jobs.started).toEqual([]);
	});

	it("has a new load take up the watches that stand as its session starts", async () => {
		await handed(STATUS);
		const second = handed(STATUS);
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		moves(watched, { checks: "pending" });
		await second;
		const [start] = pi.recorded.handlers.get("session_start") ?? [];

		await withSession("a", () => Promise.resolve(start?.({}, {})));

		expect(senses.watches).toHaveLength(2);
		expect(watched.stopped, "whether the old sense was lowered").toBe(true);
	});

	it("takes up a watch a move carried in, under the job it is given", async () => {
		const taking = withSession("a", () =>
			offerCarried(pi.events, {
				kind: WORD_WORK,
				unit: UNIT,
				startedAt: Date.now(),
			}),
		);
		taking?.start(jobs.adopt("j4"));
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		moves(watched, { checks: "pending" });

		expect(await handed(STATUS)).toMatchObject({
			content: [{}, { text: expect.stringContaining("(job j4)") }],
		});
	});
});
