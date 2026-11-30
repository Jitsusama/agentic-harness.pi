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

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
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
import { oddCheckoutIn } from "../../../lib/core/work/odd-checkout.ts";
import { oddLockWords } from "../../../lib/core/work/odd-entries.ts";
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

	it("passes the links git-new-workdir makes to another checkout's files and folders", () => {
		const store = join(root, "store");
		for (const folder of [
			"refs/heads",
			"logs/refs",
			"objects/pack",
			"info",
			"hooks",
			"rr-cache",
		]) {
			mkdirSync(join(store, folder), { recursive: true });
		}
		writeFileSync(join(store, "refs", "heads", "main"), COMMIT);
		writeFileSync(join(store, "packed-refs"), "# pack-refs\n");
		writeFileSync(join(store, "objects", "pack", "pack-1.idx"), "");
		writeFileSync(join(store, "info", "exclude"), "");
		rmSync(join(git, "refs"), { recursive: true });
		rmSync(join(git, "config"));
		writeFileSync(join(store, "config"), "[core]\n");
		mkdirSync(join(git, "logs"));
		for (const linked of [
			"refs",
			"logs/refs",
			"objects",
			"info",
			"hooks",
			"rr-cache",
			"config",
			"packed-refs",
		]) {
			symlinkSync(join(store, linked), join(git, linked));
		}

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
		["what git leaves out", "info/exclude"],
		["the last fetch's heads", "FETCH_HEAD"],
		["the shallow commits", "shallow"],
		["a rebase's branch", "rebase-merge/head-name"],
		["a rebase's base", "rebase-apply/onto"],
		["a remote named the old way", "remotes/origin"],
		["a remote named the oldest way", "branches/origin"],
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

	it("refuses a link deep in a walk without following it, though it reaches a fifo", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		symlinkSync(join(root, "elsewhere"), join(git, "refs/remotes/origin/HEAD"));

		expect(wordsOf()).toContain('holds "refs/remotes/origin/HEAD" as a link,');
	});

	it("passes a remote's HEAD left a link by core.preferSymlinkRefs, which git reads unfollowed", () => {
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		symlinkSync(
			"refs/remotes/origin/main",
			join(git, "refs", "remotes", "origin", "HEAD"),
		);

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes a link at the top reaching a folder, as a tool keeps one there", () => {
		mkdirSync(join(root, "elsewhere"));
		symlinkSync(join(root, "elsewhere"), join(git, "kept-by-a-tool"));

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("passes a link at the top of a name git doesn't open, unfollowed though it reaches a fifo", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		symlinkSync(join(root, "elsewhere"), join(git, "kept-by-a-tool"));

		const { value, tookMs } = timed(() => oddCheckoutIn(git));

		expect(value).toBeUndefined();
		expect(tookMs, "judged without waiting").toBeLessThan(LATE_MS / 2);
	});

	it("follows a link at config.worktree, which git reads once worktreeConfig is on", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		symlinkSync(join(root, "elsewhere"), join(git, "config.worktree"));

		expect(wordsOf()).toContain('holds "config.worktree" as a fifo');
	});

	it("refuses a link in a remote's folder unfollowed, as git makes none there", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		mkdirSync(join(git, "remotes"));
		symlinkSync(join(root, "elsewhere"), join(git, "remotes", "zzz"));

		expect(wordsOf()).toContain('holds "remotes/zzz" as a link,');
	});

	it("passes a HEAD on a branch named in Latin-1, its bytes as git takes them", () => {
		writeFileSync(
			join(git, "HEAD"),
			Buffer.concat([
				Buffer.from("ref: refs/heads/caf"),
				Buffer.from([0xe9, 0x0a]),
			]),
		);

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("follows a link at the top of a name git opens, as FETCH_HEAD", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		symlinkSync(join(root, "elsewhere"), join(git, "FETCH_HEAD"));

		expect(wordsOf()).toContain('holds "FETCH_HEAD" as a fifo');
	});

	it.each([
		["naming another repository", "file"],
		["as a link", "link"],
	])(
		"refuses a commondir %s, which sends git to refs and settings unjudged",
		(_, kind) => {
			const other = join(root, "other.git");
			mkdirSync(other);
			if (kind === "file") writeFileSync(join(git, "commondir"), `${other}\n`);
			else symlinkSync(other, join(git, "commondir"));

			expect(wordsOf()).toContain(
				`the checkout whose git folder is ${git} holds a commondir, which git writes only in a worktree's entry`,
			);
		},
	);

	it("refuses a fifo in a rebase's folder linked elsewhere, which git follows", () => {
		const store = join(root, "store");
		mkdirSync(store);
		writers.push(lateWriter(join(store, "head-name"), COMMIT));
		symlinkSync(store, join(git, "rebase-merge"));

		expect(wordsOf()).toContain('holds "rebase-merge/head-name" as a fifo');
	});

	it("refuses a link to a fifo in info, which git opens by name", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		mkdirSync(join(git, "info"));
		symlinkSync(join(root, "elsewhere"), join(git, "info", "attributes"));

		expect(wordsOf()).toContain('holds "info/attributes" as a fifo');
	});

	it("refuses the packs' folder as a link, which git-new-workdir never makes", () => {
		mkdirSync(join(root, "elsewhere"));
		mkdirSync(join(git, "objects"));
		symlinkSync(join(root, "elsewhere"), join(git, "objects", "pack"));

		expect(wordsOf()).toContain('holds "objects/pack" as a link,');
	});

	describe.skipIf(process.platform !== "linux")(
		"a name that isn't UTF-8, which git takes in a ref",
		() => {
			/** `refs/heads/` and the bytes `name` holds, as a whole path. */
			const headsNamed = (name: number[]) =>
				Buffer.concat([
					Buffer.from(join(git, "refs", "heads", "/")),
					Buffer.from(name),
				]);

			it("passes a branch named in Latin-1, as sound as any, HEAD on it", () => {
				writeFileSync(headsNamed([0x63, 0x61, 0x66, 0xe9]), COMMIT);
				writeFileSync(
					join(git, "HEAD"),
					Buffer.concat([
						Buffer.from("ref: refs/heads/caf"),
						Buffer.from([0xe9, 0x0a]),
					]),
				);

				expect(oddCheckoutIn(git)).toBeUndefined();
			});

			it("refuses a link at HEAD's branch named in Latin-1, judged by its bytes", () => {
				writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
				symlinkSync(
					join(root, "elsewhere"),
					headsNamed([0x63, 0x61, 0x66, 0xe9]),
				);
				writeFileSync(
					join(git, "HEAD"),
					Buffer.concat([
						Buffer.from("ref: refs/heads/caf"),
						Buffer.from([0xe9, 0x0a]),
					]),
				);

				expect(oddCheckoutIn(git, 1)?.at).toBe("refs/heads/caf\ufffd");
			});

			it("refuses a fifo under one, judged by the name git opens", () => {
				const folder = headsNamed([0x66, 0xff]);
				mkdirSync(folder);
				const made = join(root, "fifo");
				execFileSync("mkfifo", [made]);
				renameSync(made, Buffer.concat([folder, Buffer.from("/x")]));

				expect(wordsOf()).toContain('holds "refs/heads/f\ufffd/x" as a fifo');
			});
		},
	);

	it("refuses a link to a fifo at the git folder's top, which git opens by name", () => {
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		rmSync(join(git, "config"));
		symlinkSync(join(root, "elsewhere"), join(git, "config"));

		expect(wordsOf()).toContain('holds "config" as a fifo');
	});

	it("refuses a fifo in a refs folder linked elsewhere, which git follows", () => {
		const store = join(root, "store");
		mkdirSync(join(store, "heads"), { recursive: true });
		writers.push(lateWriter(join(store, "heads", "main"), COMMIT));
		rmSync(join(git, "refs"), { recursive: true });
		symlinkSync(store, join(git, "refs"));

		expect(wordsOf()).toContain('holds "refs/heads/main" as a fifo');
	});

	it.each([
		["a folder", "folder"],
		["a file", "file"],
	])(
		"refuses a link to %s deep in a walk, which git never makes there, naming it",
		(_, kind) => {
			const elsewhere = join(root, "elsewhere");
			if (kind === "folder") mkdirSync(elsewhere);
			else writeFileSync(elsewhere, COMMIT);
			symlinkSync(elsewhere, join(git, "refs", "heads", "away"));

			expect(wordsOf()).toContain(
				`the checkout whose git folder is ${git} holds "refs/heads/away" as a link, which git never makes there`,
			);
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"refuses a folder it may not list, in which git still opens a fifo by name",
		() => {
			fifoAt("refs/heads/fix/thing");
			chmodSync(join(git, "refs", "heads", "fix"), 0o111);
			try {
				expect(wordsOf()).toContain(
					'holds "refs/heads/fix" as a folder that can\'t be listed or looked in here',
				);
			} finally {
				chmodSync(join(git, "refs", "heads", "fix"), 0o755);
			}
		},
	);

	it("leaves to git what lies past the most it looks at, counting every folder's names, and refuses nothing for the size", () => {
		// Each folder holds fewer names than the bound, all of them more.
		for (const branch of ["a", "b", "c", "d", "e", "f"]) {
			fileAt(`refs/heads/${branch}`);
		}
		fifoAt("refs/heads/g");

		expect(oddCheckoutIn(git, 8), "past the bound").toBeUndefined();
		expect(oddCheckoutIn(git, 100)?.at, "within it").toBe("refs/heads/g");
	});

	it.each([
		["the top", ""],
		["the reflogs", "logs/x/"],
	])("judges refs whole before %s spend the bound", (_, flooded) => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`${flooded}${name}`);
		}
		fifoAt("refs/remotes/origin/main");

		expect(oddCheckoutIn(git, 15)?.at).toBe("refs/remotes/origin/main");
	});

	it.each([
		["the packs", "logs/refs/heads/main", "objects/pack/"],
		["the reflogs", "packed-refs", "logs/x/"],
		["the reflogs", "info/exclude", "logs/x/"],
	])(
		"gives each folder a bound of its own, so a flood in %s hides no fifo at %s",
		(_, fifo, flooded) => {
			for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
				fileAt(`${flooded}${name}`);
			}
			fifoAt(fifo);

			expect(oddCheckoutIn(git, 15)?.at).toBe(fifo);
		},
	);

	it("looks at the names git opens at the top by name, so a flood there hides no commondir", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(name);
		}
		fileAt("commondir", "../other\n");

		expect(oddCheckoutIn(git, 15)?.at).toBe("commondir");
	});

	it("judges the branch HEAD is on by name, so a flood among the refs hides it not", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		fifoAt("refs/heads/main");

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/main");
	});

	it("refuses a link at HEAD's branch, unfollowed, though a flood hides it from the walk", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		writers.push(lateWriter(join(root, "elsewhere"), COMMIT));
		rmSync(join(git, "refs", "heads", "main"));
		symlinkSync(join(root, "elsewhere"), join(git, "refs", "heads", "main"));

		const found = oddCheckoutIn(git, 0);

		expect(found?.at).toBe("refs/heads/main");
		expect(oddLockWords(found ?? { entry: git, found: "" })).toContain(
			'holds "refs/heads/main" as a link,',
		);
	});

	it("follows HEAD's branch as a symbolic ref by name, to a fifo where it points", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		fifoAt("refs/heads/x");
		rmSync(join(git, "refs", "heads", "main"));
		symlinkSync("refs/heads/x", join(git, "refs", "heads", "main"));

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/x");
	});

	it("follows HEAD's branch as a symbolic ref in text, to a fifo it names", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		fifoAt("refs/heads/x");
		fileAt("refs/heads/main", "ref: refs/heads/x\n");

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/x");
	});

	it("judges by name the branch a linked HEAD names, never through the link", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		fifoAt("refs/heads/x");
		rmSync(join(git, "refs", "heads", "main"));
		symlinkSync("refs/heads/x", join(git, "refs", "heads", "main"));
		rmSync(join(git, "HEAD"));
		symlinkSync("refs/heads/main", join(git, "HEAD"));

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/x");
	});

	it("judges by name a linked HEAD's branch that names another in text", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		fifoAt("refs/heads/x");
		fileAt("refs/heads/main", "ref: refs/heads/x\n");
		rmSync(join(git, "HEAD"));
		symlinkSync("refs/heads/main", join(git, "HEAD"));

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/x");
	});

	it("refuses a linked folder on the way to HEAD's branch, unfollowed", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`refs/tags/${name}`);
		}
		mkdirSync(join(root, "elsewhere"));
		symlinkSync(join(root, "elsewhere"), join(git, "refs", "heads", "sub"));
		fileAt("HEAD", "ref: refs/heads/sub/main\n");

		expect(oddCheckoutIn(git, 0)?.at).toBe("refs/heads/sub");
	});

	it.each([
		["a ref outside refs", "ref: objects/ab/cdef\n"],
		["a worktree's ref", "ref: worktrees/w/refs/bisect/x\n"],
		["a name climbing out", "ref: refs/heads/../../x\n"],
		["a form feed for its space", "ref:\frefs/heads/x\n"],
		["no newline", "ref: refs/heads/x"],
		["a commit cut short", "cccc\n"],
		["a NUL in its name", "ref: refs/heads/x\u0000y\n"],
	])(
		"refuses HEAD's branch holding %s, as git never writes it, unfollowed",
		(_, text) => {
			fileAt("refs/heads/main", text);

			const found = oddCheckoutIn(git, 0);

			expect(found?.at).toBe("refs/heads/main");
			expect(oddLockWords(found ?? { entry: git, found: "" })).toContain(
				'holds "refs/heads/main" as a ref git never writes',
			);
		},
	);

	it("passes HEAD's branch naming a sound one in text, as git symbolic-ref writes it", () => {
		fileAt("refs/heads/x", COMMIT);
		fileAt("refs/heads/main", "ref: refs/heads/x\n");

		expect(oddCheckoutIn(git, 0)).toBeUndefined();
	});

	it("refuses a HEAD linked anywhere but a branch's name, unfollowed", () => {
		fileAt("HEAD.real", "ref: refs/heads/main\n");
		rmSync(join(git, "HEAD"));
		symlinkSync("./HEAD.real", join(git, "HEAD"));

		expect(wordsOf()).toContain('holds "HEAD" as a link,');
	});

	it("never stats through a linked HEAD, which would resolve its branch's link from the wrong folder", () => {
		// A stat through HEAD follows refs/heads/main's own link from
		// refs/heads, reaching a fifo git never opens; the walk refuses it
		// there, under its own name, rather than as HEAD.
		fileAt("refs/heads/x", COMMIT);
		rmSync(join(git, "refs", "heads", "main"));
		symlinkSync("refs/heads/x", join(git, "refs", "heads", "main"));
		fifoAt("refs/heads/refs/heads/x");
		rmSync(join(git, "HEAD"));
		symlinkSync("refs/heads/main", join(git, "HEAD"));

		expect(oddCheckoutIn(git)?.at).toBe("refs/heads/refs/heads/x");
	});

	it("judges each ref a cut asks for by name, as git writes it", () => {
		fileAt("refs/heads/fix", "ref: hooks/x\n");

		expect(oddCheckoutIn(git, 0, ["refs/heads/fix"])?.at).toBe(
			"refs/heads/fix",
		);
		expect(
			oddCheckoutIn(git, 0, ["refs/heads/other"]),
			"absent",
		).toBeUndefined();
	});

	it("passes HEAD's branch as a symbolic ref to a sound one", () => {
		fileAt("refs/heads/x", COMMIT);
		rmSync(join(git, "refs", "heads", "main"));
		symlinkSync("refs/heads/x", join(git, "refs", "heads", "main"));

		expect(oddCheckoutIn(git)).toBeUndefined();
	});

	it("moves on past a folder looked in that holds more than its bound", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`info/${name}`);
		}
		fifoAt("rebase-merge/head-name");

		expect(oddCheckoutIn(git, 15)?.at).toBe("rebase-merge/head-name");
	});

	it("stops past twice the bound in all, leaving the rest to git", () => {
		for (const folder of ["refs/x", "logs/x", "objects/pack"]) {
			for (const name of Array.from({ length: 12 }, (_, at) => `r${at}`)) {
				fileAt(`${folder}/${name}`);
			}
		}
		fifoAt("info/exclude");

		expect(oddCheckoutIn(git, 15), "past it").toBeUndefined();
		expect(oddCheckoutIn(git, 100)?.at, "within it").toBe("info/exclude");
	});

	it("judges the alternates before reflogs spend the bound", () => {
		for (const name of Array.from({ length: 20 }, (_, at) => `r${at}`)) {
			fileAt(`logs/x/${name}`);
		}
		fifoAt("objects/info/alternates");

		expect(oddCheckoutIn(git, 15)?.at).toBe("objects/info/alternates");
	});

	it("ends at once over links back up, which a walk following them would double at each level", () => {
		symlinkSync(".", join(git, "refs", "a"));
		symlinkSync(join(git, "refs"), join(git, "refs", "b"));

		expect(wordsOf()).toMatch(/holds "refs\/[ab]" as a link,/);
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
