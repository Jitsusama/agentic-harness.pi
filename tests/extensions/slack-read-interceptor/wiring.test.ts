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
import {
	latest,
	standInJobs,
	standInWatcher,
} from "../../support/sense-stand-ins.ts";
import { installTestHost } from "../../support/session-host.ts";
import { CHANNEL, stands, UNIT } from "./stand-ins.ts";

let host: ReturnType<typeof installTestHost>;
let pi: FakePi;
let senses: ReturnType<typeof standInWatcher>;
let jobs: ReturnType<typeof standInJobs>;
/** What the window was told as a session started. */
let notices: string[];

/** Start, or start again as a reload does, the session the extension is in. */
async function started(): Promise<void> {
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	const ui = { notify: (said: string) => notices.push(said) };
	await withSession("a", () => Promise.resolve(start?.({}, { ui })));
}

/**
 * Load the extension on a machine whose config settles `settled`: the
 * workspace `acme`, unless a case says otherwise.
 */
async function loaded(
	settled: { workspace?: string; warning?: string } = { workspace: "acme" },
): Promise<void> {
	slackReadInterceptor(pi, { settled: async () => settled });
	await started();
}

beforeEach(() => {
	// The date alone, so each read can be a look of its own.
	vi.useFakeTimers({ toFake: ["Date"] });
	host = installTestHost();
	pi = fakePi();
	senses = standInWatcher();
	jobs = standInJobs();
	notices = [];
	announceSenseWatcher(pi.events, () => senses.watcher);
	announceJobHost(pi.events, jobs.host);
});

afterEach(() => {
	vi.unstubAllEnvs();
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
		await loaded({});
		await handed(THREAD);

		expect(await handed(THREAD)).toBeUndefined();
		expect(senses.watches).toEqual([]);
		expect(notices).toEqual([]);
	});

	it("tells the window why, where the config's workspace can't be taken", async () => {
		await loaded({ warning: "Slack read interceptor: it is no one part." });
		await handed(THREAD);

		expect(await handed(THREAD)).toBeUndefined();
		expect(senses.watches).toEqual([]);
		expect(notices).toEqual(["Slack read interceptor: it is no one part."]);
	});

	// Which realm's node reads Slack is the machine's to say, and a
	// node that takes the want and never reads it tells nothing: so a
	// session in any realm says the sense, and none is named here.
	it("says the sense in whichever realm the session is in", async () => {
		vi.stubEnv("MYCELIUM_REALM", "side");
		vi.stubEnv("PI_HOME_REALM", "main");
		await loaded();
		await handed(THREAD);

		void handed(THREAD);

		expect(senses.watches).toHaveLength(1);
	});

	it("watches a channel read twice for its newest message alone", async () => {
		await loaded();
		const read = result("slack_read_channel", { channel_id: "C0123ABCD" });
		await handed(read);

		void handed(read);

		expect(latest(senses).said).toBe(`${CHANNEL.unit} on=latest`);
	});

	it("has a new load take up the watches that stand as its session starts", async () => {
		await loaded();
		await handed(THREAD);
		const second = handed(THREAD);
		const [watched] = senses.watches;
		if (watched === undefined) throw new Error("no sense was said");
		await stands(watched);
		await second;

		await started();

		expect(watched.stopped, "whether the old sense was lowered").toBe(true);
		expect(senses.live().map((one) => one.said)).toEqual([
			`${UNIT} on=latest,replies`,
		]);
	});

	it("watches no thread again whose job the person stopped", async () => {
		await loaded();
		await handed(THREAD);
		const second = handed(THREAD);
		await stands(latest(senses));
		await second;

		jobs.stop("person");
		await handed(THREAD);
		await handed(THREAD);

		expect(senses.watches).toHaveLength(1);
	});

	it("watches no more than four threads for a session at once", async () => {
		await loaded();
		for (let at = 1; at <= 5; at += 1) {
			const thread = result("slack_read_thread", {
				channel_id: "C0123ABCD",
				message_ts: `174474112${at}.450239`,
			});
			await handed(thread);
			const second = handed(thread);
			if (at <= 4)
				await stands(latest(senses), {
					unit: latest(senses).said.split(" ")[0],
				});
			await second;
		}

		expect(senses.watches).toHaveLength(4);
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
