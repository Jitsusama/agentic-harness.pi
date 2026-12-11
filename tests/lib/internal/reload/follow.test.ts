/**
 * Following the install: when to reload, whether its dependencies have
 * caught up, what came in, and seeing HEAD move.
 */

import {
	mkdirSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	cameIn,
	dependenciesReady,
	headOf,
	INSTALL_GRACE_MS,
	type Moved,
	missedMove,
	SPREAD_MS,
	spreadOf,
	watchHeads,
	whenToReload,
} from "../../../../lib/internal/reload/follow.ts";
import { at } from "../../../support/at.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";
import { quietFor, until } from "../../../support/until.ts";

const repos: string[] = [];
const stops: (() => void)[] = [];

afterEach(() => {
	for (const stop of stops.splice(0)) stop();
	for (const repo of repos.splice(0)) disposeRepo(repo);
});

async function repo(): Promise<string> {
	const dir = await freshRepo("follow");
	repos.push(dir);
	return dir;
}

async function commit(dir: string, message: string): Promise<void> {
	writeFileSync(join(dir, `${message.length}-${Date.now()}.txt`), message);
	await git(dir, "add", "-A");
	await git(dir, "commit", "-qm", message);
}

describe("an idle session's place in the spread of reloads", () => {
	it("falls within the spread, and the same for the same session", () => {
		const id = "01a1af3c-26bc-7b80-990f-37848859ff67";
		expect(spreadOf(id)).toBe(spreadOf(id));
		expect(spreadOf(id)).toBeGreaterThanOrEqual(0);
		expect(spreadOf(id)).toBeLessThan(SPREAD_MS);
		expect(spreadOf(id, 0)).toBe(0);
	});

	it("spreads sessions started together across the whole of it", () => {
		// Ids minted in one second share their opening digits, as 77
		// sessions' did on 6 November.
		const tenths = new Array<number>(10).fill(0);
		for (let n = 0; n < 1000; n += 1) {
			const id = `01a1af3c-26bc-7b80-990f-${String(n).padStart(12, "0")}`;
			const tenth = Math.floor((spreadOf(id) / SPREAD_MS) * 10);
			tenths[tenth] = at(tenths, tenth) + 1;
		}
		for (const count of tenths) {
			expect(count).toBeGreaterThan(60);
			expect(count).toBeLessThan(140);
		}
	});
});

describe("whenToReload", () => {
	const still = { swapped: false, idle: true, ready: true };

	it("reloads an idle session at once, and a busy one after its run", () => {
		expect(whenToReload(still)).toBe("now");
		expect(whenToReload({ ...still, idle: false })).toBe("after-run");
	});

	it("waits while a reload would load a half-installed tree", () => {
		expect(whenToReload({ ...still, ready: false })).toBe("wait");
	});

	it("never moves a session running a tree on purpose", () => {
		expect(whenToReload({ ...still, swapped: true })).toBe("never");
	});

	// A reload would replace the context a carry reads and closes through.
	it("waits while a carry of its work is under way", () => {
		expect(whenToReload({ ...still, carrying: true })).toBe("wait");
		expect(whenToReload({ ...still, carrying: false })).toBe("now");
	});

	// A reload going first would stop the move unwritten, and the move
	// restarts the session on current code anyway.
	it("waits while a move of the session waits, idle or not", () => {
		expect(whenToReload({ ...still, moving: true })).toBe("wait");
		expect(whenToReload({ ...still, idle: false, moving: true })).toBe("wait");
		expect(whenToReload({ ...still, moving: false })).toBe("now");
	});
});

describe("dependenciesReady", () => {
	it("waits for pnpm to follow a lockfile that changed", async () => {
		const dir = await repo();
		writeFileSync(join(dir, "pnpm-lock.yaml"), "lock\n");
		mkdirSync(join(dir, "node_modules"));
		writeFileSync(join(dir, "node_modules", ".modules.yaml"), "x\n");
		const lock = join(dir, "pnpm-lock.yaml");
		const installed = join(dir, "node_modules", ".modules.yaml");
		utimesSync(installed, 1_000, 1_000);
		utimesSync(lock, 2_000, 2_000);
		expect(
			dependenciesReady(dir),
			"an install older than the lockfile is not ready",
		).toBe(false);
		utimesSync(installed, 3_000, 3_000);
		expect(
			dependenciesReady(dir),
			"an install newer than the lockfile is ready",
		).toBe(true);
	});

	it("waits for an install that follows the move, though the lockfile stayed", async () => {
		// pi installs after every update, and pnpm takes the packages away
		// while it does: on 26 October sessions reloading then lost 15.
		const dir = await repo();
		writeFileSync(join(dir, "pnpm-lock.yaml"), "lock\n");
		mkdirSync(join(dir, "node_modules"));
		const installed = join(dir, "node_modules", ".modules.yaml");
		writeFileSync(installed, "x\n");
		utimesSync(join(dir, "pnpm-lock.yaml"), 1_000, 1_000);
		utimesSync(installed, 2_000, 2_000);
		const movedAt = 5_000_000;
		expect(
			dependenciesReady(dir, movedAt, movedAt + 1_000),
			"an install from before the move is not ready a second after it",
		).toBe(false);
		utimesSync(installed, 5_020, 5_020);
		expect(
			dependenciesReady(dir, movedAt, movedAt + 21_000),
			"an install finished after the move is ready",
		).toBe(true);
	});

	it("takes a move nothing installed after as done once the grace has passed", async () => {
		const dir = await repo();
		writeFileSync(join(dir, "pnpm-lock.yaml"), "lock\n");
		mkdirSync(join(dir, "node_modules"));
		const installed = join(dir, "node_modules", ".modules.yaml");
		writeFileSync(installed, "x\n");
		utimesSync(join(dir, "pnpm-lock.yaml"), 1_000, 1_000);
		utimesSync(installed, 2_000, 2_000);
		const movedAt = 5_000_000;
		expect(
			dependenciesReady(dir, movedAt, movedAt + INSTALL_GRACE_MS - 1),
			"a move nothing installed after is not done just inside the grace",
		).toBe(false);
		expect(
			dependenciesReady(dir, movedAt, movedAt + INSTALL_GRACE_MS),
			"a move nothing installed after is done once the grace has passed",
		).toBe(true);
	});

	it("takes a version a link moved onto as ready once its own install is, whenever that was", async () => {
		// pi-packages installs each version in its own folder, then moves the
		// link: on 29 October every session waited the whole grace for an
		// install that had already finished.
		const dir = await repo();
		const version = join(dir, "versions", "two");
		mkdirSync(join(version, "node_modules"), { recursive: true });
		writeFileSync(join(version, "pnpm-lock.yaml"), "lock\n");
		const installed = join(version, "node_modules", ".modules.yaml");
		writeFileSync(installed, "x\n");
		utimesSync(join(version, "pnpm-lock.yaml"), 1_000, 1_000);
		utimesSync(installed, 2_000, 2_000);
		const current = join(dir, "current");
		symlinkSync(version, current);
		const movedAt = 5_000_000;

		expect(
			dependenciesReady(current, movedAt, movedAt + 1_000),
			"a version installed before the link moved onto it is ready",
		).toBe(true);
		// Behind its own lockfile, it waits as any install does.
		utimesSync(installed, 500, 500);
		expect(
			dependenciesReady(current, movedAt, movedAt + 1_000),
			"a version whose install is older than its lockfile is not ready",
		).toBe(false);
	});

	it("waits while no install has finished", async () => {
		const dir = await repo();
		writeFileSync(join(dir, "pnpm-lock.yaml"), "lock\n");
		mkdirSync(join(dir, "node_modules"));
		expect(
			dependenciesReady(dir),
			"node_modules with no finished install is not ready",
		).toBe(false);
	});

	it("has nothing to wait for without a lockfile", async () => {
		expect(
			dependenciesReady(await repo()),
			"a tree with no lockfile is ready",
		).toBe(true);
	});
});

describe("cameIn", () => {
	it("names a merged pull request by its number and title", async () => {
		const dir = await repo();
		const from = (await headOf(dir)) ?? "";
		await git(dir, "checkout", "-qb", "topic");
		await commit(dir, "feat: the work");
		await git(dir, "checkout", "-q", "main");
		await git(
			dir,
			"merge",
			"-q",
			"--no-ff",
			"topic",
			"-m",
			"Merge pull request #582 from someone/topic",
			"-m",
			"Deliver Mail Only Where It Bears",
		);
		await commit(dir, "fix: straight onto main");
		const to = (await headOf(dir)) ?? "";

		expect(await cameIn(dir, from, to)).toEqual([
			"fix: straight onto main",
			"#582 Deliver Mail Only Where It Bears",
		]);
	});
});

describe("watchHeads", () => {
	it("says once when HEAD moves, after the burst of writes settles", async () => {
		// The burst here is two commits, with an add and a commit run
		// between their HEAD writes. On a loaded CI runner those took longer
		// than a 50 ms settle, so the two commits were rightly said as two
		// bursts. The settle is sized for the gap, not for speed.
		const burstMs = 1_500;
		const dir = await repo();
		const from = await headOf(dir);
		const seen: Moved[] = [];
		stops.push(await watchHeads([dir], (moved) => seen.push(moved), burstMs));

		const before = Date.now();
		await commit(dir, "one");
		await commit(dir, "two");
		await until("the move is said", () => seen.length > 0, 20_000);
		const after = Date.now();
		await quietFor(burstMs, 2);

		expect(seen).toEqual([
			{ root: dir, from, to: await headOf(dir), at: expect.any(Number) },
		]);
		// When it moved is when the burst ended, not when it was said.
		const at = seen[0]?.at ?? 0;
		expect(at).toBeGreaterThanOrEqual(before - burstMs);
		expect(at).toBeLessThanOrEqual(after - burstMs);
	}, 30_000);

	// pi reuses the loaded code when a rollover replaces the session, so
	// the runtime after it runs code from before a move it never saw.
	it("says a move made before a later watch, under the same loaded code", async () => {
		const dir = await repo();
		const from = await headOf(dir);
		(await watchHeads([dir], () => {}, 50))();
		await commit(dir, "while replaced");
		const seen: Moved[] = [];

		stops.push(await watchHeads([dir], (moved) => seen.push(moved), 50));

		expect(seen).toEqual([{ root: dir, from, to: await headOf(dir) }]);
	});

	it("sees a ref moved without a checkout", async () => {
		const dir = await repo();
		await git(dir, "checkout", "-qb", "side");
		await commit(dir, "ahead");
		const ahead = await headOf(dir);
		await git(dir, "checkout", "-q", "main");
		const seen: Moved[] = [];
		stops.push(await watchHeads([dir], (moved) => seen.push(moved), 50));
		// Let the checkout's own writes go by, so only the ref's move counts.
		await quietFor(50, 4);

		await git(dir, "update-ref", "refs/heads/main", ahead ?? "");

		await until("the move is said", () => seen.length > 0);
		expect(seen[0]?.to).toBe(ahead);
	});

	it("follows an install whose link is renamed onto another release", async () => {
		// As pi-packages swaps one in: a release per commit, and `current`
		// replaced by a new link renamed over it.
		const old = await repo();
		const next = await repo();
		await commit(next, "the next release");
		const install = await repo();
		const current = join(install, "current");
		symlinkSync(old, current);
		const seen: Moved[] = [];
		stops.push(await watchHeads([current], (moved) => seen.push(moved), 50));

		symlinkSync(next, join(install, ".current.new"));
		renameSync(join(install, ".current.new"), current);

		await until("the move is said", () => seen.length > 0);
		expect(seen[0]).toMatchObject({
			root: current,
			from: await headOf(old),
			to: await headOf(next),
		});
	});

	it("says nothing when the git directory is touched but HEAD stays", async () => {
		const dir = await repo();
		const seen: Moved[] = [];
		stops.push(await watchHeads([dir], (moved) => seen.push(moved), 50));

		await git(dir, "branch", "side");
		await quietFor(50, 6);

		expect(seen).toEqual([]);
	});
});

describe("missedMove", () => {
	// On 14 November a quest's TMPDIR on optimus was a link, and the host
	// tests' installs under it never followed their link: node names the
	// running code by its real path, while the settings name it as written.
	it("says the move of an install reached through a linked folder", async () => {
		const real = await repo();
		const linked = `${real}-linked`;
		symlinkSync(real, linked);
		stops.push(() => rmSync(linked, { force: true }));
		for (const name of ["one", "two"])
			mkdirSync(join(real, "install", "versions", name), { recursive: true });
		const current = join(linked, "install", "current");
		symlinkSync(join("versions", "two"), current);
		const running = realpathSync(join(linked, "install", "versions", "one"));

		expect(missedMove(running, current)).toEqual({
			root: current,
			from: "one",
			to: "two",
		});
	});

	/** An install of versions `one` and `two`, its link on `two`. */
	async function installed(): Promise<{
		readonly current: string;
		readonly versions: string;
	}> {
		const install = join(realpathSync(await repo()), "install");
		const versions = join(install, "versions");
		for (const name of ["one", "two"])
			mkdirSync(join(versions, name), { recursive: true });
		const current = join(install, "current");
		symlinkSync(join("versions", "two"), current);
		return { current, versions };
	}

	// An install keeps only the versions a live pi loaded, and a sweep
	// that misjudges one takes the folder a session still runs from.
	it("says the move off a version since removed from its install", async () => {
		const { current, versions } = await installed();
		const running = join(versions, "one");
		rmSync(running, { recursive: true });

		expect(missedMove(running, current)).toEqual({
			root: current,
			from: "one",
			to: "two",
		});
	});

	it("says the move off a removed version reached through a linked folder", async () => {
		const { current, versions } = await installed();
		const linked = `${dirname(dirname(versions))}-linked`;
		symlinkSync(dirname(dirname(versions)), linked);
		stops.push(() => rmSync(linked, { force: true }));
		rmSync(join(versions, "one"), { recursive: true });

		expect(
			missedMove(join(linked, "install", "versions", "one"), current),
		).toEqual({ root: current, from: "one", to: "two" });
	});

	it("says nothing of a removed version of another install", async () => {
		const { current } = await installed();
		const other = await installed();
		const running = join(other.versions, "one");
		rmSync(running, { recursive: true });

		expect(missedMove(running, current)).toBeUndefined();
	});

	it("says nothing of a removed folder that was no version", async () => {
		const { current, versions } = await installed();
		const running = join(dirname(versions), "checkout");

		expect(missedMove(running, current)).toBeUndefined();
	});

	// An install kept its versions in `releases/` once (loaded.ts), so a
	// link can lead on while the folder a session ran from is gone whole.
	it("says the move off a removed version whose folder of versions went too", async () => {
		const { current, versions } = await installed();
		mkdirSync(join(dirname(versions), "releases", "three"), {
			recursive: true,
		});
		rmSync(current);
		symlinkSync(join("releases", "three"), current);
		rmSync(versions, { recursive: true });

		expect(missedMove(join(versions, "one"), current)).toEqual({
			root: current,
			from: "one",
			to: "three",
		});
	});

	it("says nothing of another install's version gone with its folder of versions", async () => {
		const { current } = await installed();
		const other = await installed();
		rmSync(other.versions, { recursive: true });

		expect(missedMove(join(other.versions, "one"), current)).toBeUndefined();
	});

	it("says nothing of a removed version while the link leads onto nothing", async () => {
		const { current, versions } = await installed();
		rmSync(join(versions, "one"), { recursive: true });
		rmSync(join(versions, "two"), { recursive: true });

		expect(missedMove(join(versions, "one"), current)).toBeUndefined();
	});

	it("says nothing of the version the link leads onto", async () => {
		const { current, versions } = await installed();

		expect(missedMove(join(versions, "two"), current)).toBeUndefined();
	});
});
