/**
 * Carrying a session's work away into its quest's handover, through real
 * git: its trees as bundles and patches, its file, and the done file.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	CarryNotWhole,
	carryAway,
	carryQuestTrees,
} from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import { stagingOf } from "../../../../lib/internal/carry/stage.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => {
	vi.useRealTimers();
	removeAll(made);
});

const QUEST = "QEST-20261107-CARRY1";

/** A home with a clone of a fresh origin at `~/src/app`. */
async function homeWithTree() {
	const origin = await bareOrigin(made);
	const home = folder(made, "home");
	const tree = await cloneAt(origin, join(home, "src", "app"));
	const into = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	return { origin, home, tree, into };
}

/** Each file of `names` in `into`, by name, as its bytes. */
function bytesOf(into: string, names: readonly string[]) {
	return Object.fromEntries(
		names
			.filter((name) => statSync(join(into, name)).isFile())
			.map((name) => [name, readFileSync(join(into, name))]),
	);
}

describe("carrying a session's work away", () => {
	it("carries its tree's commits and changes and its file, then says so in its done file", async () => {
		const { origin, home, tree, into } = await homeWithTree();
		const base = await git(tree, "rev-parse", "HEAD");
		await git(tree, "checkout", "-q", "-b", "topic");
		const head = await commit(tree, "work.txt", "unpushed\n");
		writeFileSync(join(tree, "README.md"), "changed, never committed\n");
		writeFileSync(join(tree, "draft.txt"), "never added\n");
		await commit(tree, "staged.txt", "x\n").then(() =>
			git(tree, "reset", "-q", "--soft", "HEAD~1"),
		);
		const statusBefore = await git(tree, "status", "--porcelain");
		const sessionFile = join(folder(made, "sessions"), "2026-11-07_s-1.jsonl");
		writeFileSync(sessionFile, '{"type":"session","id":"s-1"}\n');

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-1", cwd: tree, title: "Carry it", file: sessionFile },
			trees: [tree],
		});

		const done = readHandover(join(into, "s-1.done.json"));
		expect(done, "the done file reads back whole").toEqual(carried.handover);
		expect(done).toMatchObject({
			session: "s-1",
			quest: QUEST,
			cwd: "~/src/app",
			title: "Carry it",
			sessionFile: "2026-11-07_s-1.jsonl",
			trees: [
				{
					path: "~/src/app",
					origin,
					branch: "topic",
					head,
					needs: [{ commit: base, on: "origin/main" }],
				},
			],
		});
		const handed = done?.trees[0];
		expect(existsSync(join(into, handed?.bundle ?? "-")), "its bundle").toBe(
			true,
		);
		const patch = readFileSync(join(into, handed?.patch ?? "-"), "utf8");
		expect(patch, "its patch holds the change").toContain(
			"changed, never committed",
		);
		expect(patch, "the file never added").toContain("never added");
		expect(patch, "and the file staged").toContain("staged.txt");
		expect(
			readFileSync(join(into, "2026-11-07_s-1.jsonl"), "utf8"),
			"its session file is beside it",
		).toContain('"id":"s-1"');
		expect(
			await git(tree, "status", "--porcelain"),
			"and the tree's own index and files are as they were",
		).toBe(statusBefore);
	});

	it("says in its done file the bytes of each file it names", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");
		writeFileSync(join(tree, "README.md"), "changed, never committed\n");
		const sessionFile = join(folder(made, "sessions"), "2026-11-07_s-1.jsonl");
		writeFileSync(sessionFile, '{"type":"session","id":"s-1"}\n');

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-1", cwd: tree, file: sessionFile },
			trees: [tree],
		});

		const done = readHandover(carried.file);
		const names = [
			done?.sessionFile,
			done?.trees[0]?.bundle,
			done?.trees[0]?.patch,
		].flatMap((name) => (name === undefined ? [] : [name]));
		expect(names, "a session file, a bundle and a patch").toHaveLength(3);
		expect(done?.sizes).toEqual(
			Object.fromEntries(
				names.map((name) => [name, statSync(join(into, name)).size]),
			),
		);
	});

	// The node asks one thing of a done file, whether it is this
	// carry's, and could judge it only by the file's change time, which
	// a kernel stamps up to a tick behind the clock.
	// Our own council: a done file dated at its order reads as an
	// earlier carry's to a carry its node began since, though the
	// session left. So it says the clock's time as it is written, and
	// the order's only where the clock stands before that.
	it("says in its done file no time before the one it is handed, as an ordered carry hands its order's", async () => {
		const { home, tree, into } = await homeWithTree();
		vi.useFakeTimers({
			toFake: ["Date"],
			now: new Date("2026-12-07T12:00:00.100Z"),
		});

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-at", cwd: tree },
			trees: [],
			notBefore: new Date("2026-12-07T12:00:00.124Z"),
		});

		expect(JSON.parse(readFileSync(carried.file, "utf8"))).toMatchObject({
			session: "s-at",
			at: "2026-12-07T12:00:00.124Z",
		});
		expect(readHandover(carried.file)).toEqual(carried.handover);
	});

	it.each([
		{ handed: "a time the clock has passed", notBefore: new Date(0) },
		{ handed: "what is no time", notBefore: new Date(Number.NaN) },
	])(
		"says the clock's time where it is handed $handed",
		async ({ notBefore }) => {
			const { home, tree, into } = await homeWithTree();
			vi.useFakeTimers({
				toFake: ["Date"],
				now: new Date("2026-12-07T12:00:09.500Z"),
			});

			const carried = await carryAway({
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-later", cwd: tree },
				trees: [],
				notBefore,
			});

			expect(JSON.parse(readFileSync(carried.file, "utf8")).at).toBe(
				"2026-12-07T12:00:09.500Z",
			);
		},
	);

	it("says the time its done file is written where it is handed none, in a quest's own too", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");
		vi.useFakeTimers({
			toFake: ["Date"],
			now: new Date("2026-12-07T12:30:00.007Z"),
		});

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-now", cwd: tree },
			trees: [],
		});
		const own = await carryQuestTrees(exec, [tree], into, home, QUEST);

		expect(JSON.parse(readFileSync(carried.file, "utf8")).at).toBe(
			"2026-12-07T12:30:00.007Z",
		);
		expect(JSON.parse(readFileSync(own.file ?? "-", "utf8")).at).toBe(
			"2026-12-07T12:30:00.007Z",
		);
	});

	it("reads a done file that says no time, or what is no time, as it read one before", async () => {
		const { home, tree, into } = await homeWithTree();
		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-old", cwd: tree },
			trees: [],
		});
		const said = JSON.parse(readFileSync(carried.file, "utf8"));

		const { at: _at, ...older } = said;
		writeFileSync(carried.file, JSON.stringify(older));
		expect(readHandover(carried.file)).toMatchObject({ session: "s-old" });
		writeFileSync(carried.file, JSON.stringify({ ...older, at: 12 }));
		expect(readHandover(carried.file)).toMatchObject({ session: "s-old" });
	});

	it("says the bytes of each file in the done file of a quest's own trees too", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");

		const { file } = await carryQuestTrees(exec, [tree], into, home, QUEST);

		const done = readHandover(file ?? "-");
		const bundle = done?.trees[0]?.bundle ?? "-";
		expect(done?.sizes).toEqual({
			[bundle]: statSync(join(into, bundle)).size,
		});
	});

	it("bundles nothing for a tree a remote has whole, naming where its head is", async () => {
		const { home, tree, into } = await homeWithTree();
		const head = await git(tree, "rev-parse", "HEAD");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-2", cwd: home },
			trees: [tree],
		});

		expect(carried.handover).toEqual({
			session: "s-2",
			quest: QUEST,
			cwd: "~",
			trees: [
				{
					path: "~/src/app",
					origin: expect.any(String),
					branch: "main",
					head,
					needs: [{ commit: head, on: "origin/main" }],
				},
			],
			at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
		});
	});

	it("passes over a snapshot on no branch, to be cut again there", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "--detach");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-3", cwd: tree },
			trees: [tree],
		});

		expect(carried.handover.trees).toEqual([]);
		expect(carried.trees).toEqual([
			{
				kind: "skipped",
				path: tree,
				why: expect.stringContaining("on no branch"),
			},
		]);
	});

	// Records of trees removed by hand were refused, 16 of 18 at once.
	it("passes over a tree gone from this machine", async () => {
		const { origin, home, into } = await homeWithTree();
		const gone = await cloneAt(origin, join(home, "src", "gone"));
		rmSync(gone, { recursive: true, force: true });

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-gone", cwd: home },
			trees: [gone],
		});

		expect(carried.trees).toEqual([
			{
				kind: "skipped",
				path: gone,
				why: expect.stringContaining("gone from this machine"),
			},
		]);
	});

	// The share refuses a file over its limit only after the session closed.
	it("refuses a tree whose bundle the share would refuse, leaving none of it to send", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n".repeat(400));
		writeFileSync(join(tree, "README.md"), "changed\n");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-big", cwd: home },
			trees: [tree],
			largestFile: 200,
		});

		expect(carried.trees).toEqual([
			{
				kind: "refused",
				path: tree,
				why: expect.stringMatching(
					/^Its .*\.bundle is \d+ bytes, over the 200 bytes the share carries\.$/,
				),
			},
		]);
		expect(carried.handover.trees).toEqual([]);
		expect(
			readdirSync(into).filter((name) => /\.(bundle|patch)$/.test(name)),
			"neither its bundle nor its patch is left for the share",
		).toEqual([]);
	});

	// A folder git can't read as a tree is refused, not passed over as
	// one on no branch.
	it("refuses a folder git can't read as a tree, rather than passing it over", async () => {
		const { home, into } = await homeWithTree();
		const plain = folder(made, "plain");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-plain", cwd: home },
			trees: [plain],
		});

		expect(carried.trees).toEqual([
			{
				kind: "refused",
				path: plain,
				why: expect.stringContaining("git couldn't read it as a tree"),
			},
		]);
	});

	// A branch git couldn't read is not a tree on no branch: passed over,
	// its work would stay behind unsaid.
	it("refuses a tree whose branch git couldn't read, rather than carrying or passing it over", async () => {
		const { home, tree, into } = await homeWithTree();

		const carried = await carryAway({
			exec: (command, args) =>
				args.includes("symbolic-ref")
					? Promise.resolve({ code: 128, stdout: "", stderr: "fatal: boom\n" })
					: exec(command, args),
			into,
			home,
			quest: QUEST,
			session: { id: "s-unread", cwd: home },
			trees: [tree],
		});

		expect(carried.trees).toEqual([
			{
				kind: "refused",
				path: tree,
				why: "git couldn't read its branch: fatal: boom",
			},
		]);
	});

	// git -C walks up, so a folder in a tree would be carried as that tree.
	// The tree above is a path git chose, so it is said in quotes.
	it("refuses a folder inside another tree, rather than carrying that tree", async () => {
		const { home, tree, into } = await homeWithTree();
		const inside = join(tree, "zone");
		mkdirSync(inside);

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-inside", cwd: home },
			trees: [inside],
		});

		expect(carried.trees).toEqual([
			{
				kind: "refused",
				path: inside,
				why: expect.stringMatching(
					/^It lies inside another tree, "[^"]+", not a tree of its own\.$/,
				),
			},
		]);
		expect(carried.handover.trees).toEqual([]);
	});

	// Carried as whole, a sparse World tree would check out all of World.
	it("refuses a sparse tree whose patterns can't be carried, rather than carrying it whole", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "config", "core.sparseCheckout", "true");
		await git(tree, "config", "core.sparseCheckoutCone", "false");
		writeFileSync(join(tree, ".git", "info", "sparse-checkout"), "-odd\n");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-sparse", cwd: home },
			trees: [tree],
		});

		expect(carried.trees).toEqual([
			{
				kind: "refused",
				path: tree,
				why: expect.stringContaining("can't be carried"),
			},
		]);
		expect(carried.handover.trees).toEqual([]);
	});

	// Only a path that isn't there is gone; one that can't be told is kept.
	it("refuses a tree whose folder can't be looked into, rather than calling it gone", async () => {
		const { origin, home, into } = await homeWithTree();
		const shut = join(home, "shut");
		const tree = await cloneAt(origin, join(shut, "app"));
		chmodSync(shut, 0o000);
		try {
			const carried = await carryAway({
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-shut", cwd: home },
				trees: [tree],
			});

			expect(carried.trees).toEqual([
				{
					kind: "refused",
					path: tree,
					why: expect.stringContaining("can't be read here"),
				},
			]);
		} finally {
			chmodSync(shut, 0o755);
		}
	});

	// Refusing these closed live sessions on 23 November: what was
	// committed or changed in it stays here, where it was.
	it("passes over a tree on no branch with work in it, and still carries the rest", async () => {
		const { origin, home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "--detach");
		const kept = await commit(tree, "lost.txt", "would be lost\n");
		writeFileSync(join(tree, "draft.txt"), "never added\n");
		const other = await cloneAt(origin, join(home, "src", "other"));

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-4", cwd: tree },
			trees: [tree, other],
		});

		expect(carried.trees.map((one) => one.kind)).toEqual([
			"skipped",
			"carried",
		]);
		expect(
			await git(tree, "rev-parse", "HEAD"),
			"its commit stays here, checked out",
		).toBe(kept);
		expect(
			readFileSync(join(tree, "draft.txt"), "utf8"),
			"and so does what it never added",
		).toBe("never added\n");
		expect(carried.handover.trees.map((one) => one.path)).toEqual([
			"~/src/other",
		]);
	});

	it("gzips a session file larger than the share takes, and carries one at the limit as it is", async () => {
		const { home, into } = await homeWithTree();
		const log = `{"type":"session","id":"s-5"}\n${'{"type":"message"}\n'.repeat(500)}`;
		const big = join(folder(made, "sessions"), "2026-11-07_s-5.jsonl");
		writeFileSync(big, log);
		const small = join(folder(made, "sessions"), "2026-11-07_s-6.jsonl");
		writeFileSync(small, log);

		const zipped = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-5", cwd: home, file: big },
			trees: [],
			largestFile: 1000,
		});
		const plain = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-6", cwd: home, file: small },
			trees: [],
			largestFile: log.length,
		});

		expect(zipped.handover.sessionFile).toBe("2026-11-07_s-5.jsonl.gz");
		expect(
			gunzipSync(
				readFileSync(join(into, "2026-11-07_s-5.jsonl.gz")),
			).toString(),
			"it unzips to the same bytes",
		).toBe(log);
		expect(
			readHandover(join(into, "s-5.done.json"))?.sessionFile,
			"the done file names the zipped file and reads back",
		).toBe("2026-11-07_s-5.jsonl.gz");
		expect(
			existsSync(join(into, "2026-11-07_s-5.jsonl")),
			"no plain copy beside it",
		).toBe(false);
		expect(plain.handover.sessionFile).toBe("2026-11-07_s-6.jsonl");
		expect(readFileSync(join(into, "2026-11-07_s-6.jsonl"), "utf8")).toBe(log);
		expect(
			readdirSync(stagingOf(into)),
			"nothing is left where it was gzipped",
		).toEqual([]);
	});

	it("refuses a session file still too large once gzipped, leaving nothing for the share", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");
		const file = join(folder(made, "sessions"), "2026-11-07_s-7.jsonl");
		writeFileSync(file, '{"type":"message"}\n'.repeat(500));

		await expect(
			carryAway({
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-7", cwd: tree, file },
				trees: [tree],
				largestFile: 50,
			}),
		).rejects.toThrow(/gzipped, still over the 0\.0 MiB the share carries/);
		expect(readdirSync(into), "no bundle, file or done file").toEqual([]);
		expect(readdirSync(stagingOf(into))).toEqual([]);
	});

	// A session carrying itself is closed once its done file is there, so
	// it goes whole or not at all; the handover is its quest's, shared.
	it("takes back only what a whole carry wrote when one tree can't go, leaving another session's files", async () => {
		const { origin, home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");
		writeFileSync(join(tree, "README.md"), "changed\n");
		const a = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-a", cwd: tree },
			trees: [tree],
		});
		const before = readdirSync(into).sort();
		const bytes = bytesOf(into, before);
		// B's bundle of the same tree would differ from A's.
		await commit(tree, "later.txt", "after A's carry\n");
		const own = await cloneAt(origin, join(home, "src", "own"));
		await git(own, "checkout", "-q", "-b", "mine");
		await commit(own, "mine.txt", "only its own\n");
		const file = join(folder(made, "sessions"), "2026-11-07_s-b.jsonl");
		writeFileSync(file, '{"type":"message"}\n'.repeat(500));

		await expect(
			carryAway({
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-b", cwd: tree, file },
				trees: [tree, own, folder(made, "plain")],
				largestFile: 4000,
				whole: true,
			}),
		).rejects.toBeInstanceOf(CarryNotWhole);

		expect(
			readdirSync(into).sort(),
			"its gzipped file and its own tree's bundle are taken back; the other session's stay",
		).toEqual(before);
		expect(
			bytesOf(into, before),
			"and the other session's stay as it wrote them",
		).toEqual(bytes);
		expect(before.filter((name) => name.endsWith(".bundle"))).toHaveLength(1);
		expect(before).toContain("s-a.done.json");
		expect(readHandover(join(into, "s-a.done.json"))).toEqual(a.handover);
	});

	it("carries a tree another session of the quest carried, leaving that session's bundle as it was", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");
		const a = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-a", cwd: tree },
			trees: [tree],
		});
		const aBundle = a.handover.trees[0]?.bundle ?? "none";
		const was = readFileSync(join(into, aBundle));
		await commit(tree, "later.txt", "after A's carry\n");

		const b = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-b", cwd: tree },
			trees: [tree],
			whole: true,
		});

		const bBundle = b.handover.trees[0]?.bundle ?? "none";
		expect(bBundle, "each session's bundle has a name of its own").not.toBe(
			aBundle,
		);
		expect(readFileSync(join(into, aBundle))).toEqual(was);
		expect(
			existsSync(join(into, bBundle)),
			`the other session's bundle is carried: ${bBundle}`,
		).toBe(true);
	});

	it("writes the done file for a whole carry where every tree goes", async () => {
		const { home, tree, into } = await homeWithTree();
		await git(tree, "checkout", "-q", "-b", "topic");
		await commit(tree, "work.txt", "unpushed\n");

		const carried = await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-c", cwd: tree },
			trees: [tree],
			whole: true,
		});

		expect(carried.handover.trees).toHaveLength(1);
		expect(
			existsSync(join(into, "s-c.done.json")),
			"the whole carry's done file is written",
		).toBe(true);
		expect(
			existsSync(join(into, carried.handover.trees[0]?.bundle ?? "none")),
			"the tree's bundle is in the handover",
		).toBe(true);
	});
});
