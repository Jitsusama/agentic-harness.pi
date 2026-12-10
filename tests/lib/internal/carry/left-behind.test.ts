/**
 * What a carry says where its session ran another harness than its
 * machine has in its place: in its conversation, which goes with it,
 * and on standard error where that is a journal or nothing else was
 * told.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type LeavingBehind,
	tellOfBehind,
} from "../../../../lib/internal/carry/left-behind.ts";

const made: string[] = [];

afterEach(() => {
	vi.restoreAllMocks();
	for (const folder of made.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

const OLD = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";
const LATEST = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";
const RAN = OLD.slice(0, 12);
const LAID = LATEST.slice(0, 12);

/** The version `runs` of an install whose `current` names `current`. */
function running(runs: string, current: string): string {
	const root = mkdtempSync(join(tmpdir(), "left-behind-"));
	made.push(root);
	for (const version of new Set([runs, current])) {
		mkdirSync(join(root, "versions", version), { recursive: true });
	}
	symlinkSync(join("versions", current), join(root, "current"));
	return join(root, "versions", runs);
}

/** A carry of `s-1` from aquifer to penelope, its standard error a journal or not. */
const leaving = (journal: boolean): LeavingBehind => ({
	who: "carry",
	session: "s-1",
	to: "penelope",
	here: "aquifer",
	journal,
});

const NOTE = `[Automated message, no human input: a carry ran another harness than its machine's.] This session's carry to penelope was made by harness ${RAN}, which it ran on aquifer, where aquifer has ${LAID} in its place. So the move lacks whatever ${LAID} changed in how a session leaves: that is the leaving side's code, aquifer's. What places it on penelope is penelope's own harness, which this says nothing of.`;

const LINE = `carry: s-1: Carried to penelope by harness ${RAN}, where aquifer has ${LAID} in its place: the move lacks whatever ${LAID} changed in how a session leaves.\n`;

/** What standard error took while a case ran. */
function journal(): string[] {
	const written: string[] = [];
	vi.spyOn(process.stderr, "write").mockImplementation((text) => {
		written.push(String(text));
		return true;
	});
	return written;
}

describe("a carry from a session that ran another harness than is in its place", () => {
	it("says so in its conversation, naming both and whose code the move lacks, and answers both", async () => {
		const written = journal();
		const noted: string[] = [];

		const behind = await tellOfBehind(
			running(OLD, LATEST),
			leaving(false),
			(text) => {
				noted.push(text);
			},
		);

		expect(behind).toEqual({ ran: RAN, laid: LAID });
		expect(noted).toEqual([NOTE]);
		expect(written, "a screen that isn't a journal is left alone").toEqual([]);
	});

	it("says it in a host's journal too, on one line naming the carry and the session", async () => {
		const written = journal();
		const noted: string[] = [];

		await tellOfBehind(running(OLD, LATEST), leaving(true), (text) => {
			noted.push(text);
		});

		expect(noted).toEqual([NOTE]);
		expect(written).toEqual([LINE]);
	});

	it("says it on standard error where it is given no way to say it in its conversation", async () => {
		const written = journal();

		const behind = await tellOfBehind(
			running(OLD, LATEST),
			leaving(false),
			undefined,
		);

		expect(behind).toEqual({ ran: RAN, laid: LAID });
		expect(written).toEqual([LINE]);
	});

	// A carry never stops for what it says.
	it("answers both, and says it on standard error, where the note can't be written", async () => {
		const written = journal();

		const behind = await tellOfBehind(
			running(OLD, LATEST),
			leaving(false),
			() => {
				throw new Error("the conversation is gone");
			},
		);

		expect(behind).toEqual({ ran: RAN, laid: LAID });
		expect(written).toEqual([LINE]);
	});

	it("holds the machine it goes to on one line in the journal", async () => {
		const written = journal();

		await tellOfBehind(
			running(OLD, LATEST),
			{ ...leaving(true), to: "penelope\ncarry: s-2: forged" },
			undefined,
		);

		expect(written).toHaveLength(1);
		expect(written[0]?.trimEnd().split("\n")).toHaveLength(1);
	});

	it("says nothing and answers nothing where it runs the one in its place", async () => {
		const written = journal();
		const noted: string[] = [];

		const behind = await tellOfBehind(
			running(LATEST, LATEST),
			leaving(true),
			(text) => {
				noted.push(text);
			},
		);

		expect(behind).toBeUndefined();
		expect(noted).toEqual([]);
		expect(written).toEqual([]);
	});
});
