/**
 * What a carry says where its session ran another harness than its
 * machine has in its place: in its conversation, which goes with it,
 * and on standard error where that is a journal or nothing else was
 * told.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

/** What the session is told of a carry made by `ran` where `laid` is in place. */
const noteOf = (ran: string, laid: string) =>
	`[Automated message, no human input: a carry runs another harness than its machine's.] A carry of this session to penelope is made by harness ${ran}, which it runs on aquifer, where aquifer has ${laid} in its place. So it leaves by ${ran}'s code, and whatever ${laid} does there that ${ran} doesn't, the move lacks: that is the leaving side's code, aquifer's. What places it on penelope is penelope's own harness, which this says nothing of.`;

/** What a journal is told of the same. */
const lineOf = (ran: string, laid: string) =>
	`carry: s-1: A carry to penelope is made by harness ${ran}, where aquifer has ${laid} in its place: whatever ${laid} does that ${ran} doesn't in how a session leaves, the move lacks.\n`;

const NOTE = noteOf(RAN, LAID);
const LINE = lineOf(RAN, LAID);

/** What a room's launcher needs of a harness before it starts one on it. */
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

/**
 * A room's store holding the harness a seat runs and the one its node
 * laid, each whole; answers the folder it runs and the node's link.
 */
function seated(
	runs: string,
	laid: string,
): { readonly root: string; readonly link: string } {
	const room = mkdtempSync(join(tmpdir(), "left-behind-room-"));
	made.push(room);
	for (const name of [runs, laid]) {
		for (const file of NEEDED) {
			mkdirSync(dirname(join(room, "store", name, file)), { recursive: true });
			writeFileSync(join(room, "store", name, file), "");
		}
	}
	const link = join(room, "node-harness");
	symlinkSync(join(room, "store", laid), link);
	return { root: join(room, "store", runs), link };
}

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
	it.each<[string, () => void | Promise<void>]>([
		[
			"throws",
			() => {
				throw new Error("the conversation is gone");
			},
		],
		["rejects", () => Promise.reject(new Error("the conversation is gone"))],
	])(
		"answers both, and says it on standard error, where the note %s",
		async (_, note) => {
			const written = journal();

			const behind = await tellOfBehind(
				running(OLD, LATEST),
				leaving(false),
				note,
			);

			expect(behind).toEqual({ ran: RAN, laid: LAID });
			expect(written).toEqual([LINE]);
		},
	);

	it("answers both where standard error is closed and it has no other way to say it", async () => {
		vi.spyOn(process.stderr, "write").mockImplementation(() => {
			throw new Error("write EPIPE");
		});

		expect(
			await tellOfBehind(running(OLD, LATEST), leaving(true), undefined),
		).toEqual({ ran: RAN, laid: LAID });
	});

	// A machine's name, a session's and a folder's are words a file
	// holds: none starts a line of its own in a journal.
	it.each<[string, Partial<LeavingBehind>]>([
		["the machine it goes to", { to: "penelope\ncarry: s-2: forged" }],
		["the machine it leaves", { here: "aquifer\ncarry: s-2: forged" }],
		["the session", { session: "s-1\ncarry: s-2: forged" }],
	])("holds %s on one line in the journal", async (_, forged) => {
		const written = journal();

		await tellOfBehind(
			running(OLD, LATEST),
			{ ...leaving(true), ...forged },
			undefined,
		);

		expect(written).toHaveLength(1);
		expect(written[0]?.trimEnd().split("\n")).toHaveLength(1);
	});

	// Which of the two is the newer isn't read: an install pointed back
	// at an earlier version leaves a session on the later one.
	it("says only what was read where its install was pointed back: which made the carry, and which is in place", async () => {
		const written = journal();
		const noted: string[] = [];

		await tellOfBehind(running(LATEST, OLD), leaving(true), (text) => {
			noted.push(text);
		});

		expect(noted).toEqual([noteOf(LAID, RAN)]);
		expect(written).toEqual([lineOf(LAID, RAN)]);
	});

	it("names a room's two by what each store folder holds, read from the link it is given", async () => {
		const written = journal();
		const noted: string[] = [];
		const { root, link } = seated(
			"0123456789abcdfghijklmnpqrsvwxyz-harness-0.1.0-aaaaaaaa",
			"zyxwvsrqpnmlkjihgfdcba9876543210-harness-0.1.0-bbbbbbbb",
		);

		const behind = await tellOfBehind(
			root,
			leaving(true),
			(text) => {
				noted.push(text);
			},
			link,
		);

		expect(behind).toEqual({
			ran: "harness-0.1.0-aaaaaaaa",
			laid: "harness-0.1.0-bbbbbbbb",
		});
		expect(noted).toEqual([
			noteOf("harness-0.1.0-aaaaaaaa", "harness-0.1.0-bbbbbbbb"),
		]);
		expect(written).toEqual([
			lineOf("harness-0.1.0-aaaaaaaa", "harness-0.1.0-bbbbbbbb"),
		]);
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
