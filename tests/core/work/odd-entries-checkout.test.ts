/**
 * A main checkout's own git files are judged before git is asked of it,
 * as its worktree entries are.
 *
 * Every git run in a checkout reads its HEAD, and a cut reads the
 * branches it names before it lists an entry, so a fifo a fenced command
 * wrote among its refs held the cut until its time ran out. Each case
 * plants a checkout's git folder and asks what is unlike git's in it.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	oddCheckoutIn,
	oddLockIn,
	oddLockWords,
} from "../../../lib/core/work/odd-entries.ts";
import { type LateWriter, lateWriter } from "../../support/late-writer.ts";

let root = "";
let git = "";
const writers: LateWriter[] = [];

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "odd-entries-checkout-")));
	git = join(root, "checkout", ".git");
	mkdirSync(join(git, "refs", "heads"), { recursive: true });
	writeFileSync(join(git, "HEAD"), "ref: refs/heads/main\n");
	writeFileSync(join(git, "refs", "heads", "main"), `${"c".repeat(40)}\n`);
});

afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(root, { recursive: true, force: true });
});

/** What is said of the checkout, which must be found odd. */
function wordsOf(branches: readonly string[] = []): string {
	const odd = oddCheckoutIn(git, branches);
	if (odd === undefined) throw new Error(`nothing odd in ${git}`);
	expect(odd.entry).toBe(git);
	return oddLockWords(odd);
}

/** A fifo at `path`, under `git`, that a late writer fills. */
function fifoAt(path: string): void {
	writers.push(lateWriter(join(git, path), `${"0".repeat(40)}\n`));
}

describe("a main checkout's own git files", () => {
	it.each([
		["a branch", "ref: refs/heads/main\n"],
		["a commit", `${"a".repeat(40)}\n`],
		["reftable's stub", "ref: refs/heads/.invalid\n"],
	])("passes a checkout whose HEAD is %s, as git writes it", (_, head) => {
		writeFileSync(join(git, "HEAD"), head);

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes a checkout whose packed refs link to a plain file", () => {
		writeFileSync(join(root, "packed"), "# pack-refs\n");
		symlinkSync(join(root, "packed"), join(git, "packed-refs"));

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it.each([
		["a fifo", "fifo"],
		["what git never writes", "ref: refs/worktree/mine\n"],
	])("refuses a checkout whose HEAD is %s", (_, head) => {
		rmSync(join(git, "HEAD"));
		if (head === "fifo") fifoAt("HEAD");
		else writeFileSync(join(git, "HEAD"), head);

		expect(wordsOf()).toMatch(
			/the checkout whose git folder is .* holds its HEAD as git never writes it.*into that folder's HEAD by hand/,
		);
	});

	it("refuses a checkout whose branch is a fifo", () => {
		rmSync(join(git, "refs", "heads", "main"));
		fifoAt("refs/heads/main");

		expect(wordsOf()).toMatch(
			/a branch the checkout whose git folder is .* reads.*mend that branch's ref/,
		);
	});

	it("judges a branch the cut names only when it names it", () => {
		mkdirSync(join(git, "refs", "heads", "fix"));
		fifoAt("refs/heads/fix/thing");

		expect(oddCheckoutIn(git), "not named").toBeUndefined();
		expect(wordsOf(["fix/thing"])).toMatch(/one the cut names/);
	});

	it("refuses a named branch reached through a folder that is a link", () => {
		mkdirSync(join(root, "outside"));
		writeFileSync(join(root, "outside", "thing"), `${"c".repeat(40)}\n`);
		symlinkSync(join(root, "outside"), join(git, "refs", "heads", "fix"));

		expect(wordsOf(["fix/thing"])).toMatch(/a branch the checkout/);
	});

	it("leaves a name git refuses to git, which refuses it unread", () => {
		expect(oddCheckoutIn(git, ["a..b", "../../HEAD"])).toBeUndefined();
	});

	it("refuses a checkout whose packed refs are a fifo", () => {
		fifoAt("packed-refs");

		expect(wordsOf()).toMatch(
			/the packed refs of the checkout whose git folder is .* move that packed-refs aside/,
		);
	});

	it("is found by a listing, after every entry", () => {
		rmSync(join(git, "refs", "heads", "main"));
		fifoAt("refs/heads/main");

		expect(oddLockIn(git)?.entry).toBe(git);
	});
});
