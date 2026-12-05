/**
 * A handed-off call keeps what it last showed, for its job to say when
 * the jobs tool's read asks.
 *
 * A session with a gate in the background could tell one going well
 * from one stuck on its first step only by having the command write a
 * log (the count of waits, 5 December).
 */

import { randomBytes } from "node:crypto";
import {
	type AgentToolResult,
	type AgentToolUpdateCallback,
	createEventBus,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { runOrHandOff } from "../../../lib/jobs/hand-off.ts";
import { announceJobHost, type JobSpec } from "../../../lib/jobs/index.ts";

/** The conversation calling: one per test process, as each pi has its own. */
const SESSION = `test-${process.pid}`;

const disposers: (() => void)[] = [];
afterEach(() => {
	for (const dispose of disposers.splice(0)) dispose();
});

/** A job host that records what it was asked to hold. */
function recordingHost() {
	const bus = createEventBus();
	const specs: JobSpec[] = [];
	disposers.push(
		announceJobHost(bus, {
			start(spec) {
				specs.push(spec);
				return {
					id: `j${specs.length}`,
					signal: new AbortController().signal,
					finish: () => {},
					onDelivered: () => {},
					withdraw: () => false,
				};
			},
		}),
	);
	return { bus, specs };
}

/**
 * A command moved to a job at once, which prints what the test has it
 * print and ends as the test does. `now` reads the test's clock.
 */
async function moved(command: string, now?: () => number) {
	const { bus, specs } = recordingHost();
	let end: (result: AgentToolResult<undefined>) => void = () => {};
	let update: AgentToolUpdateCallback<undefined> = () => {};
	disposers.push(() => end({ content: [], details: undefined }));
	await runOrHandOff({
		kind: "shell",
		label: command,
		noun: "background command",
		stopping: (jobId) => `Stop it with ${jobId}.`,
		filePrefix: "pi-test",
		input: { command },
		session: SESSION,
		nested: false,
		signal: undefined,
		onUpdate: undefined,
		bus,
		run: (_signal, onUpdate) => {
			update = onUpdate;
			return new Promise<AgentToolResult<undefined>>((resolve) => {
				end = resolve;
			});
		},
		afterMs: 0,
		...(now ? { now } : {}),
	});
	return {
		print: (text: string) =>
			update({ content: [{ type: "text", text }], details: undefined }),
		shown: () => specs[0]?.shown?.(),
	};
}

describe("what a handed-off call has shown so far", () => {
	it("is nothing, and quiet since it started, before it shows anything", async () => {
		let clock = 1_000;
		const job = await moved("pnpm test", () => clock);
		clock = 3_000;

		const shown = job.shown();

		expect(shown).toEqual({ output: "", silentForMs: 2_000 });
	});

	it("is what it last showed, with how long it has been quiet", async () => {
		let clock = 1_000;
		const job = await moved("pnpm test", () => clock);
		clock = 4_000;
		job.print("ran 40 of 300\nran 80 of 300");
		clock = 9_000;
		// Shown again unchanged, which is no new output.
		job.print("ran 40 of 300\nran 80 of 300");

		const shown = job.shown();

		expect(shown).toEqual({
			output: "ran 40 of 300\nran 80 of 300",
			silentForMs: 5_000,
		});
	});

	it("is scrubbed, as what a stream shows is", async () => {
		// Made as the test runs, so the repository holds no credential's shape.
		const value = `z9${randomBytes(19).toString("hex")}`;
		const job = await moved("./show-config");
		job.print(`loading\nPROXY_CRED=${value}\nmore`);

		const shown = job.shown();

		expect(shown?.output, "no value it showed is said").not.toContain(value);
		expect(shown?.output).toMatch(/PROXY_CRED=\[secret \w+: PROXY_CRED\]/);
	});
});
