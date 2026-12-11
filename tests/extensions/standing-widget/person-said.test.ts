/**
 * The tool a session asks for the count of the person's lines: loaded
 * on demand, answered from this machine's record, with no word of any
 * line and a plain sentence for a time it can't read.
 */

import { rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stateDir } from "../../../lib/internal/paths.ts";
import { keepOwnLine } from "../../../lib/internal/session/own-lines.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { loaded } from "./told-session.ts";

const ALPHA = "019a0000-0000-7000-8000-0000abcd1234";
const SECRET = "the words nobody is read";

/** Noon on a Friday, UTC. */
const NOON = Date.UTC(2026, 11, 11, 12);
const MINUTE = 60_000;
const at = (ms: number) => new Date(ms).toISOString();

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOON + 10 * MINUTE);
	rmSync(stateDir("own-lines"), { recursive: true, force: true });
});

afterEach(() => {
	vi.useRealTimers();
	rmSync(stateDir("own-lines"), { recursive: true, force: true });
});

/** Keep a line said `when`, as the record's writer does. */
function said(when: number): void {
	const why = keepOwnLine(
		stateDir("own-lines"),
		{
			at: when,
			session: ALPHA,
			machine: "saturn",
			words: SECRET,
			how: "typed",
		},
		"UTC",
	);
	expect(why, "the line was kept").toBeUndefined();
}

/** The tool as a session with the extension loaded holds it. */
function tool() {
	const found = loaded().pi.recorded.tools.find(
		(each) => each.name === "person_said",
	);
	if (found === undefined) throw new Error("no tool named person_said");
	return found;
}

/** What the tool answers `params` with, as text. */
async function answer(params: Record<string, unknown>): Promise<string> {
	const result = await tool().execute(
		"call",
		params as never,
		undefined,
		undefined,
		{} as never,
	);
	return result.content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("\n");
}

describe("the count of the person's lines, asked by a session", () => {
	it("is a tool loaded on demand, named to every session by one short line", () => {
		expect(tool()).toMatchObject({ exposure: "deferred" });
		// The line is in every session's list of what it can load.
		expect(tool().promptSnippet?.length).toBeLessThanOrEqual(100);
	});

	it("counts the lines of this machine's record between two times", async () => {
		said(NOON);
		said(NOON + MINUTE);
		said(NOON + 5 * MINUTE);

		const text = await answer({ from: at(NOON), to: at(NOON + 2 * MINUTE) });

		expect(text).toContain(
			`By the record kept on this machine, between ${at(NOON)} and ${at(NOON + 2 * MINUTE)} the person said 2 lines to 1 session.`,
		);
		expect(text).toContain(`- ${sessionAddress(ALPHA)} on no quest: 2 lines`);
		expect(text).not.toContain(SECRET);
		expect(text).not.toContain("saturn");
	});

	it("counts up to now where no end is given", async () => {
		said(NOON);
		said(NOON + 5 * MINUTE);

		const text = await answer({ from: at(NOON) });

		expect(text).toContain(
			`between ${at(NOON)} and ${at(NOON + 10 * MINUTE)} the person said 2 lines`,
		);
	});

	it("takes a time with its offset", async () => {
		said(NOON);

		const text = await answer({ from: "2026-12-11T06:59:00-05:00" });

		expect(text).toContain(`between ${at(NOON - MINUTE)} and`);
		expect(text).toContain("the person said 1 line to 1 session");
	});

	it("says plainly that a time it can't read is none, and counts nothing", async () => {
		said(NOON);

		expect(await answer({ from: "since five" })).toBe(
			"`from` is no time: say it as an ISO time with its offset, such as 2026-12-11T05:21:09Z.",
		);
		expect(await answer({ from: at(NOON), to: "later" })).toBe(
			"`to` is no time: say it as an ISO time with its offset, such as 2026-12-11T05:21:09Z.",
		);
	});

	it("takes no time that says no offset, which a machine would read in its own zone", async () => {
		expect(await answer({ from: "2026-12-11T12:00:00" })).toBe(
			"`from` is no time: say it as an ISO time with its offset, such as 2026-12-11T05:21:09Z.",
		);
		expect(await answer({ from: "2026-12-11" })).toBe(
			"`from` is no time: say it as an ISO time with its offset, such as 2026-12-11T05:21:09Z.",
		);
	});

	it("says a start after now is that, where no end was given to blame", async () => {
		expect(await answer({ from: at(NOON + 60 * MINUTE) })).toBe(
			"`from` is after now, so there is no span to count yet: check its offset.",
		);
	});

	it("says plainly that a span ending before it begins is none", async () => {
		expect(await answer({ from: at(NOON), to: at(NOON - MINUTE) })).toBe(
			"`to` is before `from`, so there is no span to count.",
		);
	});

	it("gives the count itself beside the words, with no word of a line", async () => {
		said(NOON);

		const result = await tool().execute(
			"call",
			{ from: at(NOON - MINUTE) } as never,
			undefined,
			undefined,
			{} as never,
		);

		expect(result.details).toMatchObject({ said: 1, started: 0 });
		expect(JSON.stringify(result)).not.toContain(SECRET);
	});
});
