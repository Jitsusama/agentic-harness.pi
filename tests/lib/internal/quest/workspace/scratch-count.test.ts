/** Quests' scratch folders are counted by what is known of each one's quest. */
import {
	chmod,
	mkdir,
	mkdtemp,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	countQuestScratch,
	questScratchLine,
} from "../../../../../lib/internal/quest/workspace/scratch-count.ts";

const DONE = "QEST-20261101-AAAAAA";
const GONE = "QEST-20261102-BBBBBB";
const LIVE = "QEST-20261103-CCCCCC";
const LOST = "QEST-20261104-DDDDDD";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 12, 10);
const NONE = { folders: 0, quietWeek: 0, checkouts: 0, cut: 0 };
const STATUSES = new Map([
	[DONE, "concluded"],
	[GONE, "retired"],
	[LIVE, "active"],
]);

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "scratch-count-"));
});
afterEach(async () => {
	await chmod(root, 0o700);
	await rm(root, { recursive: true, force: true });
});

/** Date a path `days` before the moment the cases count at. */
async function dated(path: string, days: number): Promise<void> {
	const at = new Date(NOW - days * DAY);
	await utimes(path, at, at);
}

/** A quest's scratch folder, it and its one file last written `days` ago. */
async function scratch(id: string, days = 0): Promise<string> {
	const folder = join(root, id);
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, "notes.txt"), "raw");
	await dated(join(folder, "notes.txt"), days);
	await dated(folder, days);
	return folder;
}

/** Count under `root` at the cases' moment. */
function counted(more: Partial<Parameters<typeof countQuestScratch>[0]> = {}) {
	return countQuestScratch({ root, statuses: STATUSES, now: NOW, ...more });
}

/** A clock that reads one more at each asking, from 1. */
function stepping(): () => number {
	let read = 0;
	return () => {
		read += 1;
		return read;
	};
}

describe("countQuestScratch", () => {
	it("counts none where there is no folder of scratch folders, and says there is none", async () => {
		const count = await countQuestScratch({
			root: join(root, "never-made"),
			statuses: STATUSES,
		});

		expect(count).toEqual({
			root: join(root, "never-made"),
			rootUnread: "absent",
			finished: NONE,
			underWay: NONE,
			questless: NONE,
			unknown: NONE,
			odd: 0,
			unlisted: 0,
			late: 0,
		});
	});

	it("counts each folder under what its quest's status says", async () => {
		await scratch(DONE);
		await scratch(GONE);
		await scratch(LIVE);
		await scratch(LOST);

		const count = await counted();

		expect(count.finished.folders, "concluded or retired").toBe(2);
		expect(count.underWay.folders, "under way").toBe(1);
		expect(count.questless.folders, "of no quest read").toBe(1);
		expect(count.unknown.folders, "unknown").toBe(0);
	});

	it("calls none finished or questless where no quests could be read", async () => {
		await scratch(DONE);
		await scratch(LOST);

		const count = await counted({ statuses: undefined });

		expect(count.unknown.folders).toBe(2);
		expect(count.finished).toEqual(NONE);
		expect(count.questless).toEqual(NONE);
	});

	it("counts an entry that is no folder named as a quest apart, and under nothing", async () => {
		await scratch(DONE);
		await writeFile(join(root, "QEST-20261105-EEEEEE"), "a file");
		await mkdir(join(root, "not-a-quest"));
		await symlink(join(root, DONE), join(root, "QEST-20261106-FFFFFF"));
		await mkdir(join(root, "QEST-20261107-GGGGGG-old"));
		await mkdir(join(root, "qest-20261108-hhhhhh"));

		const count = await counted();

		expect(count.odd).toBe(5);
		expect(count.finished.folders).toBe(1);
		expect(count.questless).toEqual(NONE);
	});

	it("counts nowhere what the machine keeps beside them, named with a dot", async () => {
		await scratch(DONE);
		await mkdir(join(root, ".carrying"));
		await mkdir(join(root, ".above"));
		await writeFile(join(root, ".stamp"), "x");

		const count = await counted();

		expect(count.odd).toBe(0);
		expect(count.finished.folders).toBe(1);
	});

	it("counts as a week quiet only one nothing at its top was written in for over seven days", async () => {
		await scratch(DONE, 8);
		await scratch(GONE, 7);
		const lately = await scratch(LIVE, 30);
		await writeFile(join(lately, "today.log"), "x");
		await dated(join(lately, "today.log"), 1);
		await dated(lately, 30);
		const itself = await scratch(LOST, 30);
		await dated(itself, 2);

		const count = await counted();

		expect(count.finished, "eight days, and seven to the hour").toEqual({
			...NONE,
			folders: 2,
			quietWeek: 1,
		});
		expect(count.underWay.quietWeek, "an entry written yesterday").toBe(0);
		expect(count.questless.quietWeek, "its own date two days old").toBe(0);
	});

	it("calls none quiet whose top holds more than it dates, or whose dating the time ended", async () => {
		const full = await scratch(DONE, 30);
		for (let at = 0; at < 2001; at += 1) {
			await writeFile(join(full, `made-${at}`), "");
		}
		await dated(full, 30);
		const slow = await scratch(LIVE, 30);
		for (let at = 0; at < 450; at += 1) {
			await writeFile(join(slow, `made-${at}`), "");
			await dated(join(slow, `made-${at}`), 30);
		}
		await dated(slow, 30);

		const count = await counted();

		expect(count.finished.quietWeek, "2002 entries at its top").toBe(0);
		expect(count.underWay.quietWeek, "451 entries, all dated").toBe(1);

		// Read at each quest's folder, then after each two hundred dates:
		// the third reading comes within the second folder's dating.
		const cutShort = await counted({ clock: stepping(), until: 3 });

		expect(cutShort.underWay, "its dating stopped").toEqual({
			...NONE,
			folders: 1,
		});
	});

	it("counts one holding a git folder, in it or within three folders below", async () => {
		const atTop = await scratch(DONE);
		await mkdir(join(atTop, ".git"));
		const deep = await scratch(GONE);
		await mkdir(join(deep, "tmp", "made", "clone", ".git"), {
			recursive: true,
		});
		const linked = await scratch(LIVE);
		await mkdir(join(linked, "tree"));
		await writeFile(join(linked, "tree", ".git"), "gitdir: /elsewhere");
		const deeper = await scratch(LOST);
		await writeFile(join(deeper, ".gitignore"), "made/");
		await mkdir(join(deeper, ".github"));
		await mkdir(join(deeper, "a", "b", "c", "d", ".git"), { recursive: true });

		const count = await counted();

		expect(count.finished.checkouts, "at its own top, and three down").toBe(2);
		expect(count.underWay.checkouts, "a tree's file of that name").toBe(1);
		expect(count.questless, "four folders down, and names like it").toEqual({
			...NONE,
			folders: 1,
		});
	});

	it("follows no link in looking for one", async () => {
		const outside = join(root, "not-a-quest");
		await mkdir(join(outside, ".git"), { recursive: true });
		const folder = await scratch(DONE);
		await symlink(outside, join(folder, "linked"));

		const count = await counted();

		expect(count.finished).toEqual({ ...NONE, folders: 1 });
	});

	it.skipIf(process.getuid?.() === 0)(
		"calls one not looked through where a folder within it would not list",
		async () => {
			const folder = await scratch(DONE);
			await mkdir(join(folder, "made", "shut"), { recursive: true });
			await chmod(join(folder, "made", "shut"), 0o000);
			const found = await scratch(LIVE);
			await mkdir(join(found, "shut"));
			await chmod(join(found, "shut"), 0o000);
			await mkdir(join(found, "zz", ".git"), { recursive: true });

			const count = await counted();
			await chmod(join(folder, "made", "shut"), 0o700);
			await chmod(join(found, "shut"), 0o700);

			expect(count.finished, "what it holds isn't known").toEqual({
				...NONE,
				folders: 1,
				cut: 1,
			});
			expect(count.underWay, "one found beside it all the same").toEqual({
				...NONE,
				folders: 1,
				checkouts: 1,
			});
		},
	);

	it("says which it did not look through, and finds one near the top first whatever its name", async () => {
		const wide = await scratch(DONE);
		const found = await scratch(LIVE);
		const below = await scratch(GONE);
		const first = await scratch(LOST);
		for (let at = 0; at < 30; at += 1) {
			await mkdir(join(wide, `made-${at}`));
			await mkdir(join(found, "made", `made-${at}`), { recursive: true });
			await mkdir(join(below, "made", `made-${at}`), { recursive: true });
			await mkdir(join(first, "zz", `made-${at}`), { recursive: true });
		}
		await mkdir(join(found, "zz-clone", ".git"), { recursive: true });
		await mkdir(join(below, "zz", "clone", ".git"), { recursive: true });
		await mkdir(join(first, "aa-clone", ".git"), { recursive: true });

		const count = await counted({ listing: 20 });

		expect(count.finished, "past the bound, and one below it").toEqual({
			...NONE,
			folders: 2,
			cut: 2,
		});
		expect(count.underWay, "one a folder down, named after thirty").toEqual({
			...NONE,
			folders: 1,
			checkouts: 1,
		});
		expect(count.questless, "one a folder down, named before them").toEqual({
			...NONE,
			folders: 1,
			checkouts: 1,
		});
	});

	it("lists two thousand folders in one and no more, as it ships", async () => {
		const most = await scratch(DONE);
		const over = await scratch(GONE);
		for (let at = 0; at < 2000; at += 1) {
			await mkdir(join(most, `made-${at}`));
			await mkdir(join(over, `made-${at}`));
		}
		await mkdir(join(over, "one-more"));

		const count = await counted();

		expect(count.finished, "two thousand, and one over").toEqual({
			...NONE,
			folders: 2,
			cut: 1,
		});
	});

	it("stops looking through one the time ends in, and reaches none after it", async () => {
		const folder = await scratch(DONE);
		await mkdir(join(folder, "made", "more"), { recursive: true });
		await scratch(GONE);
		await scratch(LIVE);

		// Read at the first quest's folder, then before each folder
		// listed below its top: the second listing is past the time.
		const count = await counted({ clock: stepping(), until: 2 });

		expect(count.finished, "the one it was in").toEqual({
			...NONE,
			folders: 1,
			cut: 1,
		});
		expect(count.late, "the two after it").toBe(2);
		expect(count.unlisted).toBe(0);
		expect(count.underWay).toEqual(NONE);
	});

	it("reaches none where the time ended before it began", async () => {
		await scratch(DONE);
		await scratch(LIVE);

		const late = await counted({ until: 0 });

		expect(late.late).toBe(2);
		expect(late.unlisted).toBe(0);
		expect(late.finished).toEqual(NONE);
		expect(late.underWay).toEqual(NONE);
	});

	it.skipIf(process.getuid?.() === 0)(
		"counts apart a quest's folder that would not list, and says so of a root that won't",
		async () => {
			await scratch(DONE);
			await scratch(LIVE);
			await chmod(join(root, DONE), 0o000);

			const shut = await counted();
			await chmod(join(root, DONE), 0o700);

			expect(shut.unlisted).toBe(1);
			expect(shut.late).toBe(0);
			expect(shut.rootUnread).toBeUndefined();
			expect(shut.underWay.folders).toBe(1);

			await chmod(root, 0o000);
			const whole = await counted();

			expect(whole.rootUnread).toBe("unlistable");
			expect(whole.unlisted).toBe(0);
			expect(whole.underWay).toEqual(NONE);
		},
	);
});

describe("questScratchLine", () => {
	const tallies = {
		finished: { folders: 5, quietWeek: 4, checkouts: 2, cut: 1 },
		underWay: { folders: 3, quietWeek: 0, checkouts: 1, cut: 0 },
		questless: { folders: 2, quietWeek: 2, checkouts: 0, cut: 0 },
		unknown: NONE,
		odd: 1,
		unlisted: 2,
		late: 4,
	};

	it("names the root and says how many it counted of those that stand, every tally, and what it left out", () => {
		expect(questScratchLine({ root: "/kept/scratch", ...tallies })).toBe(
			"quests' scratch folders under /kept/scratch, counted and not weighed: 10 of 16; of a quest concluded or retired 5 (4 top a week quiet, 2 a checkout within three folders, 1 not looked through); of a quest under way 3 (0 top a week quiet, 1 a checkout within three folders); of no quest read 2 (2 top a week quiet, 0 a checkout within three folders); quests not read whole 0 (0 top a week quiet, 0 a checkout within three folders); not a quest's folder 1; would not list 2; not reached in time 4",
		);
	});

	it("says of a root that gave nothing why, and no count", () => {
		const nothing = {
			root: "/kept/scratch",
			finished: NONE,
			underWay: NONE,
			questless: NONE,
			unknown: NONE,
			odd: 0,
			unlisted: 0,
			late: 0,
		};

		expect(questScratchLine({ ...nothing, rootUnread: "absent" })).toBe(
			"quests' scratch folders under /kept/scratch: no such folder, so none stands there",
		);
		expect(questScratchLine({ ...nothing, rootUnread: "unlistable" })).toBe(
			"quests' scratch folders under /kept/scratch: that folder won't list, so none is counted and nothing is said of what stands there",
		);
	});
});
