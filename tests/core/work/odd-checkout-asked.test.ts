/**
 * What a cut is about to have git read in a main checkout's git folder
 * is judged by name, by every rule git reads a name by.
 *
 * With `core.warnAmbiguousRefs` as it is by default, git reads a name it
 * is handed at the git folder's top, under refs, refs/tags, refs/heads
 * and refs/remotes, and as a remote's HEAD, and a cut reads and adds to
 * reflogs, so a fifo at any of them held the cut. Each case judges with
 * a bound of no names, so only the look by name can find it.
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
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	oddCheckoutIn,
	pathsGitReadsFor,
} from "../../../lib/core/work/odd-checkout.ts";
import { oddLockWords } from "../../../lib/core/work/odd-entries.ts";
import {
	LATE_MS,
	type LateWriter,
	lateWriter,
	timed,
} from "../../support/late-writer.ts";

const COMMIT = `${"c".repeat(40)}\n`;
const SHA = "d".repeat(40);
let root = "";
let git = "";
const writers: LateWriter[] = [];

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "odd-checkout-asked-")));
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

/** A fifo at `path`, under `git`, that a late writer fills. */
function fifoAt(path: string): void {
	mkdirSync(dirname(join(git, path)), { recursive: true });
	rmSync(join(git, path), { force: true });
	writers.push(lateWriter(join(git, path), COMMIT));
}

/**
 * Where in the checkout git would wait as it reads `names`, found by
 * name alone and without waiting, or nothing.
 */
function foundReading(...names: string[]): string | undefined {
	const { value: odd, tookMs } = timed(() =>
		oddCheckoutIn(git, 0, pathsGitReadsFor(names)),
	);
	expect(tookMs, "judged without waiting").toBeLessThan(LATE_MS / 2);
	return odd?.at;
}

describe("the paths git reads a name by", () => {
	it("are every rule git has for a name, and the reflog of each ref", () => {
		expect(pathsGitReadsFor(["fix/thing"])).toEqual([
			"fix/thing",
			"refs/fix/thing",
			"logs/refs/fix/thing",
			"refs/tags/fix/thing",
			"logs/refs/tags/fix/thing",
			"refs/heads/fix/thing",
			"logs/refs/heads/fix/thing",
			"refs/remotes/fix/thing",
			"logs/refs/remotes/fix/thing",
			"refs/remotes/fix/thing/HEAD",
			"logs/refs/remotes/fix/thing/HEAD",
		]);
	});

	it.each([
		["a remote's branch", "origin/main", "refs/remotes/origin/main"],
		["a full name", "refs/heads/main", "refs/refs/heads/main"],
		["a tag", "v1", "refs/tags/v1"],
		["a whole commit", SHA, SHA],
		["a name walked back from", "main~2", "refs/heads/main"],
		["a name peeled", "v1^{commit}", "refs/tags/v1"],
		["a name's reflog", "main@{1}", "logs/refs/heads/main"],
	])("include, for %s, what git reads it by", (_, name, read) => {
		expect(pathsGitReadsFor([name])).toContain(read);
	});

	it("leave out the checkout's HEAD, which is judged apart, and names git can't take", () => {
		expect(pathsGitReadsFor(["HEAD"])).not.toContain("HEAD");
		expect(pathsGitReadsFor(["a..b", ""])).toEqual([]);
	});
});

describe("what a cut has git read in a checkout's git folder", () => {
	it("passes a checkout as git leaves it, settings and all", () => {
		// A branch called config has git read the settings as a ref, which
		// fails at once rather than waits.
		expect(foundReading("main", "config", "origin/main", SHA)).toBeUndefined();
	});

	it.each([
		["at the top, in a folder no walk reaches", "fix/thing", "fix/thing"],
		["among the tags", "fix/thing", "refs/tags/fix/thing"],
		["as a remote's HEAD", "v1", "refs/remotes/v1/HEAD"],
		["as the branch's reflog", "main", "logs/refs/heads/main"],
		[
			"as a remote branch's reflog",
			"origin/main",
			"logs/refs/remotes/origin/main",
		],
		["at the top, named for a whole commit", SHA, SHA],
	])("refuses a fifo %s", (_, name, at) => {
		fifoAt(at);

		expect(foundReading(name), "where git would wait").toBe(at);
	});

	it("refuses a link at the top leading to a fifo, which git opens through", () => {
		const outside = join(root, "outside");
		writers.push(lateWriter(outside, COMMIT));
		symlinkSync(outside, join(git, "main"));

		expect(foundReading("main"), "the link").toBe("main");
	});

	it("refuses a link at the top reaching a plain file, never following it", () => {
		// A stat where a link leads may wait on a mount that never answers,
		// with the host, so one git never makes is refused unread.
		const outside = join(root, "outside");
		writeFileSync(outside, COMMIT);
		symlinkSync(outside, join(git, "main"));

		expect(foundReading("main"), "the link").toBe("main");
	});

	it.each([
		["its remotes, on the way to a base", "remotes", "remotes/origin/main"],
		["its hooks, on the way to a branch", "hooks", "hooks/origin/main"],
	])(
		"passes a link git-new-workdir makes at the top, to %s, unfollowed",
		(_, link, name) => {
			// Where it leads holds a fifo, so following it would refuse it:
			// the shared checkout is judged as that checkout is.
			const shared = join(root, "shared", link);
			const reached = join(shared, "origin", "main");
			mkdirSync(dirname(reached), { recursive: true });
			writers.push(lateWriter(reached, COMMIT));
			rmSync(join(git, link), { force: true });
			symlinkSync(shared, join(git, link));

			expect(foundReading(name), "the shared checkout's link").toBeUndefined();
		},
	);

	it("refuses a fifo at a path git reads the ref origin's default names by", () => {
		// That ref reaches git in full, which git reads under each rule too.
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		writeFileSync(join(git, "refs", "remotes", "origin", "main"), COMMIT);
		writeFileSync(
			join(git, "refs", "remotes", "origin", "HEAD"),
			"ref: refs/remotes/origin/main\n",
		);
		fifoAt("refs/heads/refs/remotes/origin/main");

		expect(
			foundReading("refs/remotes/origin/HEAD"),
			"the default in full",
		).toBe("refs/heads/refs/remotes/origin/main");
	});

	it("refuses a fifo at the top by the short name of origin's default", () => {
		// Where refreshStart can't match origin, the cut hands git
		// origin/main as it stands, which git reads at the top first.
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		writeFileSync(join(git, "refs", "remotes", "origin", "main"), COMMIT);
		writeFileSync(
			join(git, "refs", "remotes", "origin", "HEAD"),
			"ref: refs/remotes/origin/main\n",
		);
		fifoAt("origin/main");

		expect(foundReading("refs/remotes/origin/HEAD"), "the short default").toBe(
			"origin/main",
		);
	});

	it("refuses a fifo by the name of a default branch not ASCII", () => {
		// The target is read bytewise, so its paths are built from the bytes
		// git reads, never encoded twice.
		const branch = "ma\u00f1ana";
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		writeFileSync(join(git, "refs", "remotes", "origin", branch), COMMIT);
		writeFileSync(
			join(git, "refs", "remotes", "origin", "HEAD"),
			`ref: refs/remotes/origin/${branch}\n`,
		);
		fifoAt(`refs/heads/refs/remotes/origin/${branch}`);

		expect(foundReading("refs/remotes/origin/HEAD"), "the default's path").toBe(
			`refs/heads/refs/remotes/origin/${branch}`,
		);
	});

	it("judges origin's default though refs planted before it would spend the bound", () => {
		// Each of a hundred names asked before it is a symbolic ref, whose
		// target adds a dozen paths, past the thousand targets may add.
		const planted = Array.from({ length: 100 }, (_, n) => `b${n}`);
		for (const name of planted) {
			writeFileSync(
				join(git, "refs", "heads", name),
				`ref: refs/heads/c${name}\n`,
			);
			writeFileSync(join(git, "refs", "heads", `c${name}`), COMMIT);
		}
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		writeFileSync(join(git, "refs", "remotes", "origin", "main"), COMMIT);
		writeFileSync(
			join(git, "refs", "remotes", "origin", "HEAD"),
			"ref: refs/remotes/origin/main\n",
		);
		fifoAt("origin/main");

		const names = [
			...planted.map((name) => `refs/heads/${name}`),
			"refs/remotes/origin/HEAD",
		];
		expect(foundReading(...names), "the short default").toBe("origin/main");
	});

	it.each([
		["judges", 5, "refs/heads/refs/heads/x5"],
		["leaves to git", 6, undefined],
	])(
		"%s a target %i symbolic refs away, as git follows them",
		(_, far, found) => {
			// Each target's tag-named path names the next, a step deeper each.
			writeFileSync(join(git, "refs", "heads", "a"), "ref: refs/heads/x1\n");
			for (let step = 1; step <= 6; step += 1) {
				writeFileSync(join(git, "refs", "heads", `x${step}`), COMMIT);
				const tag = join(git, "refs", "tags", "refs", "heads", `x${step}`);
				mkdirSync(dirname(tag), { recursive: true });
				writeFileSync(tag, `ref: refs/heads/x${step + 1}\n`);
			}
			fifoAt(`refs/heads/refs/heads/x${far}`);

			expect(foundReading("refs/heads/a"), "the target's path").toBe(found);
		},
	);

	it("refuses a symbolic ref at the top under logs naming a fifo", () => {
		// git reads a branch called logs/x at the top as a ref, and follows
		// a symbolic one there as anywhere.
		mkdirSync(join(git, "logs"), { recursive: true });
		writeFileSync(join(git, "logs", "x"), "ref: refs/heads/held\n");
		fifoAt("refs/heads/held");

		expect(foundReading("logs/x"), "the ref it names").toBe("refs/heads/held");
	});

	it("refuses a fifo at the reflog of the ref origin's default names", () => {
		// A cut hands git origin's default branch in full, read from that
		// symbolic ref, and reads when a fetch last moved it.
		mkdirSync(join(git, "refs", "remotes", "origin"), { recursive: true });
		writeFileSync(join(git, "refs", "remotes", "origin", "main"), COMMIT);
		writeFileSync(
			join(git, "refs", "remotes", "origin", "HEAD"),
			"ref: refs/remotes/origin/main\n",
		);
		fifoAt("logs/refs/remotes/origin/main");

		expect(
			foundReading("refs/remotes/origin/HEAD"),
			"the default's reflog",
		).toBe("logs/refs/remotes/origin/main");
	});

	it("refuses a ref at the top naming a fifo among the refs, which git follows", () => {
		writeFileSync(join(git, "main"), "ref: refs/heads/fifo\n");
		fifoAt("refs/heads/fifo");

		expect(foundReading("main"), "the ref it names").toBe("refs/heads/fifo");
	});

	it("refuses a reflog that is a link, which git never makes one", () => {
		mkdirSync(join(git, "logs", "refs", "heads"), { recursive: true });
		symlinkSync(
			join(root, "elsewhere"),
			join(git, "logs", "refs", "heads", "main"),
		);

		const odd = oddCheckoutIn(git, 0, pathsGitReadsFor(["main"]));

		expect(odd?.at, "the linked reflog").toBe("logs/refs/heads/main");
		expect(odd === undefined ? "" : oddLockWords(odd)).toContain(
			"logs/refs/heads/main",
		);
	});
});
