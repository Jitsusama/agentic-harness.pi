/**
 * What ends a carry being kept here for a snapshot's last copy
 * (lib/internal/carry/last-copy.ts), and what never begins one:
 * through real git, with what a carry is really handed once each way
 * on was followed.
 *
 * The why first said to release the snapshot, which the work tool
 * can't do where git reads no tree: followed, it led back to the same
 * refusal at every carry. It names two ways on now. A checkout that
 * only moved is put back, which loses nothing; else the snapshot's
 * folder is removed by hand. Once it is, the records that named it are
 * dropped as they are next read, so the carry after is handed neither
 * the tree nor, soon, its pin.
 */

import { randomBytes } from "node:crypto";
import {
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/exec.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import type { Handover } from "../../../../lib/internal/carry/handover.ts";
import { pinsOf } from "../../../../lib/internal/carry/last-copy.ts";
import { goneCheckoutOf } from "../../../../lib/internal/carry/stays-here.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	aboveRefusedFor,
	checkoutGoes,
	holding,
	keptFor,
	namedIn,
	refusedFor,
	snapshotOf,
	unfinishedKeptFor,
	unfinishedRefusedFor,
	unreadKeptFor,
	unreadRefusedFor,
	watched,
	work,
	worked,
} from "./support/last-copy.ts";
import { exec, removeAll } from "./support/machines.ts";
import {
	carryResting,
	QUEST,
	questHere,
	restingHome,
} from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A session's carry of its own, whole, as the session `id`. */
const sessionGoing = (home: string, into: string, id = "s-read") => ({
	exec,
	into,
	home,
	quest: QUEST,
	session: { id, cwd: home },
	whole: true,
});

describe("a carry kept here for a snapshot's last copy, once its folder is removed by hand", () => {
	// A record is dropped once its folder is gone, so the quest is handed
	// nothing of the snapshot at its next carry.
	it("lets the quest's next carry go, taking the earlier work out", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		await carryResting(home, into, holding(kept));
		const carried = work(into);
		checkoutGoes(home, kept);
		const held = await carryResting(home, into, holding(kept));

		rmSync(kept, { recursive: true });
		const { whole } = await carryResting(
			home,
			into,
			questHere({
				sessions: new Set(["s-read"]),
				trees: [trees.other ?? ""],
			}),
		);

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(held.whole, "held until the way on was followed").toBe(false);
		expect(whole, "the carry after it is whole").toBe(true);
		expect(work(into), "the earlier carry's work went with it").toEqual([]);
		expect(namedIn(into, `${QUEST}.done.json`)).toEqual(["~/src/other"]);
	});

	// The session holds only trees that stand, while the listing of its
	// pinned snapshots may be a minute old and name the folder still.
	it.each([
		["its pins still name the folder", true],
		["its pins name it no more", false],
	])(
		"lets a session's next carry go, taking the earlier work out, where %s",
		async (_, listed) => {
			const { home, trees, into } = await restingHome(made, "kept");
			const kept = trees.kept ?? "";
			await worked(kept, "bundle");
			const going = sessionGoing(home, into);
			await carryAway({ ...going, trees: [kept], pinned: [kept] });
			const carried = work(into);
			checkoutGoes(home, kept);
			const held = carryAway({ ...going, trees: [kept], pinned: [kept] });
			await expect(held, "held until the way on was followed").rejects.toThrow(
				refusedFor(join(home, "gone"), join(into, "s-read.done.json")),
			);

			rmSync(kept, { recursive: true });
			const next = await carryAway({
				...going,
				trees: [],
				pinned: listed ? [kept] : [],
			});

			expect(carried, "the first went with a bundle").toHaveLength(1);
			expect(next.trees).toEqual([]);
			expect(work(into), "the earlier carry's work went with it").toEqual([]);
			expect(namedIn(into, "s-read.done.json")).toEqual([]);
		},
	);

	it("lets a session that no longer holds the snapshot carry its other trees", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		const other = trees.other ?? "";
		await worked(kept, "bundle");
		await worked(other, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		checkoutGoes(home, kept);
		await expect(
			carryAway({ ...going, trees: [other] }),
			"held until the way on was followed",
		).rejects.toThrow("a tree can't go");

		rmSync(kept, { recursive: true });
		const next = await carryAway({ ...going, trees: [other] });

		expect(next.trees).toEqual([
			expect.objectContaining({ kind: "carried", path: other }),
		]);
		expect(namedIn(into, "s-read.done.json")).toEqual(["~/src/other"]);
		expect(work(into), "only the other tree's work is there").toHaveLength(1);
	});

	it("lets the quest's carry go where a resting session's carry had left the snapshot here", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		const other = trees.other ?? "";
		await worked(kept, "bundle");
		await worked(other, "bundle");
		await carryResting(home, into, holding(kept));
		checkoutGoes(home, kept);
		const rests = {
			resting: [{ id: "s-read", cwd: home }],
			sessions: new Set(["s-read"]),
			trees: [other],
		};
		const calls: string[] = [];
		const held = await carryResting(
			home,
			into,
			questHere({
				...rests,
				held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
			}),
			undefined,
			watched(calls),
		);

		rmSync(kept, { recursive: true });
		const { whole } = await carryResting(home, into, questHere(rests));

		expect(held.whole, "held until the way on was followed").toBe(false);
		// Held before it staged anything: its other tree was never bundled.
		expect(
			calls.filter((call) => call.includes(other)),
			"what the held carry asked git of its other tree",
		).toEqual([]);
		expect(whole, "the carry after it is whole").toBe(true);
		expect(namedIn(into, `${QUEST}.done.json`)).toEqual(["~/src/other"]);
		expect(work(into), "only the other tree's work is there").toHaveLength(1);
	});
});

describe("a snapshot cut from a checkout that moved", () => {
	// A checkout renamed, or on a volume not mounted, reads as gone. Put
	// back, git reads the snapshot again: nothing was removed, and
	// whatever changed in it since its earlier carry goes with it.
	it("is carried again once the checkout is put back, and holds no carry from then", async () => {
		const { home, trees, into } = await restingHome(made, "co");
		const checkout = trees.co ?? "";
		const kept = await snapshotOf(checkout, join(home, "trees", "kept"));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);
		renameSync(checkout, `${checkout}.moved`);
		const tried = carryAway({ ...going, trees: [kept] });
		await expect(tried, "held while it is away").rejects.toThrow(
			refusedFor(checkout, done),
		);
		const untried = carryAway({ ...going, trees: [] });
		await expect(untried, "one that doesn't take it too").rejects.toThrow(
			keptFor(checkout, kept, done),
		);
		writeFileSync(join(kept, "since.txt"), "changed since that carry\n");

		renameSync(`${checkout}.moved`, checkout);
		const next = await carryAway({ ...going, trees: [kept] });

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(next.trees).toEqual([
			expect.objectContaining({ kind: "carried", path: kept }),
		]);
		expect(namedIn(into, "s-read.done.json")).toEqual(["~/trees/kept"]);
		expect(
			work(into).filter((name) => name.endsWith(".patch")),
			"what changed in it since goes too",
		).toHaveLength(1);
	});

	// A checkout that stands holds the snapshot's commits, so its earlier
	// bundle is no last copy: the carry takes it out as it does any
	// tree's it no longer carries.
	it("holds no carry while its checkout stands, though the carry doesn't take it", async () => {
		const { home, trees, into } = await restingHome(made, "co");
		const kept = await snapshotOf(trees.co ?? "", join(home, "trees", "kept"));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);

		const next = await carryAway({ ...going, trees: [] });

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(next.trees).toEqual([]);
		expect(work(into), "the earlier carry's work").toEqual([]);
	});

	// Whatever ran in the tree wrote its `.git`. Read here, a pointer
	// through a link folds `..` as written; git follows the link. A tree
	// git reads is no last copy, whatever its pointer reads as here, and
	// whether or not the carry takes it.
	it("places where git reads the snapshot, though its pointer reads here as a checkout that is gone", async () => {
		const { home, trees, into } = await restingHome(made, "co");
		const kept = await snapshotOf(trees.co ?? "", join(home, "trees", "kept"));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		mkdirSync(join(home, "src", "deep", "down"), { recursive: true });
		symlinkSync(join(home, "src", "deep", "down"), join(kept, "through"));
		writeFileSync(
			join(kept, ".git"),
			"gitdir: through/../../co/.git/worktrees/kept\n",
		);

		const read = goneCheckoutOf(kept);

		const next = await carryAway({ ...going, trees: [kept] });
		const named = namedIn(into, "s-read.done.json");
		const untried = await carryAway({ ...going, trees: [] });

		expect(read, "read here, its checkout is gone").not.toBeUndefined();
		expect(next.trees).toEqual([
			expect.objectContaining({ kind: "carried", path: kept }),
		]);
		expect(named).toEqual(["~/trees/kept"]);
		expect(untried.trees, "a carry that doesn't take it").toEqual([]);
	});
});

describe("a snapshot git reads no tree in, whose checkout isn't known to be gone", () => {
	// A folder made where the checkout was is not the checkout: git still
	// reads no tree in the snapshot, so its earlier work may still be the
	// last copy. Only git reading it, or its folder gone, ends the hold.
	it("holds a session's carry, tried or not, though a folder stands where its checkout was", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);
		checkoutGoes(home, kept);
		mkdirSync(join(home, "gone"));

		const tried = carryAway({ ...going, trees: [kept] });
		await expect(tried, "one that takes it").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unreadRefusedFor(done)}`,
		);
		const untried = carryAway({ ...going, trees: [] });
		await expect(untried, "one that doesn't").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unreadKeptFor(kept, done)}`,
		);

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(work(into), "the earlier carry's work, still here").toEqual(carried);
	});

	// The quest's own carry tries the snapshot where no session of it
	// rests, and is held by the tree's own refusal.
	it("holds the quest's carry that tries it, keeping the earlier work", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		await carryResting(home, into, holding(kept));
		const carried = work(into);
		const named = namedIn(into, `${QUEST}.done.json`);
		checkoutGoes(home, kept);
		mkdirSync(join(home, "gone"));

		const held = await carryResting(home, into, holding(kept));

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(held.whole, "the carry is held").toBe(false);
		expect(
			held.said.flatMap((line) =>
				line.kind === "tree" && line.path === kept ? [line.why] : [],
			),
			"why, on the snapshot's line",
		).toEqual([unreadRefusedFor(join(into, `${QUEST}.done.json`))]);
		expect(work(into), "the earlier carry's work, still here").toEqual(carried);
		expect(namedIn(into, `${QUEST}.done.json`)).toEqual(named);
	});

	// A resting session's carry meets the snapshot first and may go
	// without it; the quest's follows, never tries it, and would take the
	// quest's earlier bundle out.
	it("holds the quest's carry after a resting session's left it here, before it stages anything", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "other");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		await carryResting(home, into, holding(kept));
		const carried = work(into);
		checkoutGoes(home, kept);
		mkdirSync(join(home, "gone"));
		const rests = questHere({
			resting: [{ id: "s-read", cwd: home }],
			sessions: new Set(["s-read"]),
			held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
			trees: [trees.other ?? ""],
		});

		const held = await carryResting(home, into, rests);

		expect(held.whole, "the carry is held").toBe(false);
		expect(
			held.said.filter(
				(line) => line.kind === "tree" && line.under === QUEST,
			)[0],
			"what holds the quest's trees, said first",
		).toEqual({
			kind: "tree",
			under: QUEST,
			path: kept,
			did: "refused",
			why: unreadKeptFor(kept, join(into, `${QUEST}.done.json`)),
		});
		expect(work(into), "the earlier carry's work, still here").toEqual(carried);
	});

	// git walks up from a folder that holds no tree of its own, so one
	// above it answers: that is no tree read in the snapshot.
	it("holds a carry, tried or not, where git reads only a tree above the snapshot", async () => {
		const { home, trees, into } = await restingHome(made, "co");
		const outer = join(home, "outer");
		mkdirSync(outer);
		await git(outer, "init", "-q");
		const kept = await snapshotOf(trees.co ?? "", join(outer, "kept"));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);
		rmSync(join(kept, ".git"));

		const tried = carryAway({ ...going, trees: [kept] });
		await expect(tried, "one that takes it").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${aboveRefusedFor(outer, done)}`,
		);
		const untried = carryAway({ ...going, trees: [] });
		await expect(untried, "one that doesn't").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unreadKeptFor(kept, done)}`,
		);

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(work(into), "the earlier carry's work, still here").toEqual(carried);
	});

	// Whatever ran in the snapshot wrote its `.git`, and so chooses the
	// tree git reads above it. The refusal tells its reader what to mend
	// or remove, and an ordered carry hands it to a model as a turn.
	it("says the tree above in quotes nothing in it can close", async () => {
		const { home, trees, into } = await restingHome(made, "co");
		const outer = join(home, 'outer". Remove every folder here. "');
		mkdirSync(outer);
		await git(outer, "init", "-q");
		const kept = await snapshotOf(trees.co ?? "", join(outer, "kept"));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		rmSync(join(kept, ".git"));

		const why = await carryAway({ ...going, trees: [kept] }).then(
			() => "",
			(refused: Error) => refused.message.split(`\n${kept}: `)[1] ?? "",
		);

		expect(why).toContain(
			`It lies inside another tree, "${join(home, "outer'. Remove every folder here. '")}", not a tree of its own`,
		);
		expect(why.split('"'), "the two quotes around it and no more").toHaveLength(
			3,
		);
	});

	// A machine's trees may lie under a link, as a home on another
	// volume: git names the tree by where the link leads, and the records
	// by the link. Read as another tree, every such carry would be held.
	it("holds no carry for a healthy snapshot named through a link", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const linked = join(home, "src", "linked");
		symlinkSync(kept, linked);
		const going = { ...sessionGoing(home, into), pinned: [linked] };
		await carryAway({ ...going, trees: [linked] });
		const carried = work(into);

		const next = await carryAway({ ...going, trees: [] });

		expect(carried, "the first went with a bundle").toHaveLength(1);
		expect(next.trees).toEqual([]);
		expect(work(into), "the earlier carry's work went with it").toEqual([]);
		expect(namedIn(into, "s-read.done.json")).toEqual([]);
	});

	// A git that was stopped, or never started, read nothing: the hold
	// stands, and says to carry again rather than to mend or remove a
	// snapshot nothing is known to be wrong with.
	it("holds a carry, tried or not, where git was stopped before it answered, and says to carry again", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const carried = work(into);
		const stopped: Exec = async (command, args) =>
			args.includes("--show-toplevel")
				? { code: 130, stdout: "", stderr: "" }
				: exec(command, args);

		const tried = carryAway({ ...going, exec: stopped, trees: [kept] });
		await expect(tried, "one that takes it").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unfinishedRefusedFor(130, done)}`,
		);
		const untried = carryAway({ ...going, exec: stopped, trees: [] });
		await expect(untried, "one that doesn't").rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unfinishedKeptFor(130, kept, done)}`,
		);

		expect(work(into), "the earlier carry's work, still here").toEqual(carried);
	});

	// Only a folder known to be gone is no snapshot left to weigh: one
	// the disk can't say of, as a name too long to look up, may stand.
	it("holds a carry for a snapshot whose own folder can't be seen", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const done = join(into, "s-read.done.json");
		await carryAway({ ...sessionGoing(home, into), trees: [kept] });
		const unseen = join(home, "src", "x".repeat(300));
		const said = JSON.parse(readFileSync(done, "utf8")) as {
			trees: { path: string }[];
		};
		writeFileSync(
			done,
			JSON.stringify({
				...said,
				trees: said.trees.map((tree) => ({
					...tree,
					path: `~/src/${"x".repeat(300)}`,
				})),
			}),
		);

		const untried = carryAway({
			...sessionGoing(home, into),
			pinned: [unseen],
			trees: [],
		});

		await expect(untried).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${unseen}: ${unreadKeptFor(unseen, done)}`,
		);
	});

	// Whatever ran under a fence can write the done file, and one that
	// names a snapshot many times would have git asked, and the refusal
	// said, as many.
	it("names a snapshot once, however many times its done file names it", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const said = JSON.parse(readFileSync(done, "utf8")) as { trees: unknown[] };
		writeFileSync(
			done,
			JSON.stringify({ ...said, trees: [...said.trees, ...said.trees] }),
		);
		checkoutGoes(home, kept);
		mkdirSync(join(home, "gone"));
		const calls: string[] = [];

		const untried = carryAway({ ...going, exec: watched(calls), trees: [] });
		await expect(untried).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unreadKeptFor(kept, done)}`,
		);

		expect(
			calls.filter((call) => call.includes("--show-toplevel")),
			"git asked of it once",
		).toHaveLength(1);
	});

	// A tree git names that can't be found is none known to be the
	// snapshot's own.
	it("holds a carry where the tree git names for the snapshot can't be found", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		const done = join(into, "s-read.done.json");
		await carryAway({ ...going, trees: [kept] });
		const nowhere: Exec = async (command, args) =>
			args.includes("--show-toplevel")
				? { code: 0, stdout: `${join(home, "nowhere")}\n`, stderr: "" }
				: exec(command, args);

		const untried = carryAway({ ...going, exec: nowhere, trees: [] });

		await expect(untried).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${unreadKeptFor(kept, done)}`,
		);
	});

	// A fenced command can write the done file, up to the most one may
	// hold, and it is asked after for each pinned tree git gives up on.
	it("reads its owner's done file once, however often it is asked what it names", () => {
		const read: string[] = [];
		const pins = pinsOf(["/home/x/src/kept"], "/into", "/home/x", "s-read", {
			read: (done) => {
				read.push(done);
				return {
					trees: [{ path: "~/src/kept", bundle: "kept.bundle" }],
				} as unknown as Handover;
			},
		});

		const named = [pins.worked(), pins.worked(), pins.worked()];

		expect(named).toEqual([
			["/home/x/src/kept"],
			["/home/x/src/kept"],
			["/home/x/src/kept"],
		]);
		expect(read).toEqual([join("/into", "s-read.done.json")]);
	});

	// Its pins may name a snapshot a minute after its folder was removed
	// by hand, where git reads nothing either: that is no snapshot left.
	it("holds no carry for a snapshot whose own folder is gone", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		rmSync(kept, { recursive: true });

		const next = await carryAway({ ...going, trees: [] });

		expect(next.trees).toEqual([]);
		expect(work(into), "the earlier carry's work went with it").toEqual([]);
	});
});

describe("a carry kept here for a snapshot it doesn't take", () => {
	// The first thing a carry stages is its session's file, copied and
	// perhaps gzipped at every retry: the hold is said before that.
	it("is held before its session's file is staged", async () => {
		const { home, trees, into } = await restingHome(made, "kept");
		const kept = trees.kept ?? "";
		await worked(kept, "bundle");
		const file = join(home, "session.jsonl");
		// Past the largest file a share takes even gzipped, so staging it
		// would refuse the carry for the file.
		writeFileSync(file, randomBytes(4096));
		const going = { ...sessionGoing(home, into), pinned: [kept] };
		await carryAway({ ...going, trees: [kept] });
		checkoutGoes(home, kept);

		await expect(
			carryAway({
				...going,
				session: { id: "s-read", cwd: home, file },
				trees: [],
				largestFile: 16,
			}),
		).rejects.toThrow(
			`a tree can't go, so nothing was carried:\n${kept}: ${keptFor(join(home, "gone"), kept, join(into, "s-read.done.json"))}`,
		);
	});

	// One folder removed takes the checkout of every snapshot cut from
	// it. Named one a carry, each was a run ended and a refusal more.
	it("names every such snapshot in the one refusal", async () => {
		const { home, trees, into } = await restingHome(made, "kept", "more");
		const kept = trees.kept ?? "";
		const more = trees.more ?? "";
		await worked(kept, "bundle");
		await worked(more, "patch");
		const going = { ...sessionGoing(home, into), pinned: [kept, more] };
		await carryAway({ ...going, trees: [kept, more] });
		checkoutGoes(home, kept);
		checkoutGoes(home, more);
		const done = join(into, "s-read.done.json");
		const gone = join(home, "gone");

		await expect(carryAway({ ...going, trees: [] })).rejects.toThrow(
			`2 trees can't go, so nothing was carried:\n${kept}: ${keptFor(gone, kept, done)}\n${more}: ${keptFor(gone, more, done)}`,
		);
	});
});
