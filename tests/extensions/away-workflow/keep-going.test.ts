import { describe, expect, it } from "vitest";
import {
	type Absence,
	afterRun,
	combine,
	freshMemory,
	MAX_IDLE_RUNS,
	MAX_NUDGES,
	type RunSummary,
	summarize,
} from "../../../extensions/away-workflow/keep-going.ts";

const ABSENCE: Absence = {
	since: "2026-10-12T22:00:00.000Z",
	goal: "work through the remaining subquests",
	held: 0,
};

function ran(lastText: string, toolCalls = 1): RunSummary {
	return { lastText, toolCalls, aborted: false };
}

describe("after a run, while the person is away", () => {
	it("sends a run that did not say Done or Blocked back, with the goal", () => {
		const verdict = afterRun(
			ran("Summary of progress so far."),
			ABSENCE,
			freshMemory(),
		);

		expect(verdict.kind).toBe("nudge");
		const text = verdict.kind === "nudge" ? verdict.text : "";
		expect(text).toContain("work through the remaining subquests");
		expect(text).toContain("`Done:`");
		expect(text).toContain("`Blocked:`");
	});

	it("sends back a question, since nobody is there to answer it", () => {
		expect(
			afterRun(ran("Want me to open the PR?"), ABSENCE, freshMemory()).kind,
		).toBe("nudge");
	});

	it("names the plan's progress and what is held", () => {
		const verdict = afterRun(
			ran("ok"),
			{
				...ABSENCE,
				held: 2,
				progress: {
					document: "PLAN-1",
					done: 4,
					total: 10,
					next: "Write docs",
				},
			},
			freshMemory(),
		);

		const text = verdict.kind === "nudge" ? verdict.text : "";
		expect(text).toContain("PLAN-1: 4 of 10 items done. Next: Write docs");
		expect(text).toContain("2 calls are held");
	});

	it("lets a blocked run rest", () => {
		expect(
			afterRun(ran("Blocked: needs your login"), ABSENCE, freshMemory()),
		).toEqual({
			kind: "rest",
			why: "blocked",
		});
	});

	it("lets a run waiting on a peer rest while something will wake it", () => {
		const absence = { ...ABSENCE, wakers: ["a question awaiting an answer"] };

		expect(
			afterRun(ran("Waiting: 1OGSE7's round on #12"), absence, freshMemory()),
		).toEqual({ kind: "rest", why: "waiting" });
	});

	// Blocked: said again rests, since it reaches the person; Waiting:
	// reaches nobody, so resting on it with no waker would be unseen.
	it("sends a waiting run with nothing to wake it back each time, saying its own label", () => {
		const memory = freshMemory();
		const absence = { ...ABSENCE, wakers: [] };

		const first = afterRun(ran("Waiting: #12 merging"), absence, memory);
		const again = afterRun(ran("Waiting: #12 merging"), absence, memory);

		const text = first.kind === "nudge" ? first.text : "";
		expect(text).toContain("You ended with Waiting:");
		expect(text).toContain("a Waiting: line does not end the run");
		expect(text, "nothing to ask the user").not.toContain("mesh_wait");
		expect(again).toMatchObject({ kind: "nudge" });
	});

	it("lets a blocked run rest while something it started will wake it", () => {
		const absence = { ...ABSENCE, wakers: ["1 background job"] };

		expect(
			afterRun(ran("Blocked: waiting on #12 merging"), absence, freshMemory()),
		).toEqual({ kind: "rest", why: "blocked" });
	});

	it("sends a blocked run with nothing to wake it back once, naming the ways", () => {
		const memory = freshMemory();
		const absence = { ...ABSENCE, wakers: [] };

		const first = afterRun(
			ran("Blocked: waiting on #12 merging"),
			absence,
			memory,
		);
		const again = afterRun(
			ran("Blocked: waiting on #12 merging"),
			absence,
			memory,
		);

		expect(first).toMatchObject({ kind: "nudge" });
		const text = first.kind === "nudge" ? first.text : "";
		expect(text).toContain("nothing is set to wake this session");
		expect(text).toContain("background: true");
		expect(text).toContain("mesh_wait");
		expect(again).toEqual({ kind: "rest", why: "blocked" });
	});

	it("sends a new Blocked line with nothing to wake it back again", () => {
		const memory = freshMemory();
		const absence = { ...ABSENCE, wakers: [] };

		afterRun(ran("Blocked: waiting on #12 merging"), absence, memory);
		const other = afterRun(
			ran("Blocked: waiting on the 06:00 measure"),
			absence,
			memory,
		);

		expect(other).toMatchObject({ kind: "nudge" });
	});

	it("lets a done run rest when nothing says otherwise", () => {
		expect(afterRun(ran("Done: merged"), ABSENCE, freshMemory())).toEqual({
			kind: "rest",
			why: "done",
		});
	});

	it("sends a premature Done back once, then takes the model's word", () => {
		const memory = freshMemory();
		const absence = {
			...ABSENCE,
			progress: { document: "PLAN-1", done: 8, total: 10 },
		};

		const first = afterRun(ran("Done: finished"), absence, memory);
		const second = afterRun(
			ran("Done: the last two are out of scope"),
			absence,
			memory,
		);

		expect(first.kind === "nudge" && first.text).toContain(
			"still has 2 open items",
		);
		expect(second).toEqual({ kind: "rest", why: "done" });
	});

	it("stops after idle runs in a row, says so, and stays quiet", () => {
		const memory = freshMemory();
		const verdicts = Array.from({ length: MAX_IDLE_RUNS + 1 }, () =>
			afterRun(ran("thinking about it", 0), ABSENCE, memory),
		);

		expect(verdicts.slice(0, MAX_IDLE_RUNS - 1).map((v) => v.kind)).toEqual(
			new Array(MAX_IDLE_RUNS - 1).fill("nudge"),
		);
		const warned = verdicts[MAX_IDLE_RUNS - 2];
		expect(warned?.kind === "nudge" && warned.text).toContain("one more");
		expect(verdicts[MAX_IDLE_RUNS - 1]?.kind).toBe("stop");
		expect(verdicts[MAX_IDLE_RUNS]?.kind).toBe("quiet");
	});

	it("still lets a Blocked ask rest once stopped, so it reaches the person", () => {
		const memory = freshMemory();
		const absence = { ...ABSENCE, wakers: [] };
		const idle = (text: string) => ran(text, 0);
		for (let i = 0; i < MAX_IDLE_RUNS; i++)
			afterRun(idle("Waiting: #12 merging"), absence, memory);

		expect(afterRun(idle("Waiting: #12 merging"), absence, memory)).toEqual({
			kind: "quiet",
		});
		expect(afterRun(idle("Blocked: your OTP"), absence, memory)).toEqual({
			kind: "rest",
			why: "blocked",
		});
	});

	it("lets a Blocked ask said again rest with a Waiting run between them", () => {
		const memory = freshMemory();
		const absence = { ...ABSENCE, wakers: [] };
		afterRun(ran("Blocked: your OTP"), absence, memory);
		afterRun(ran("Waiting: #12 merging"), absence, memory);

		expect(afterRun(ran("Blocked: your OTP"), absence, memory)).toEqual({
			kind: "rest",
			why: "blocked",
		});
	});

	it("does not count a run that used tools as idle", () => {
		const memory = freshMemory();
		for (let i = 0; i < MAX_IDLE_RUNS * 2; i++) {
			expect(afterRun(ran("still going", i % 2), ABSENCE, memory).kind).toBe(
				"nudge",
			);
		}
	});

	it("stops after the most nudges one absence allows, however busy", () => {
		const memory = freshMemory();
		for (let i = 0; i < MAX_NUDGES; i++) afterRun(ran("busy"), ABSENCE, memory);

		expect(afterRun(ran("busy"), ABSENCE, memory).kind).toBe("stop");
	});

	it("starts every absence with fresh bounds", () => {
		const memory = freshMemory();
		for (let i = 0; i < MAX_IDLE_RUNS; i++)
			afterRun(ran("", 0), ABSENCE, memory);

		expect(
			afterRun(ran("", 0), { ...ABSENCE, since: "later" }, memory).kind,
		).toBe("nudge");
	});
});

describe("reading a run from pi's messages", () => {
	it("takes the last assistant text, every tool call, and whether it was stopped", () => {
		const run = summarize([
			{ role: "assistant", content: [{ type: "toolCall", name: "read" }] },
			{ role: "toolResult", content: [] },
			{
				role: "assistant",
				content: [
					{ type: "thinking", thinking: "hmm" },
					{ type: "text", text: "last" },
					{ type: "toolCall", name: "bash" },
				],
				stopReason: "aborted",
			},
		]);

		expect(run).toEqual({ lastText: "last", toolCalls: 2, aborted: true });
	});

	it("adds up a run that ended more than once before it settled", () => {
		expect(
			combine(
				{ lastText: "a", toolCalls: 2, aborted: false },
				{ lastText: "b", toolCalls: 1, aborted: false },
			),
		).toEqual({ lastText: "b", toolCalls: 3, aborted: false });
	});
});
