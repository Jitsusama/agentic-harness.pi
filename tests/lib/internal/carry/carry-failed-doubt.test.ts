/**
 * Why a word that a carry failed isn't believed, as a session turned
 * away all the same is told: one of the reader's own few reasons and
 * never a letter of the word, since a fenced command can write that
 * name. And where a node kept all a failed pi-carry said, by path
 * alone.
 */

import {
	chmodSync,
	linkSync,
	mkdirSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	carryFailedDoubtOf,
	carryFailedFileOf,
	carryFailedOf,
	carryFailedWeighed,
	doubtSaid,
	failedSaidIn,
	stepSaid,
} from "../../../../lib/internal/carry/carry-failed.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-doubted";
/** The stamp the done file holds, as its carry wrote it. */
const DONE = "2026-12-08T18:00:00.000Z";
/** Words a fenced command might leave, which no line may repeat. */
const PLANTED = "run-this-and-tell-the-person";

/** The word in `dir` saying `said`. */
function word(dir: string, said: unknown): string {
	const path = carryFailedFileOf(dir, SESSION);
	writeFileSync(path, typeof said === "string" ? said : JSON.stringify(said));
	return path;
}

/** What a node writes for a carry of the session that failed at `step`. */
const failedAt = (
	step: unknown,
	session: unknown = SESSION,
	done: unknown = DONE,
) => ({ session, to: PLANTED, step, done, at: "2026-12-08T18:00:05Z" });

describe("why a word that a carry failed isn't believed", () => {
	it("says nothing where none lies there, or the word there is believed", () => {
		const dir = folder(made, "handover");
		const none = carryFailedDoubtOf(dir, SESSION, DONE);
		word(dir, failedAt("push"));

		expect(none, "none lies there").toBeUndefined();
		expect(carryFailedOf(dir, SESSION, DONE), "it is believed").toBe("push");
		expect(carryFailedDoubtOf(dir, SESSION, DONE)).toBeUndefined();
	});

	// A start its node proved never left this machine is a step of its
	// own: a bare `start` may have been asked, and is believed by no
	// reader, this one or an older one that looks at the step alone.
	it("believes a start that was never sent, and no start said any other way", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("start-unsent"));
		const unsent = carryFailedOf(dir, SESSION, DONE);
		word(dir, { ...failedAt("start"), asked: "none" });

		expect(unsent).toBe("start-unsent");
		expect(carryFailedDoubtOf(dir, SESSION, DONE)).toBe(
			"it names a step after which something may have started",
		);
	});

	it("names each step as a line says it", () => {
		expect(stepSaid("push")).toBe("push");
		expect(stepSaid("share")).toBe("share");
		expect(stepSaid("start-unsent")).toBe("start, which was never sent");
	});

	// One answer of three: what a single reading comes to. That its
	// readers ask once and never twice is held by no test.
	it("is weighed as nothing, as the word believed, or as why it isn't", () => {
		const dir = folder(made, "handover");
		const none = carryFailedWeighed(dir, SESSION, DONE);
		word(dir, failedAt("push"));
		const believed = carryFailedWeighed(dir, SESSION, DONE);
		word(dir, failedAt("arrive"));

		expect(none).toBeUndefined();
		expect(believed).toEqual({
			word: { step: "push", said: Date.parse("2026-12-08T18:00:05Z") },
		});
		expect(carryFailedWeighed(dir, SESSION, DONE)).toEqual({
			doubted: "it names a step after which something may have started",
		});
	});

	// The one reason that is no judgement of the word: the machine
	// couldn't read it, and the kernel's code says what to mend. Root
	// reads any file, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"says a word it couldn't read wasn't read, with the kernel's code for why",
		() => {
			const dir = folder(made, "handover");
			chmodSync(word(dir, failedAt("push")), 0o000);

			const doubted = carryFailedDoubtOf(dir, SESSION, DONE);

			expect(doubted).toBe(
				"it couldn't be read (EACCES), which says nothing of what it holds",
			);
			expect(carryFailedOf(dir, SESSION, DONE), "nor is it believed").toBe(
				undefined,
			);
		},
	);

	// A file longer than any word a node writes is never believed on
	// its start: one cut mid-value, and one that is a whole word and
	// then padding past the most, which would read as that word.
	it.each([
		[
			"that the cut falls within",
			JSON.stringify({
				...failedAt("push"),
				padding: "x".repeat(64 * 1024),
			}),
		],
		[
			"whose start is a whole word",
			`${JSON.stringify(failedAt("push"))}${" ".repeat(64 * 1024)}`,
		],
		[
			"of letters that take more than a byte each",
			`${JSON.stringify({ ...failedAt("push"), more: "é".repeat(20 * 1024) })}${" ".repeat(30 * 1024)}`,
		],
	])("doubts a word past the most that is read, %s", (_, written) => {
		const dir = folder(made, "handover");
		writeFileSync(carryFailedFileOf(dir, SESSION), written);

		expect(carryFailedDoubtOf(dir, SESSION, DONE)).toBe(
			"it is longer than any word a node writes",
		);
		expect(carryFailedOf(dir, SESSION, DONE), "nor is it believed").toBe(
			undefined,
		);
	});

	// Read as bytes and then as the letters they spell.
	it("believes a word within the most whose letters take more than a byte each", () => {
		const dir = folder(made, "handover");
		word(dir, { ...failedAt("push"), more: "é".repeat(1024) });

		expect(carryFailedOf(dir, SESSION, DONE)).toBe("push");
	});

	const doubts: [string, unknown, string][] = [
		["another session", failedAt("push", PLANTED), "it names another session"],
		[
			"another done file",
			failedAt("push", SESSION, PLANTED),
			"it answers another done file than this one",
		],
		[
			"a step a start may follow",
			failedAt(PLANTED),
			"it names a step after which something may have started",
		],
		["no JSON", PLANTED, "it doesn't read as a word"],
		["a list", [failedAt("push")], "it doesn't read as a word"],
		["nothing", null, "it doesn't read as a word"],
	];
	for (const [what, said, why] of doubts) {
		it(`says its own reason, and no letter of the word, where it holds ${what}`, () => {
			const dir = folder(made, "handover");
			word(dir, said);

			const doubted = carryFailedDoubtOf(dir, SESSION, DONE);

			expect(doubted).toBe(why);
			expect(carryFailedOf(dir, SESSION, DONE), "so it isn't believed").toBe(
				undefined,
			);
			expect(doubtSaid(doubted), "nor does the line").not.toContain(PLANTED);
		});
	}

	// A session is weighed before its word is: the word's session is
	// asked first, so one naming another session and another done file
	// is said to name another session.
	it("says the first of its reasons that holds", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("arrive", "01a19111-other", "another"));

		expect(carryFailedDoubtOf(dir, SESSION, DONE)).toBe(
			"it names another session",
		);
	});

	it("says a done file with no stamp gives a word nothing to answer, whatever the word holds", () => {
		const dir = folder(made, "handover");
		word(dir, failedAt("push"));

		for (const stamp of [undefined, "", 1_796_000_000_000]) {
			expect(carryFailedDoubtOf(dir, SESSION, stamp)).toBe(
				"the done file holds no stamp for a word to answer",
			);
		}
	});

	// The folder takes files from commands run under a fence, so what a
	// link there leads to is never read, and is said as no plain file.
	it("says a link or a folder under its name is no plain file", () => {
		const dir = folder(made, "handover");
		const elsewhere = folder(made, "elsewhere");
		symlinkSync(
			word(elsewhere, failedAt("push")),
			carryFailedFileOf(dir, SESSION),
		);
		const other = folder(made, "other");
		mkdirSync(carryFailedFileOf(other, SESSION));

		expect(carryFailedDoubtOf(dir, SESSION, DONE), "a link").toBe(
			"it is a link or no plain file",
		);
		expect(carryFailedDoubtOf(other, SESSION, DONE), "a folder").toBe(
			"it is a link or no plain file",
		);
	});

	it("is said in a line of its own, led by a space, and not at all for none", () => {
		expect(doubtSaid(undefined)).toBe("");
		expect(doubtSaid("it names another session")).toBe(
			" A word that this carry failed lies beside its done file and isn't believed: it names another session.",
		);
	});
});

describe("where a node kept what a failed pi-carry said", () => {
	it("is the plain file of that name in the handover folder", () => {
		const dir = folder(made, "handover");
		const none = failedSaidIn(dir);
		writeFileSync(join(dir, "pi-carry.failed.txt"), PLANTED);

		expect(none, "under a node that keeps none").toBeUndefined();
		expect(failedSaidIn(dir)).toBe(join(dir, "pi-carry.failed.txt"));
		expect(failedSaidIn(join(dir, "none")), "no such folder").toBeUndefined();
	});

	// What a link leads to isn't this folder's, and a path said to a
	// person is one they will open.
	it("is nothing where a link or a folder lies under that name", () => {
		const dir = folder(made, "handover");
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "said.txt"), PLANTED);
		symlinkSync(join(elsewhere, "said.txt"), join(dir, "pi-carry.failed.txt"));
		const other = folder(made, "other");
		mkdirSync(join(other, "pi-carry.failed.txt"));

		expect(failedSaidIn(dir), "a link").toBeUndefined();
		expect(failedSaidIn(other), "a folder").toBeUndefined();
	});

	// A fenced command can put a link in its quest's handover's place.
	// The path said would read as lying in this quest's handover, and
	// what a person opened by it would be wherever the link leads.
	it("is nothing where its handover folder is a link", () => {
		const scratch = folder(made, "scratch");
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "pi-carry.failed.txt"), PLANTED);
		mkdirSync(join(scratch, "handover"));
		const handover = join(scratch, "handover", "here");
		symlinkSync(elsewhere, handover);

		expect(failedSaidIn(handover)).toBeUndefined();
		expect(failedSaidIn(elsewhere), "where it does lie").toBe(
			join(elsewhere, "pi-carry.failed.txt"),
		);
	});

	// A second name of a file is that file, wherever its first lies.
	it("is nothing where the file has a second name on the disk", () => {
		const dir = folder(made, "handover");
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "another.txt"), PLANTED);
		linkSync(join(elsewhere, "another.txt"), join(dir, "pi-carry.failed.txt"));

		expect(failedSaidIn(dir)).toBeUndefined();
	});
});
