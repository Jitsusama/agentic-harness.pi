/**
 * The `jobs` tool over a registry a reload carried from older code.
 *
 * A reload hands the session's registry on as it is, so a session that
 * started before the tool existed holds a registry without
 * `stopForAgent` from then on, however often it reloads. On 24 October
 * the first live stop answered "jobs?.stopForAgent is not a function"
 * and the job ran on. The registry every version has carried is
 * `createJobs` with `stopForAgent` taken away.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import {
	createJobs,
	type Jobs,
} from "../../../extensions/job-workflow/jobs.ts";
import type { JobResult } from "../../../extensions/job-workflow/outbox.ts";
import {
	MOST_READ_CHARS,
	MOST_READ_LINES,
	READ_LINES,
	registerJobsTool,
} from "../../../extensions/job-workflow/tool.ts";
import { jobStopOf } from "../../../lib/jobs/index.ts";

interface Answer {
	content: { type: string; text?: string }[];
	isError?: boolean;
}

interface Tool {
	execute: (
		toolCallId: string,
		params: Record<string, unknown>,
	) => Promise<Answer>;
}

/** A registry as code from before the tool built it. */
function olderRegistry(posted: JobResult[]): Omit<Jobs, "stopForAgent"> {
	const { stopForAgent: _newer, ...older } = createJobs(
		(result) => posted.push(result),
		() => {},
	);
	return older;
}

/** The tool, reading `jobs` as the session's registry. */
function toolOver(jobs: Omit<Jobs, "stopForAgent">) {
	let tool: Tool | undefined;
	const pi = {
		registerTool: (registered: Tool) => {
			tool = registered;
		},
	};
	registerJobsTool(pi as unknown as ExtensionAPI, () => jobs);
	if (!tool) throw new Error("the jobs tool was not registered");
	const registered = tool;
	return async (params: Record<string, unknown>) => {
		const answer = await registered.execute("call-1", params);
		return { ...answer, text: answer.content[0]?.text ?? "" };
	};
}

/** A registry as this version builds it. */
function registry(): Jobs {
	return createJobs(
		() => {},
		() => {},
	);
}

/** `count` lines, numbered from one. */
function numbered(count: number): string {
	return Array.from({ length: count }, (_, at) => `line ${at + 1}`).join("\n");
}

describe("the jobs tool reading a running job", () => {
	/** What every read of a running job ends with, so it isn't read to wait. */
	const ARRIVES =
		"Its result arrives as a message of its own when it ends, so carry on with other work; never read it again just to wait.";

	it("says what it has shown so far, how long ago, and stops nothing", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "pnpm test",
			shown: () => ({ output: "ran 40 of 300\n", silentForMs: 12_000 }),
		});

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer).not.toMatchObject({ isError: true });
		expect(answer.text).toBe(
			`${job.id} shell (running): pnpm test\nLast output, 12 seconds ago:\nran 40 of 300\n${ARRIVES}`,
		);
		expect(job.signal.aborted, "a read leaves the work running").toBe(false);
		expect(jobs.list()).toHaveLength(1);
	});

	it("reads its output anew at each call", async () => {
		const jobs = registry();
		let output = "step 1";
		const job = jobs.start({
			kind: "shell",
			label: "make",
			shown: () => ({ output, silentForMs: 0 }),
		});
		const call = toolOver(jobs);

		const first = await call({ action: "read", id: job.id });
		output = "step 1\nstep 2";
		const second = await call({ action: "read", id: job.id });

		expect(first.text).not.toContain("step 2");
		expect(second.text).toContain("step 1\nstep 2");
	});

	it("says its last forty lines unless told how many, and never more than its bound", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "make",
			shown: () => ({ output: numbered(1_000), silentForMs: 0 }),
		});
		const call = toolOver(jobs);
		const linesOf = (text: string) => text.split("\n").slice(2, -1);

		const plain = await call({ action: "read", id: job.id });
		const three = await call({ action: "read", id: job.id, lines: 3 });
		const most = await call({ action: "read", id: job.id, lines: 5_000 });
		const none = await call({ action: "read", id: job.id, lines: 0 });

		expect(READ_LINES).toBe(40);
		expect(linesOf(plain.text)).toEqual(numbered(1_000).split("\n").slice(-40));
		expect(linesOf(three.text)).toEqual(["line 998", "line 999", "line 1000"]);
		expect(linesOf(most.text)).toHaveLength(MOST_READ_LINES);
		expect(linesOf(none.text)).toEqual(["line 1000"]);
	});

	it("cuts lines too long to say whole from the front, and says so", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "make",
			shown: () => ({
				output: `${"a".repeat(MOST_READ_CHARS)}\nthe end`,
				silentForMs: 0,
			}),
		});

		const answer = await toolOver(jobs)({ action: "read", id: job.id });
		const said = answer.text.split("\n").slice(2, -1);

		expect(said[0]).toBe(`[cut to the last ${MOST_READ_CHARS} characters]`);
		expect(said.slice(1).join("\n")).toHaveLength(MOST_READ_CHARS);
		expect(said.at(-1), "the end is what is kept").toBe("the end");
	});

	it("says so when it has shown nothing yet, and for how long", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "sleep 600",
			shown: () => ({ output: " \n", silentForMs: 5_000 }),
		});

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer.text).toBe(
			`${job.id} shell (running): sleep 600\nIt has shown no whole line yet. It has been quiet for 5 seconds.\n${ARRIVES}`,
		);
	});

	it("says the call's own words of why it has shown nothing, where it has some", async () => {
		const jobs = registry();
		const quiet = "It has printed nothing. It pipes through tail.";
		const job = jobs.start({
			kind: "shell",
			label: "make | tail",
			shown: () => ({ output: "", silentForMs: 1_800_000, quiet }),
		});

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer.text).toBe(
			`${job.id} shell (running): make | tail\n${quiet} It has been quiet for 30 minutes.\n${ARRIVES}`,
		);
	});

	it("says why instead of output that could not be scrubbed", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "printenv",
			shown: () => ({
				output: "",
				silentForMs: 0,
				withheld: "What it has shown so far is withheld.",
			}),
		});

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer.text).toBe(
			`${job.id} shell (running): printenv\nWhat it has shown so far is withheld.\n${ARRIVES}`,
		);
	});

	it("says a job that keeps nothing to read keeps none, as a fleet's or older code's doesn't", async () => {
		const jobs = olderRegistry([]);
		const job = jobs.start({ kind: "subagent", label: "three lanes" });

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer).not.toMatchObject({ isError: true });
		expect(answer.text).toBe(
			`${job.id} subagent (running): three lanes\nWhat it shows isn't kept for reading here: only a background command's is, and not one from before a reload or a move. ${ARRIVES}`,
		);
	});

	it("says a finished job's result is on its way, reading nothing of it", async () => {
		const jobs = registry();
		const job = jobs.start({
			kind: "shell",
			label: "make",
			shown: () => ({ output: "half done", silentForMs: 0 }),
		});
		job.finish({ summary: "done" });

		const answer = await toolOver(jobs)({ action: "read", id: job.id });

		expect(answer).not.toMatchObject({ isError: true });
		expect(answer.text).toBe(
			`${job.id} has finished, and its result is on its way as a message of its own.`,
		);
	});

	it("refuses with no id, or one this session doesn't hold", async () => {
		const call = toolOver(registry());

		const bare = await call({ action: "read" });
		const unknown = await call({ action: "read", id: "j99" });

		expect(bare).toMatchObject({ isError: true });
		expect(bare.text).toBe(
			"Nothing was read: read needs an id. Call jobs list to see them.",
		);
		expect(unknown).toMatchObject({ isError: true });
		expect(unknown.text).toMatch(/holds nothing in the background as j99/);
		expect(unknown.text, "a job stopped here said no result").toContain(
			"unless it was stopped here",
		);
	});

	it("still tells a stop with no id that stop needs one", async () => {
		const bare = await toolOver(registry())({ action: "stop" });

		expect(bare).toMatchObject({ isError: true });
		expect(bare.text).toBe(
			"Nothing was stopped: stop needs an id. Call jobs list to see them.",
		);
	});
});

describe("the jobs tool over a registry carried from older code", () => {
	it("stops a running job, through the stop that registry has", async () => {
		const posted: JobResult[] = [];
		const jobs = olderRegistry(posted);
		const job = jobs.start({ kind: "shell", label: "sleep 4321 | cat" });
		const call = toolOver(jobs);

		const answer = await call({ action: "stop", id: job.id });

		expect(answer).not.toMatchObject({ isError: true });
		expect(answer.text).toContain(`Stopped ${job.id}`);
		expect(job.signal.aborted, "the older registry's stop stops the job").toBe(
			true,
		);
		// The older stop is the person's, and it says so in a message; the
		// answer warns that the message is this stop, not a second one.
		expect(jobStopOf(job.signal)).toBe("person");
		expect(posted).toHaveLength(1);
		expect(answer.text).toMatch(/message .* follows/i);
	});

	it("refuses a job that has finished, or one it does not hold", async () => {
		const jobs = olderRegistry([]);
		const done = jobs.start({ kind: "subagent", label: "three lanes" });
		done.finish({ summary: "agreed" });
		const call = toolOver(jobs);

		const finished = await call({ action: "stop", id: done.id });
		const unknown = await call({ action: "stop", id: "j99" });

		expect(finished).toMatchObject({ isError: true });
		expect(finished.text).toMatch(/already finished/);
		expect(unknown).toMatchObject({ isError: true });
		expect(unknown.text).toMatch(/holds nothing in the background as j99/);
	});
});
