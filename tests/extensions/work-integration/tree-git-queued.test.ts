/**
 * The work tool's git is held to the folders it may run in before the
 * machine's queue takes it.
 *
 * The queue runs a heavy git as a `bash -c` line, which the guard lets
 * by as no git of its own, so a guard behind the queue never read a
 * queued push. A sandboxed command could then point a World tree's
 * `.git` at a folder of its own and have the push run its settings and
 * hooks outside the sandbox.
 */

import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	treeExec,
	treeExecOver,
} from "../../../extensions/work-integration/broker.ts";
import { type Exec, spawnExec } from "../../../lib/core/exec/index.ts";
import { queueFolder } from "../../../lib/internal/priority/folder.ts";
import { whatOf } from "../../../lib/internal/priority/queue.ts";
import { queueHeavyWork } from "../../../lib/internal/priority/turn.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import {
	answeredDuring,
	slowListing,
	swollenIndex,
} from "../../support/slow-listing.ts";

let root: string;
let jobs: string;
let tree: string;
let undo: (() => void) | undefined;
let savedHome: string | undefined;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "tree-git-queued-"));
	// The queue reads World's trees from home, so home is here.
	savedHome = process.env.HOME;
	process.env.HOME = root;
	jobs = join(root, "jobs");
	mkdirSync(jobs);
	writeFileSync(join(jobs, "queue.json"), "{}\n");
	// Named as World's trees are, so the queue takes a push of it.
	tree = join(root, "world", "trees", "w-main", "src");
	mkdirSync(tree, { recursive: true });
	undo = queueHeavyWork({
		folder: queueFolder(jobs, {
			isRunning: () => true,
			cgroupOf: () => undefined,
		}),
		session: "session-a",
		room: () => ({
			availableGib: 40,
			memoryPressure: 0,
			vms: 0,
			cpuPressure: 0,
			cores: 16,
			pressure: { cpu: 0, memory: 0, io: 0 },
		}),
		cgroupFor: () => undefined,
	});
});
afterEach(() => {
	undo?.();
	undo = undefined;
	if (savedHome === undefined) delete process.env.HOME;
	else process.env.HOME = savedHome;
	rmSync(root, { recursive: true, force: true });
});

/** An exec that answers at once and remembers what it was asked. */
function recording(): { exec: Exec; asked: [string, string[]][] } {
	const asked: [string, string[]][] = [];
	return {
		asked,
		exec: async (command, args) => {
			asked.push([command, args]);
			return { code: 0, stdout: "", stderr: "" };
		},
	};
}

const queuedJobs = () =>
	readdirSync(jobs).filter((name) => name.endsWith(".job"));

/** The jobs the queue was asked to run, as it wrote them. */
const asked = () =>
	queuedJobs().map((name) =>
		JSON.parse(readFileSync(join(jobs, name), "utf8")),
	);

describe("the work tool's git, when the queue takes it", () => {
	it("hands the queue git as the guard rewrote it", async () => {
		const direct = recording();
		const queued = recording();

		await treeExecOver(direct.exec, queued.exec)("git", [
			"-C",
			tree,
			"push",
			"origin",
			"x",
		]);

		expect(direct.asked).toEqual([]);
		const [command, args] = queued.asked[0] ?? ["", []];
		expect(command).toBe("bash");
		// The tree holds no git, so the queue runs it in the folder the
		// guard read, behind a look at it again.
		expect(args[1], "the guard's settings reach the queued line").toContain(
			`pi-unrooted-git ${realpathSync(tree)} git -c core.fsmonitor=false push origin x`,
		);
		// Cut as the queue cuts every name, since a long temporary folder
		// puts the tree's path past the queue's length.
		expect(asked(), "the queue names the push as it was asked").toMatchObject([
			{ what: whatOf(`git -C ${tree} push origin x`), walk: "push" },
		]);
	});

	it("runs a fetch behind its checkout's turn inside the queue, after the guard", async () => {
		const direct = recording();
		const queued = recording();
		const commit = "0123abcd";

		await treeExecOver(direct.exec, queued.exec, async () => ({
			through: "turn",
		}))("git", ["-C", tree, "fetch", "--quiet", "origin", commit]);

		const [command, args] = queued.asked[0] ?? ["", []];
		expect(command, "the queue didn't take the fetch").toBe("bash");
		expect(args[1], "the turn didn't wrap the guarded git").toContain(
			`'turn "$@"' work-fetch bash -c `,
		);
		expect(args[1], "the guard's look runs inside the turn").toContain(
			`pi-unrooted-git ${realpathSync(tree)} git -c core.fsmonitor=false fetch --quiet origin ${commit}`,
		);
		// The queue cuts the long line it names a job by, as it cuts each,
		// so a long temporary folder can cut the word fetch off the name:
		// the queued line above, never cut, is where the fetch is checked.
		expect(asked()[0]?.what, "the queue names the fetch as it was asked").toBe(
			whatOf(`git -C ${tree} fetch --quiet origin ${commit}`),
		);
	});

	it("reads a repository's index ahead of the guard's look, off pi's loop", async () => {
		// Under ~/src, which the fence keeps, so the guard lists its index.
		const template = await freshRepo("tree-git-queued");
		mkdirSync(join(root, "src"));
		const kept = join(realpathSync(join(root, "src")), "r");
		cpSync(template, kept, { recursive: true });
		disposeRepo(template);
		swollenIndex(kept);
		const slow = slowListing(root, 400);
		const sandbox = process.env.PI_SANDBOX;
		process.env.PI_SANDBOX = "fence";
		try {
			// Told by the loop itself, which a listing made on it holds for
			// as long as the listing takes (council 000006 on #2675, F25).
			const answers = await answeredDuring(
				() =>
					treeExecOver(recording().exec, recording().exec)("git", [
						"-C",
						kept,
						"rev-parse",
						"HEAD",
					]),
				slow.listing,
			);

			expect(slow.listings(), "listings made").toBe(1);
			expect(
				answers,
				"times the loop answered while the listing was made",
			).toBeGreaterThan(0);
		} finally {
			slow.restore();
			if (sandbox === undefined) delete process.env.PI_SANDBOX;
			else process.env.PI_SANDBOX = sandbox;
		}
	});

	// ISXEG8's run on the desktop, 3 December: `work` record's add staged a
	// repository a strict session had put in its tree.
	it("takes a repository its add staged out of the index again, but none the guard refused the add over", async () => {
		const template = await freshRepo("tree-git-staged");
		mkdirSync(join(root, "src"));
		const kept = join(realpathSync(join(root, "src")), "r");
		cpSync(template, kept, { recursive: true });
		cpSync(template, join(kept, "inner"), { recursive: true });
		disposeRepo(template);
		const sandbox = process.env.PI_SANDBOX;
		process.env.PI_SANDBOX = "fence";
		// The queue takes no add, so each runs at once (round 000002 on
		// #2701, F15).
		const queued = recording();
		const add = () =>
			treeExecOver(spawnExec(), queued.exec)("git", [
				"-C",
				kept,
				"add",
				"--all",
			]);
		try {
			const ran = await add();
			const after = await git(kept, "ls-files", "--stage");
			await git(kept, "add", "inner");
			const refused = await add();
			const kept160000 = await git(kept, "ls-files", "--stage");

			expect(ran.code, ran.stderr).toBe(126);
			expect(ran.stderr).toContain("at inner, which this add staged");
			expect(after, "the index names no submodule").not.toMatch(/^160000 /m);
			expect(refused.code, refused.stderr).toBe(126);
			expect(refused.stderr).toContain("its index names as a submodule");
			expect(kept160000, "one staged by hand stays").toMatch(/^160000 /m);
			expect(queued.asked, "what the queue was asked").toEqual([]);
		} finally {
			if (sandbox === undefined) delete process.env.PI_SANDBOX;
			else process.env.PI_SANDBOX = sandbox;
		}
	});

	it("guards the push's own git the same way", async () => {
		writeFileSync(join(tree, ".git"), `gitdir: ${join(root, "elsewhere")}\n`);

		const result = await treeExec()("git", ["-C", tree, "push", "origin", "x"]);

		expect(result.code, "the guard refuses it").toBe(126);
		expect(queuedJobs()).toEqual([]);
	});

	it("runs no push of a tree whose .git names a folder of its own", async () => {
		writeFileSync(join(tree, ".git"), `gitdir: ${join(root, "elsewhere")}\n`);
		const direct = recording();
		const queued = recording();

		const result = await treeExecOver(direct.exec, queued.exec)("git", [
			"-C",
			tree,
			"push",
			"origin",
			"x",
		]);

		expect(result.code, "the guard refuses it").toBe(126);
		expect(result.stderr).toContain("names no worktree");
		expect(queued.asked, "the queue never ran it").toEqual([]);
		expect(direct.asked).toEqual([]);
		expect(queuedJobs()).toEqual([]);
	});
});
