/**
 * Following the install: when to reload, whether its dependencies have
 * caught up, what came in, and seeing HEAD move.
 */

import {
	mkdirSync,
	readdirSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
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

	/** A commit that writes `file` in `dir`, and the commit it made. */
	async function moved(
		dir: string,
		file: string,
		message: string,
	): Promise<string> {
		mkdirSync(join(dir, file, ".."), { recursive: true });
		writeFileSync(join(dir, file), `${message}\n`);
		await git(dir, "add", "-A");
		await git(dir, "commit", "-qm", message);
		return (await headOf(dir)) ?? "";
	}

	/** A package's own file, saying its name. */
	// Laid out as a package.json is kept, a field a line, since the
	// name is found in the mirror by its line.
	const named = (name: string) =>
		`${JSON.stringify({ name, version: "1.0.0" }, null, "\t")}\n`;

	/**
	 * An install as its builder leaves one whose versions hold the
	 * package's files alone: a mirror of `source`, a folder for each
	 * version named in `versions`, and `current` on the last.
	 */
	async function install(
		source: string,
		versions: readonly string[],
		name = "example.pi",
	): Promise<string> {
		const at = join(await repo(), "install");
		mkdirSync(join(at, "versions"), { recursive: true });
		await git(
			source,
			"clone",
			"-q",
			"--mirror",
			source,
			join(at, "mirror.git"),
		);
		for (const version of versions) {
			mkdirSync(join(at, "versions", version));
			writeFileSync(join(at, "versions", version, "package.json"), named(name));
		}
		symlinkSync(
			join(at, "versions", versions.at(-1) ?? ""),
			join(at, "current"),
		);
		return at;
	}

	// A version is named by its commit, and a rebuild of it by a `+` and
	// more, which git reads as no commit at all.
	it("takes a version folder's name for its commit, a rebuild's too", async () => {
		const dir = await repo();
		const from = (await headOf(dir)) ?? "";
		const to = await moved(dir, "one.txt", "fix: one");

		expect(await cameIn(dir, `${from}+1795740100`, `${to}+1795740138`)).toEqual(
			["fix: one"],
		);
	});

	it("asks the install's mirror of a version that holds no repository, naming only what moved the package's folder", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		await moved(source, "elsewhere/notes.txt", "chore: elsewhere");
		await moved(source, "harness/index.ts", "fix: the harness");
		const to = await moved(
			source,
			"elsewhere/more.txt",
			"chore: more elsewhere",
		);
		const at = await install(source, [from, `${to}+1795740138`]);

		expect(
			await cameIn(join(at, "current"), from, `${to}+1795740138`),
			"through the link",
		).toEqual(["fix: the harness"]);
		expect(
			await cameIn(join(at, "versions", from), from, to),
			"at a version's own folder",
		).toEqual(["fix: the harness"]);
	});

	it("names everything where the package is the mirror's top", async () => {
		const source = await repo();
		// A copy of its package.json a folder down, as a fixture keeps
		// one, is not where the package is.
		await moved(source, "fixtures/package.json", named("example.pi"));
		const from = await moved(source, "package.json", named("example.pi"));
		await moved(source, "elsewhere/notes.txt", "chore: elsewhere");
		const to = await moved(source, "index.ts", "fix: the harness");
		const at = await install(source, [from, to]);

		expect(await cameIn(join(at, "current"), from, to)).toEqual([
			"fix: the harness",
			"chore: elsewhere",
		]);
	});

	// The mirror is fetched before a version is built, so it may hold
	// commits past the one asked of, where the package lies elsewhere.
	it("finds the package's folder as the commit asked of holds it, not as the mirror's newest does", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		await moved(source, "elsewhere/notes.txt", "chore: elsewhere");
		const to = await moved(source, "harness/index.ts", "fix: the harness");
		await git(source, "mv", "harness", "renamed");
		await git(source, "commit", "-qm", "chore: the folder renamed");
		const at = await install(source, [from, to]);

		expect(await cameIn(join(at, "current"), from, to)).toEqual([
			"fix: the harness",
		]);
	});

	it("names nothing where the mirror holds no package of that name, or there is no mirror", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		const to = await moved(source, "harness/index.ts", "fix: the harness");
		const other = await install(source, [from, to], "another.pi");
		const none = await install(source, [from, to]);
		rmSync(join(none, "mirror.git"), { recursive: true });

		expect(await cameIn(join(other, "current"), from, to), "another's").toEqual(
			[],
		);
		expect(await cameIn(join(none, "current"), from, to), "no mirror").toEqual(
			[],
		);
	});

	// git reads a line end in what it is asked to find as a second
	// thing to find, and the second here is in every package.json.
	it("seeks no package whose name holds more than a name may", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		const to = await moved(source, "harness/index.ts", "fix: the harness");
		const at = await install(source, [from, to], 'another\n"1.0.0');

		expect(await cameIn(join(at, "current"), from, to)).toEqual([]);
	});

	it("looks no further than one folder down the mirror for the package", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"deep/down/package.json",
			named("example.pi"),
		);
		const to = await moved(source, "deep/down/index.ts", "fix: the harness");
		const at = await install(source, [from, to]);

		expect(await cameIn(join(at, "current"), from, to)).toEqual([]);
	});

	it("names a pull request merged into the package's folder, asked of the mirror", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		await git(source, "checkout", "-qb", "topic");
		await moved(source, "harness/index.ts", "feat: the work");
		await git(source, "checkout", "-q", "main");
		await git(
			source,
			"merge",
			"-q",
			"--no-ff",
			"topic",
			"-m",
			"Merge pull request #582 from someone/topic",
			"-m",
			"Deliver Mail Only Where It Bears",
		);
		await git(source, "checkout", "-qb", "other");
		await moved(source, "elsewhere/notes.txt", "chore: elsewhere");
		await git(source, "checkout", "-q", "main");
		await git(
			source,
			"merge",
			"-q",
			"--no-ff",
			"other",
			"-m",
			"Merge pull request #583 from someone/other",
			"-m",
			"Nothing of the Package's",
		);
		const to = (await headOf(source)) ?? "";
		const at = await install(source, [from, to]);

		expect(await cameIn(join(at, "current"), from, to)).toEqual([
			"#582 Deliver Mail Only Where It Bears",
		]);
	});

	// An end is a folder's name where the install is followed by its
	// link, and a folder may be named anything.
	it("hands git no end as an option, in a checkout or of a mirror", async () => {
		const source = await repo();
		const from = await moved(
			source,
			"harness/package.json",
			named("example.pi"),
		);
		const to = await moved(source, "harness/index.ts", "fix: the harness");
		const at = await install(source, [from, to]);
		const planted = join(source, "planted");

		expect(
			await cameIn(source, `--output=${planted}`, to),
			"a checkout's range",
		).toEqual([]);
		expect(
			await cameIn(join(at, "current"), from, `--output=${planted}`),
			"a mirror's commit",
		).toEqual([]);
		expect(
			await cameIn(join(at, "current"), from, "HEAD"),
			"a mirror asked of no commit's name",
		).toEqual([]);
		expect(
			readdirSync(source).filter((name) => name.startsWith("planted")),
			"written by git",
		).toEqual([]);
	});

	it("takes the package's folder in the mirror as it is spelled, never as a pattern", async () => {
		const source = await repo();
		const from = await moved(source, "h*/package.json", named("example.pi"));
		await moved(source, "hx/notes.txt", "chore: a folder the name fits");
		const to = await moved(source, "h*/index.ts", "fix: the harness");
		const at = await install(source, [from, to]);

		expect(await cameIn(join(at, "current"), from, to)).toEqual([
			"fix: the harness",
		]);
	});

	it("names only what moved the folder of a package kept one folder down its checkout", async () => {
		const dir = await repo();
		const from = await moved(dir, "harness/package.json", named("example.pi"));
		await moved(dir, "elsewhere/notes.txt", "chore: elsewhere");
		const to = await moved(dir, "harness/index.ts", "fix: the harness");

		expect(await cameIn(join(dir, "harness"), from, to)).toEqual([
			"fix: the harness",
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

	it("says a move of the repository a package is one folder of", async () => {
		const dir = await repo();
		const within = join(dir, "harness");
		mkdirSync(within);
		writeFileSync(join(within, "package.json"), "{}\n");
		await commit(dir, "the package");
		const from = await headOf(dir);
		const seen: Moved[] = [];
		stops.push(await watchHeads([within], (moved) => seen.push(moved), 50));
		await quietFor(50, 4);

		writeFileSync(join(within, "index.ts"), "moved\n");
		await commit(dir, "moved");

		await until("the move is said", () => seen.length > 0);
		expect(seen).toEqual([
			{ root: within, from, to: await headOf(dir), at: expect.any(Number) },
		]);
	});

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

	// A version built as the package's files alone holds no HEAD to
	// read, so where the install stands is its version folder's name.
	it("follows an install whose versions hold no repository, by their folders' names", async () => {
		const install = join(await repo(), "install");
		const one = "a".repeat(40);
		const two = `${"b".repeat(40)}+1795740138`;
		for (const version of [one, two]) {
			mkdirSync(join(install, "versions", version), { recursive: true });
			writeFileSync(join(install, "versions", version, "package.json"), "{}");
		}
		const current = join(install, "current");
		symlinkSync(join("versions", one), current);
		const seen: Moved[] = [];
		stops.push(await watchHeads([current], (moved) => seen.push(moved), 50));

		symlinkSync(join("versions", two), join(install, ".current.new"));
		renameSync(join(install, ".current.new"), current);

		await until("the move is said", () => seen.length > 0);
		expect(seen[0]).toMatchObject({ root: current, from: one, to: two });
	});

	it("follows an install from a version that is a clone onto one that holds no repository", async () => {
		const old = await repo();
		const install = join(await repo(), "install");
		const next = "b".repeat(40);
		mkdirSync(join(install, "versions", next), { recursive: true });
		const current = join(install, "current");
		symlinkSync(old, current);
		const seen: Moved[] = [];
		stops.push(await watchHeads([current], (moved) => seen.push(moved), 50));

		symlinkSync(join("versions", next), join(install, ".current.new"));
		renameSync(join(install, ".current.new"), current);

		await until("the move is said", () => seen.length > 0);
		expect(seen[0]).toMatchObject({
			root: current,
			from: await headOf(old),
			to: next,
		});
	});

	it("follows no link onto a version whose name is no commit's", async () => {
		const install = join(await repo(), "install");
		mkdirSync(join(install, "versions", "a".repeat(40)), { recursive: true });
		mkdirSync(join(install, "versions", "unread"));
		const current = join(install, "current");
		symlinkSync(join("versions", "unread"), current);
		const seen: Moved[] = [];

		stops.push(await watchHeads([current], (moved) => seen.push(moved), 50));
		symlinkSync(join("versions", "a".repeat(40)), join(install, ".new"));
		renameSync(join(install, ".new"), current);
		await quietFor(50, 6);

		expect(seen).toEqual([]);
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
	// On 14 November a quest's TMPDIR was a link on one machine, and the host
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
});
