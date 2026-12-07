/**
 * How the soak tells a hosted log from plain pi's: the differences once
 * each side's folder, time and id are labels, and what differs on every
 * run told apart from what differs in substance. report.test.ts says
 * what the latencies and the bar report.
 */
import { describe, expect, it } from "vitest";
import { parityOf } from "./parity.ts";
import { JOB, JOB_SAYS } from "./soak-provider.ts";
import { summaryOf } from "./turns.ts";

/** A message entry of a log, at `at` seconds past a fixed minute. */
function entry(
	role: string,
	content: unknown,
	at: number,
): Record<string, unknown> {
	return {
		type: "message",
		id: `e${at}`,
		timestamp: new Date(Date.UTC(2026, 10, 12, 9, 0, at)).toISOString(),
		message: { role, content },
	};
}

describe("a parity report", () => {
	it("finds no difference between logs that differ only by folder, time and id", () => {
		const hosted = [
			{ ...entry("user", "soak c0-t0 echo, please", 0), cwd: "/h/w1" },
		];
		const plain = [
			{
				...entry("user", "soak c0-t0 echo, please", 7),
				id: "other",
				cwd: "/p/w1",
			},
		];
		expect(
			parityOf(hosted, plain, { hosted: ["/h"], plain: ["/p"] }).differences,
			"the same turn",
		).toBe(0);
	});

	it("labels each folder a side is reached by, through its link and as pi names it", () => {
		// A seal reaches its folder through a link, and pi names the folder by
		// its real path, which is the link's less its last letter.
		const hosted = [
			{
				...entry("user", "soak c0-t0 echo, please", 0),
				cwd: "/tmp/e-a/w1",
				home: "/tmp/e-al/h",
			},
		];
		const plain = [
			{
				...entry("user", "soak c0-t0 echo, please", 0),
				cwd: "/tmp/e-b/w1",
				home: "/tmp/e-bl/h",
			},
		];
		expect(
			parityOf(hosted, plain, {
				hosted: ["/tmp/e-al", "/tmp/e-a"],
				plain: ["/tmp/e-bl", "/tmp/e-b"],
			}).first,
			"the same turn, each folder by either name",
		).toEqual([]);
	});

	it("counts an entry only one side wrote once", () => {
		const turn = entry("user", "soak c0-t0 echo, please", 0);
		const parity = parityOf(
			[{ type: "custom", customType: "host-only" }, turn],
			[turn],
			{ hosted: ["/h"], plain: ["/p"] },
		);
		expect(parity.first, "one extra entry, the turn alike").toEqual([
			{ path: "events.actual[0]", kind: "extra-event", actual: "custom" },
		]);
	});

	it("names where the words differ", () => {
		const parity = parityOf(
			[entry("user", "soak c0-t0 echo, please", 0)],
			[entry("user", "soak c0-t0 long, please", 0)],
			{ hosted: ["/h"], plain: ["/p"] },
		);
		expect(parity.where, "counted by place").toEqual({
			"events[:message].message.content": 1,
		});
		expect(parity.first, "the one difference").toEqual([
			{
				path: "events[0:message].message.content",
				expected: "soak c0-t0 long, please",
				actual: "soak c0-t0 echo, please",
			},
		]);
	});
});

/** How many differences a parity report names. */
const FIRST_NAMED = 10;

describe("a soak's parity, past what differs on every run", () => {
	it("names a difference of substance before those", () => {
		const sourced = (source: string) =>
			Array.from({ length: 11 }, () => ({
				type: "custom",
				customType: "journal",
				data: { source, journal: { last: { trace_id: source } } },
			}));
		const result = (text: string) =>
			entry("toolResult", [{ type: "text", text }], 2);
		const parity = parityOf(
			[...sourced("hosted"), result("(no output)")],
			[...sourced("plain"), result("soak bash c3-t5")],
			{ hosted: ["/h"], plain: ["/p"] },
		);
		expect(
			parity.differences,
			"each side's source and trace, and one",
		).toBeGreaterThan(FIRST_NAMED);
		expect(parity.unexpected, "only the result's words").toBe(1);
		expect(parity.first[0], "named first").toEqual({
			path: "events[11:message].message.content[0].text",
			expected: "soak bash c3-t5",
			actual: "(no output)",
		});
	});
});

describe("a soak's parity, past what each mode and restart writes", () => {
	const roots = { hosted: ["/h"], plain: ["/p"] };
	const aborted = (errorMessage: string) => ({
		...entry("assistant", [], 1),
		message: { role: "assistant", stopReason: "aborted", errorMessage },
	});
	const failed = (errorMessage: string) => ({
		...entry("assistant", [], 1),
		message: { role: "assistant", stopReason: "error", errorMessage },
	});
	const compacted = (firstKeptEntryId: string) => ({
		type: "compaction",
		summary: summaryOf("c0-t14"),
		firstKeptEntryId,
	});
	const cutOff = { type: "custom", customType: "job-session-cut-off" };

	it("expects interactive mode's name for an aborted answer's error, and no other", () => {
		expect(
			parityOf(
				[aborted("Operation aborted")],
				[aborted("Request aborted")],
				roots,
			).unexpected,
			"interactive mode names it itself",
		).toBe(0);
		expect(
			parityOf(
				[aborted("Operation aborted")],
				[aborted("Connection reset")],
				roots,
			).unexpected,
			"another error still counts",
		).toBe(1);
	});

	it("expects a job's report to name its own elapsed time, and no other difference", () => {
		const report = (command: string, took: string, output: string) => {
			const text = `\`${command}\` exited 0 after ${took}.\n${output}`;
			return entry("user", [{ type: "text", text }], 4);
		};
		expect(
			parityOf(
				[report(JOB, "2 seconds", JOB_SAYS)],
				[report(JOB, "1 second", JOB_SAYS)],
				roots,
			).unexpected,
			"a loaded machine takes longer",
		).toBe(0);
		expect(
			parityOf(
				[report(JOB, "1 minute 5s", JOB_SAYS)],
				[report(JOB, "58 seconds", JOB_SAYS)],
				roots,
			).unexpected,
			"past a minute, as it is said",
		).toBe(0);
		expect(
			parityOf(
				[report("echo other", "2 seconds", JOB_SAYS)],
				[report(JOB, "1 second", JOB_SAYS)],
				roots,
			).unexpected,
			"another command still counts",
		).toBe(1);
		expect(
			parityOf(
				[report(JOB, "2 seconds", "other")],
				[report(JOB, "1 second", JOB_SAYS)],
				roots,
			).unexpected,
			"other output still counts",
		).toBe(1);
	});

	it("leaves out the record of a steer a hosted viewer typed, counting it, and no other custom entry nor one plain pi wrote", () => {
		const asked = entry("user", "soak c0-t5 steer, please", 0);
		const words = entry("user", "soak c0-t5 steered, please", 2);
		const steered = [asked, words];
		const record = (customType: string) => ({
			type: "custom",
			id: customType,
			customType,
			data: { at: 2 },
		});
		const typed = [asked, record("typed-line-answer-first"), words];
		const roots = { hosted: ["/h"], plain: ["/p"] };

		expect(parityOf(typed, steered, roots), "typed").toMatchObject({
			differences: 0,
			typedLines: { hosted: 1, plain: 0 },
		});
		expect(parityOf(steered, typed, roots), "typed on plain pi").toMatchObject({
			unexpected: 1,
			typedLines: { hosted: 0, plain: 1 },
		});
		expect(
			parityOf([...steered, record("another")], steered, roots).unexpected,
			"another record",
		).toBe(1);
	});

	it("leaves out what a hosted conversation says as it wakes from a park, counting it, and no other message nor one plain pi wrote", () => {
		const asked = entry("user", "soak c0-t5 echo, please", 0);
		const echo = entry("assistant", "heard, ack c0-t5.", 1);
		const turn = [asked, echo];
		const said = (customType: string) => ({
			type: "custom_message",
			id: customType,
			customType,
			content: "This session was parked after 2 minutes idle.",
			display: true,
		});
		const woken = [...turn, said("park-woke")];
		const roots = { hosted: ["/h"], plain: ["/p"] };

		expect(parityOf(woken, turn, roots), "woken").toMatchObject({
			differences: 0,
			wakesSaid: { hosted: 1, plain: 0 },
		});
		expect(parityOf(turn, woken, roots), "woken on plain pi").toMatchObject({
			unexpected: 1,
			wakesSaid: { hosted: 0, plain: 1 },
		});
		expect(
			parityOf([...turn, said("another")], turn, roots).unexpected,
			"another message",
		).toBe(1);
		expect(
			parityOf(woken, turn, roots, true),
			"woken after a restart cut it",
		).toMatchObject({ unexpected: 0, wakesSaid: { hosted: 1, plain: 0 } });
		expect(
			parityOf(turn, woken, roots, true),
			"woken on plain pi after a restart cut it",
		).toMatchObject({ unexpected: 1, wakesSaid: { hosted: 0, plain: 1 } });
	});

	it("expects a compaction to keep from an entry each side names its own way", () => {
		expect(
			parityOf([compacted("a1b2c3d4")], [compacted("e5f6a7b8")], roots)
				.unexpected,
			"ids drawn apart",
		).toBe(0);
	});

	it("expects a compaction straight after a wake to count what the wake said, and no more", () => {
		const woke = {
			type: "custom_message",
			customType: "park-woke",
			content: "w".repeat(145),
			display: true,
		};
		const counted = (tokensBefore: number, untagged: number) => ({
			...compacted("a1b2c3d4"),
			tokensBefore,
			details: { contributions: { selection: { untagged } } },
		});
		const turn = [
			entry("user", "soak c0-t13 echo, please", 0),
			entry("assistant", "heard, ack c0-t13.", 1),
		];
		const steer = entry("user", "soak c0-t14 abort, please", 2);
		const plain = [...turn, counted(110, 27)];
		const unexpected = (
			hosted: readonly Record<string, unknown>[],
			against: readonly Record<string, unknown>[] = plain,
		) => parityOf(hosted, against, roots).unexpected;

		expect(
			unexpected([...turn, woke, counted(147, 28)]),
			"the wake's 145 letters, 37 tokens, and the answer kept from it dropped",
		).toBe(0);
		expect(
			parityOf([...turn, woke, counted(147, 28)], plain, roots, true)
				.unexpected,
			"after a restart cut it",
		).toBe(0);
		expect(
			unexpected(
				[...plain, ...turn, woke, counted(147, 28)],
				[...plain, ...plain],
			),
			"the second compaction, found past the entries before it",
		).toBe(0);
		expect(
			unexpected(
				[...turn, woke, steer, aborted("Operation aborted"), counted(147, 27)],
				[...turn, steer, aborted("Request aborted"), counted(110, 27)],
			),
			"a wake before an answer cut off, which no provider counted",
		).toBe(0);
		expect(
			unexpected(
				[...turn, woke, steer, failed("overloaded"), counted(147, 27)],
				[...turn, steer, failed("overloaded"), counted(110, 27)],
			),
			"a wake before an answer that failed, which no provider counted",
		).toBe(0);
		expect(
			unexpected(
				[...turn, woke, steer, aborted("Operation aborted"), counted(147, 28)],
				[...turn, steer, aborted("Request aborted"), counted(110, 27)],
			),
			"a message more where the wake was not the last thing said",
		).toBe(1);
		expect(
			unexpected([...turn, woke, woke, counted(184, 28)]),
			"two wakes: both said, and the one answer dropped",
		).toBe(0);
		expect(
			unexpected([...turn, woke, woke, counted(147, 29)]),
			"two wakes counted as one, and a message for each",
		).toBe(2);
		expect(
			unexpected(
				[...turn, woke, counted(147, 28), counted(147, 28)],
				[...plain, counted(110, 27)],
			),
			"a compaction straight after one, which holds no answer the wake follows",
		).toBe(2);
		expect(
			unexpected([woke, ...turn, counted(147, 28)]),
			"a wake an answer came after",
		).toBe(2);
		expect(
			unexpected(
				[...turn, woke, counted(110, 27), ...turn, counted(147, 28)],
				[...plain, ...plain],
			),
			"a wake before an earlier compaction and an answer since",
		).toBe(2);
		expect(
			unexpected([...turn, counted(147, 28), woke]),
			"a wake said after it",
		).toBe(2);
		expect(
			unexpected([...turn, woke, counted(120, 28)]),
			"part of what the wake said",
		).toBe(1);
		expect(
			unexpected([...turn, woke, counted(148, 29)]),
			"more than the wake said",
		).toBe(2);
		expect(
			unexpected([...turn, woke, counted(109, 26)]),
			"fewer than plain pi's",
		).toBe(2);
	});

	it("compares a restarted conversation's messages alone, and says so", () => {
		const echo = entry("assistant", "heard, ack c1-t5.", 3);
		const restarted = parityOf([cutOff, echo], [echo], roots, true);
		expect(restarted, "the host's own record of the restart").toMatchObject({
			customsLeftOut: true,
			unexpected: 0,
		});
		expect(
			parityOf([cutOff, echo], [echo], roots).unexpected,
			"counted where nothing restarted",
		).toBe(1);
		expect(
			parityOf([cutOff, entry("assistant", "other", 3)], [echo], roots, true)
				.unexpected,
			"its messages still compared",
		).toBeGreaterThan(0);
	});
});

describe("a soak's parity, past the provider's numbering", () => {
	it("leaves out the id the provider numbers its answers by", () => {
		const answered = (id: string) => ({
			...entry("assistant", "heard, ack c0-t0.", 1),
			message: { role: "assistant", content: "heard", responseId: id },
		});
		expect(
			parityOf([answered("msg_soak_2")], [answered("msg_soak_76")], {
				hosted: ["/h"],
				plain: ["/p"],
			}).differences,
			"the same answer, numbered apart",
		).toBe(0);
	});
});
