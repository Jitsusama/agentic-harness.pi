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
 * print and ends as the test does. `now` reads the test's clock, and
 * `over` is what the call says of itself beyond a command's words.
 */
async function moved(
	command: string,
	now?: () => number,
	over: { shows?: boolean; quiet?: string } = { shows: true },
) {
	const { bus, specs } = recordingHost();
	let end: (result: AgentToolResult<undefined>) => void = () => {};
	let update: AgentToolUpdateCallback<undefined> = () => {};
	disposers.push(() => end({ content: [], details: undefined }));
	const answer = await runOrHandOff({
		kind: "shell",
		label: command,
		noun: "background command",
		stopping: (jobId) => `Stop it with ${jobId}.`,
		filePrefix: "pi-test",
		input: { command },
		...over,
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
	const [said] = answer.content;
	return {
		print: (text: string) =>
			update({ content: [{ type: "text", text }], details: undefined }),
		shown: () => specs[0]?.shown?.(),
		spec: () => specs[0],
		/** What the call answered as it moved. */
		handOff: said?.type === "text" ? said.text : "",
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
		job.print("ran 40 of 300\nran 80 of 300\n");
		clock = 9_000;
		// Shown again unchanged, which is no new output.
		job.print("ran 40 of 300\nran 80 of 300\n");

		const shown = job.shown();

		expect(shown).toEqual({
			output: "ran 40 of 300\nran 80 of 300\n",
			silentForMs: 5_000,
		});
	});

	it("is its whole lines, never one still being written", async () => {
		const job = await moved("pnpm test");
		job.print("ran 40 of 300\nran 8");

		const shown = job.shown();

		expect(shown?.output).toBe("ran 40 of 300\n");
	});

	it("stops short of a private key whose end has yet to arrive", async () => {
		const body = randomBytes(24).toString("base64");
		const job = await moved("cat key");
		job.print(
			`reading\n-----BEGIN OPENSSH PRIVATE KEY-----\n${body}\n${body}\n`,
		);

		const shown = job.shown();

		expect(shown?.output).toBe("reading\n");
	});

	it("carries the call's own words for having shown nothing", async () => {
		const quiet = "It has printed nothing. It pipes through tail.";
		const job = await moved("make | tail", undefined, { shows: true, quiet });

		const shown = job.shown();

		expect(shown?.quiet).toBe(quiet);
		expect(job.handOff).toContain(
			"To see what it has shown since, call the jobs tool's read with j1; never read it to wait, since its result arrives by itself.",
		);
	});

	it("is not kept for a call that reports nothing as it runs, nor offered", async () => {
		const job = await moved("council on a change", undefined, {});

		const spec = job.spec();

		expect(spec).toEqual({ kind: "shell", label: "council on a change" });
		expect(job.handOff).not.toContain("read");
	});

	it("is scrubbed, as what a stream shows is", async () => {
		// Made as the test runs, so the repository holds no credential's shape.
		const value = `z9${randomBytes(19).toString("hex")}`;
		const job = await moved("./show-config");
		job.print(`loading\nPROXY_CRED=${value}\nmore\n`);

		const shown = job.shown();

		expect(shown?.output, "no value it showed is said").not.toContain(value);
		expect(shown?.output).toMatch(/PROXY_CRED=\[secret \w+: PROXY_CRED\]/);
	});

	it("is read as the command started, a printed environment as one", async () => {
		// A bare value, which only the command says is the environment's.
		const value = `z9${randomBytes(19).toString("hex")}`;
		const job = await moved("printenv PROXY_ACCESS");
		job.print(`${value}\n`);

		const shown = job.shown();

		expect(shown?.output, "no value it showed is said").not.toContain(value);
	});
});
