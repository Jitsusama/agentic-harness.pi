/**
 * A main checkout's own git folder is judged before git is asked of it,
 * as its worktree entries are.
 *
 * Every git run in a checkout reads its HEAD, and a cut reads branches,
 * a remote's refs, reflogs and alternates before it lists an entry, so a
 * fifo a fenced command wrote among them held the cut until its time ran
 * out. Each case plants a checkout's git folder and asks what in it is
 * a fifo or a device where git reads, or a link the walk won't follow.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { createGitHistory } from "../../../lib/core/work/history.ts";
import {
	oddCheckoutIn,
	oddLockIn,
	oddLockWords,
} from "../../../lib/core/work/odd-entries.ts";
import {
	LATE_MS,
	type LateWriter,
	lateWriter,
	timed,
} from "../../support/late-writer.ts";

const COMMIT = `${"c".repeat(40)}\n`;
let root = "";
let git = "";
const writers: LateWriter[] = [];

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "odd-entries-checkout-")));
	git = join(root, "checkout", ".git");
	mkdirSync(join(git, "refs", "heads"), { recursive: true });
	writeFileSync(join(git, "HEAD"), "ref: refs/heads/main\n");
	writeFileSync(join(git, "refs", "heads", "main"), COMMIT);
	writeFileSync(join(git, "config"), "[core]\n");
});

afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(root, { recursive: true, force: true });
});

/**
 * What is said of the checkout, which must be found odd without waiting
 * on a fifo, so in under half the time a late writer takes.
 */
function wordsOf(): string {
	const { value: odd, tookMs } = timed(() => oddCheckoutIn(git));
	expect(tookMs, "judged without waiting").toBeLessThan(LATE_MS / 2);
	if (odd === undefined) throw new Error(`nothing odd in ${git}`);
	expect(odd.entry).toBe(git);
	return oddLockWords(odd);
}

/** A fifo at `path`, under `git`, that a late writer fills. */
function fifoAt(path: string): void {
	mkdirSync(dirname(join(git, path)), { recursive: true });
	rmSync(join(git, path), { force: true });
	writers.push(lateWriter(join(git, path), COMMIT));
}

/** A plain file at `path`, under `git`, holding `text`. */
function fileAt(path: string, text = COMMIT): void {
	mkdirSync(dirname(join(git, path)), { recursive: true });
	writeFileSync(join(git, path), text);
}

describe("a main checkout's own git folder", () => {
	it.each([
		["a branch", "ref: refs/heads/main\n"],
		["a commit", `${"a".repeat(40)}\n`],
		["reftable's stub", "ref: refs/heads/.invalid\n"],
	])("passes a checkout whose HEAD is %s, as git writes it", (_, head) => {
		writeFileSync(join(git, "HEAD"), head);

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes a HEAD that is a link reaching a plain file, as core.preferSymlinkRefs leaves it", () => {
		rmSync(join(git, "HEAD"));
		symlinkSync("refs/heads/main", join(git, "HEAD"));

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes branches kept in a folder named as another's start, as git keeps jg/a beside a base jg", () => {
		fileAt("refs/heads/jg/a");
		fileAt("refs/heads/jg/b");
		fileAt("refs/tags/v2/rc");

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes a socket, as git's own fsmonitor daemon keeps one, whose open fails at once", async () => {
		const server = createServer();
		await new Promise<void>((done) =>
			server.listen(join(git, "fsmonitor--daemon.ipc"), done),
		);
		try {
			expect(oddCheckoutIn(git)).toBeUndefined();
		} finally {
			await new Promise<void>((done) => server.close(() => done()));
		}
	});

	it("passes links to files and folders, as a git-new-workdir checkout keeps its refs", () => {
		const store = join(root, "store");
		mkdirSync(join(store, "refs", "heads"), { recursive: true });
		writeFileSync(join(store, "refs", "heads", "main"), COMMIT);
		writeFileSync(join(store, "packed-refs"), "# pack-refs\n");
		rmSync(join(git, "refs"), { recursive: true });
		symlinkSync(join(store, "refs"), join(git, "refs"));
		symlinkSync(join(store, "packed-refs"), join(git, "packed-refs"));
		mkdirSync(join(store, "logs", "refs"), { recursive: true });
		mkdirSync(join(git, "logs"));
		symlinkSync(join(store, "logs", "refs"), join(git, "logs", "refs"));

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

	it.each([
		["the branch it is on", "refs/heads/main"],
		["a remote's branch a base is read from", "refs/remotes/origin/main"],
		["the remote's HEAD a cut reads with no base", "refs/remotes/origin/HEAD"],
		["a branch's reflog", "logs/refs/heads/y"],
		["a reftable's table", "reftable/0x000000000001-0x000000000002.ref"],
		["the alternates", "objects/info/alternates"],
		["a pack's index", "objects/pack/pack-1.idx"],
		["the settings", "config"],
		["the packed refs", "packed-refs"],
		[
			"a split commit graph's chain",
			"objects/info/commit-graphs/commit-graph-chain",
		],
		[
			"a multi-pack index's layer",
			"objects/pack/multi-pack-index.d/midx-1.midx",
		],
	])("refuses a fifo at %s, naming it", (_, path) => {
		fifoAt(path);

		expect(wordsOf()).toContain(
			`the checkout whose git folder is ${git} holds "${path}" as a fifo or a device`,
		);
		expect(wordsOf()).toContain(`move that "${path}" aside by hand`);
	});

	it("refuses a link to a fifo where git reads, as reaching a fifo", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		symlinkSync(join(root, "elsewhere"), join(git, "refs/remotes/origin/HEAD"));

		expect(wordsOf()).toContain('holds "refs/remotes/origin/HEAD" as a fifo');
	});

	it("refuses a fifo in a refs folder linked elsewhere, which git follows", () => {
		const store = join(root, "store");
		mkdirSync(join(store, "heads"), { recursive: true });
		writers.push(lateWriter(join(store, "heads", "main"), COMMIT));
		rmSync(join(git, "refs"), { recursive: true });
		symlinkSync(store, join(git, "refs"));

		expect(wordsOf()).toContain('holds "refs/heads/main" as a fifo');
	});

	it("refuses a link to a folder deep in a walk, which git never makes there, naming it", () => {
		mkdirSync(join(root, "elsewhere"));
		symlinkSync(join(root, "elsewhere"), join(git, "refs", "heads", "away"));

		expect(wordsOf()).toContain(
			`the checkout whose git folder is ${git} holds "refs/heads/away" as a link to a folder`,
		);
	});

	it("ends at once over links back up, which a walk following them would double at each level", () => {
		symlinkSync(".", join(git, "refs", "a"));
		symlinkSync(join(git, "refs"), join(git, "refs", "b"));

		expect(wordsOf()).toMatch(/holds "refs\/[ab]" as a link to a folder/);
	});

	it("quotes a name a sandboxed command chose, writing its newline and escapes out", () => {
		const name = "refs/heads/a\nb\u001b[31m";
		fifoAt(name);

		const words = wordsOf();

		expect(words).toContain(JSON.stringify(name));
		expect(words.includes("\n"), "no newline said").toBe(false);
		expect(words.includes("\u001b"), "no escape said").toBe(false);
	});

	it("leaves the loose objects, too many to look at on every cut", () => {
		fifoAt("objects/ab/cdef");

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("is found by a listing, after every entry", () => {
		fifoAt("refs/remotes/origin/main");

		expect(oddLockIn(git)?.entry).toBe(git);
	});

	it("lists no worktrees beside a checkout whose HEAD is a fifo, asking git nothing at all", async () => {
		// Asking git for the checkout's common folder reads its HEAD, so the
		// checkout is found on disk and judged first.
		rmSync(join(git, "HEAD"));
		fifoAt("HEAD");
		const asked: string[][] = [];
		const exec: Exec = (command, args) => {
			asked.push([command, ...args]);
			return Promise.resolve({ code: 0, stdout: `${git}\n`, stderr: "" });
		};

		const listing = createGitHistory({ exec }).worktrees(dirname(git), "main");

		await expect(listing).rejects.toThrow(/holds its HEAD as git never writes/);
		expect(asked, "git was asked nothing").toEqual([]);
	});
});
