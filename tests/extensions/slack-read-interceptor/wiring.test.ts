/**
 * The extension counts a conversation's reads of a Slack thread from
 * each tool result, finds the session's watcher and job host over pi's
 * bus, and says beside a read that word of the thread will come.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import slackReadInterceptor from "../../../extensions/slack-read-interceptor/index.ts";
import { SLACK_WORD_WORK } from "../../../extensions/slack-read-interceptor/word.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { announceJobHost } from "../../../lib/jobs/index.ts";
import { offerCarried } from "../../../lib/jobs/take-up.ts";
import { APART_MS } from "../../../lib/mesh/read-watching.ts";
import { announceSenseWatcher } from "../../../lib/mesh/sense-watch.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { installTestHost } from "../../support/session-host.ts";
import {
	standInJobs,
	standInWatcher,
} from "../change-read-interceptor/stand-ins.ts";
import { stands, UNIT } from "./stand-ins.ts";

let host: ReturnType<typeof installTestHost>;
let pi: FakePi;
let senses: ReturnType<typeof standInWatcher>;
let jobs: ReturnType<typeof standInJobs>;

/**
 * Load the extension on a machine whose config names `workspace`, or
 * none where it is null.
 */
async function loaded(
	workspace: string | null = "acme",
	env: NodeJS.ProcessEnv = {},
): Promise<void> {
	slackReadInterceptor(pi, {
		workspace: async () => workspace ?? undefined,
		env,
	});
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	await withSession("a", () => Promise.resolve(start?.({}, {})));
}

beforeEach(() => {
	// The date alone, so each read can be a look of its own.
	vi.useFakeTimers({ toFake: ["Date"] });
	host = installTestHost();
	pi = fakePi();
	senses = standInWatcher();
	jobs = standInJobs();
	announceSenseWatcher(pi.events, () => senses.watcher);
	announceJobHost(pi.events, jobs.host);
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
		content: [{ type: "text", text: "three messages" }],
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

const THREAD = result("slack_read_thread", {
	channel_id: "C0123ABCD",
	message_ts: "1744741123.450239",
});

describe("the Slack read interceptor", () => {
	it("leaves a first read as it is, and follows a second with the note", async () => {
		await loaded();
		expect(await handed(THREAD)).toBeUndefined();

		const second = handed(THREAD);
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		await stands(watched);

		expect(watched.said).toBe(`${UNIT} on=latest,replies`);
		expect(await second).toEqual({
			content: [
				{ type: "text", text: "three messages" },
				{
					type: "text",
					text: expect.stringMatching(
						/^\n\[harness\] This session has read the Slack thread 1744741123\.450239 in C0123ABCD more than once in ten minutes\. .*\(job j1\)/,
					),
				},
			],
		});
	});

	it("counts a read run by name through the tool gateway with it", async () => {
		await loaded();
		await handed(THREAD);

		void handed(
			result("tool_gateway_run_read_tool", {
				tool_name: "slack_read_thread",
				arguments: { channel_id: "C0123ABCD", ts: "1744741123.450239" },
			}),
		);

		expect(senses.watches).toHaveLength(1);
	});

	it("counts neither a read that failed nor a call that reads no thread", async () => {
		await loaded();
		await handed({ ...THREAD, isError: true });
		await handed(result("slack_search_public", { query: "gate" }));

		expect(await handed(THREAD)).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	it("counts each conversation's reads apart", async () => {
		await loaded();
		await handed(THREAD, "a");

		expect(await handed(THREAD, "b")).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	// The node matches a unit byte for byte, and nothing on a machine
	// tells the workspace's name but the setting.
	it("does nothing on a machine whose config names no workspace", async () => {
		await loaded(null);
		await handed(THREAD);

		expect(await handed(THREAD)).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	// Another realm's node takes a want for Slack and never reads it.
	it("does nothing in a realm that is not the machine's home", async () => {
		await loaded("acme", { MYCELIUM_REALM: "side", PI_HOME_REALM: "main" });
		await handed(THREAD);

		expect(await handed(THREAD)).toBeUndefined();
		expect(senses.watches).toEqual([]);
	});

	it("takes up a watch a move carried in, under the job it is given", async () => {
		await loaded();
		const taking = withSession("a", () =>
			offerCarried(pi.events, {
				kind: SLACK_WORD_WORK,
				unit: UNIT,
				startedAt: Date.now(),
			}),
		);
		taking?.start(jobs.adopt("j4"));
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		await stands(watched);

		expect(await handed(THREAD)).toMatchObject({
			content: [{}, { text: expect.stringContaining("(job j4)") }],
		});
	});
});
