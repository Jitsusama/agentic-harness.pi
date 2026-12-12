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
function counted(until?: number) {
	return countQuestScratch({ root, statuses: STATUSES, now: NOW, until });
}

describe("countQuestScratch", () => {
	it("counts none where there is no folder of scratch folders", async () => {
		const count = await countQuestScratch({
			root: join(root, "never-made"),
			statuses: STATUSES,
		});

		expect(count).toEqual({
			finished: NONE,
			underWay: NONE,
			questless: NONE,
			unknown: NONE,
			odd: 0,
			unread: 0,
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

		const count = await countQuestScratch({
			root,
			statuses: undefined,
			now: NOW,
		});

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

		const count = await counted();

		expect(count.odd).toBe(4);
		expect(count.finished.folders).toBe(1);
		expect(count.questless).toEqual(NONE);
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

	it("counts one holding a git folder, in it or within three folders below", async () => {
		const atTop = await scratch(DONE);
		await mkdir(join(atTop, "clone", ".git"), { recursive: true });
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

		expect(count.finished.checkouts, "one folder down, and three").toBe(2);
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

		expect(count.finished.checkouts).toBe(0);
	});

	it("says which it did not look through, and finds one near the top first", async () => {
		const wide = await scratch(DONE);
		const found = await scratch(LIVE);
		const below = await scratch(GONE);
		for (let at = 0; at < 30; at += 1) {
			await mkdir(join(wide, `made-${at}`));
			await mkdir(join(found, "made", `made-${at}`), { recursive: true });
			await mkdir(join(below, "made", `made-${at}`), { recursive: true });
		}
		await mkdir(join(found, "zz-clone", ".git"), { recursive: true });
		await mkdir(join(below, "zz", "clone", ".git"), { recursive: true });

		const count = await countQuestScratch({
			root,
			statuses: STATUSES,
			now: NOW,
			listing: 20,
		});

		expect(count.finished, "past the bound, and one below it").toEqual({
			...NONE,
			folders: 2,
			cut: 2,
		});
		expect(count.underWay, "one a folder down, beside thirty").toEqual({
			...NONE,
			folders: 1,
			checkouts: 1,
		});
		expect((await counted()).finished.cut, "at the bound it ships with").toBe(
			0,
		);
	});

	it("counts as unread what it reached too late or could not list", async () => {
		await scratch(DONE);
		await scratch(LIVE);

		const late = await counted(0);

		expect(late.unread).toBe(2);
		expect(late.finished).toEqual(NONE);
		expect(late.underWay).toEqual(NONE);

		await chmod(join(root, DONE), 0o000);
		const shut = await counted();
		await chmod(join(root, DONE), 0o700);

		expect(shut.unread).toBe(1);
		expect(shut.underWay.folders).toBe(1);

		await chmod(root, 0o000);
		const whole = await counted();

		expect(whole.unread).toBe(1);
		expect(whole.underWay).toEqual(NONE);
	});
});

describe("questScratchLine", () => {
	it("says every tally, the folders not looked through only where there are some", () => {
		expect(
			questScratchLine({
				finished: { folders: 5, quietWeek: 4, checkouts: 2, cut: 1 },
				underWay: { folders: 3, quietWeek: 0, checkouts: 1, cut: 0 },
				questless: { folders: 2, quietWeek: 2, checkouts: 0, cut: 0 },
				unknown: NONE,
				odd: 1,
				unread: 6,
			}),
		).toBe(
			"quests' scratch folders, counted and not weighed: 10; of a quest concluded or retired 5 (4 a week quiet, 2 holding a checkout, 1 not looked through); of a quest under way 3 (0 a week quiet, 1 holding a checkout); of no quest read 2 (2 a week quiet, 0 holding a checkout); quests unread 0 (0 a week quiet, 0 holding a checkout); no quest's folder 1; unread 6",
		);
	});
});
