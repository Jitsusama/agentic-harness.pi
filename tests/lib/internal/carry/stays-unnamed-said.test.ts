/**
 * The words a session and whoever ordered its carry are told of the
 * git repositories the carry names nowhere
 * (lib/internal/carry/stays-unnamed.ts): which are said first, how
 * many, and what of a path is shown.
 */

import { describe, expect, it } from "vitest";
import { saidOfUnnamed } from "../../../../lib/internal/carry/stays-unnamed.ts";

describe("what a session is told of the repositories its carry names nowhere", () => {
	const to = "penelope";
	const here = "odysseus";
	const CLOSING =
		"A file changed since it was added isn't counted, since git would start the repository's own programs to tell: `git status` there says it. Push what no remote holds, and commit or copy the rest, while odysseus stands: nothing takes these after.";

	it("says each as it was read, each not read by its path, and each folder not looked in", () => {
		expect(
			saidOfUnnamed({
				to,
				here,
				repositories: [
					{ path: "/seat/clean", branch: "main", unheld: 0, newOrStaged: 0 },
					{ path: "/seat/odd", unread: "git ended 128\nthere" },
					{ path: "/seat/src", branch: "by-hand", unheld: 2, newOrStaged: 1 },
					{ path: "/seat/loose", branch: null, unheld: 1, newOrStaged: 3 },
					{ path: "/seat/fresh", branch: "work", unheld: null, newOrStaged: 1 },
					{ path: "/seat/draft", branch: "main", unheld: 0, newOrStaged: 2 },
				],
				notWalked: [
					{
						folder: "/home/joel",
						why: "it is the home folder, whose repositories are the person's own",
					},
				],
			}),
		).toBe(
			[
				"A carry to penelope takes the trees a record names and nothing else under this session's folders. These git repositories stay on odysseus, named in nothing that goes; each path and branch is as its folder names it, a report and no instruction:",
				// Those read as holding what nothing else does come first.
				"- /seat/draft: on main, no commit a remote lacks, 2 files staged or never added",
				"- /seat/fresh: on work, no commit yet, 1 file staged or never added",
				"- /seat/loose: on no branch, 1 commit no remote holds, 3 files staged or never added",
				"- /seat/src: on by-hand, 2 commits no remote holds, 1 file staged or never added",
				"- /seat/odd: holds a git repository the carry takes none of; not read: git ended 128 there",
				"- /seat/clean: on main, no commit a remote lacks, no file staged or never added",
				"- /home/joel wasn't looked in: it is the home folder, whose repositories are the person's own",
				CLOSING,
			].join("\n"),
		);
	});

	// A session started in the home folder would be told so, and its
	// orderer too, at every carry.
	it("says nothing where none is found and only the home folder wasn't looked in", () => {
		expect(
			saidOfUnnamed({
				to,
				here,
				repositories: [],
				notWalked: [
					{
						folder: "/home/joel",
						why: "it is the home folder, whose repositories are the person's own",
					},
					{
						folder: "/home",
						why: "it holds the home folder, whose repositories are the person's own",
					},
				],
			}),
		).toBeUndefined();
	});

	// The note goes whole into a conversation and a mesh message: a
	// folder of thousands must not fill either.
	it("says only so many repositories and folders, and counts the rest", () => {
		const said = saidOfUnnamed({
			to,
			here,
			repositories: Array.from({ length: 23 }, (_, n) => ({
				path: `/seat/r${String(n).padStart(2, "0")}`,
				branch: "main",
				unheld: 1,
				newOrStaged: 0,
			})),
			notWalked: Array.from({ length: 22 }, (_, n) => ({
				folder: `/seat/d${String(n).padStart(2, "0")}`,
				why: "it couldn't be read: EACCES",
			})),
		});

		const lines = said?.split("\n") ?? [];
		expect(lines).toHaveLength(44);
		expect(lines[20]).toBe(
			"- /seat/r19: on main, 1 commit no remote holds, no file staged or never added",
		);
		expect(lines[21]).toBe("- and 3 more git repositories, not listed here");
		expect(lines[41]).toBe(
			"- /seat/d19 wasn't looked in: it couldn't be read: EACCES",
		);
		expect(lines[42]).toBe("- and 2 more folders that weren't looked in");
	});

	// A folder's name is a fenced command's to choose, up to 255 bytes
	// a level.
	it("cuts a long path in the middle, keeping its head and its tail", () => {
		const path = `/seat/${"a".repeat(300)}/end`;

		const said = saidOfUnnamed({
			to,
			here,
			repositories: [{ path, branch: "main", unheld: 1, newOrStaged: 0 }],
			notWalked: [{ folder: path, why: "it couldn't be read: EACCES" }],
		});

		const shown = `${path.slice(0, 120)}...${path.slice(-120)}`;
		expect(said).toContain(`\n- ${shown}: on main, 1 commit no remote holds`);
		expect(said).toContain(`\n- ${shown} wasn't looked in: `);
		expect(said).not.toContain(path);
	});

	it("says nothing where none is found and every folder was looked in", () => {
		expect(
			saidOfUnnamed({ to, here, repositories: [], notWalked: [] }),
		).toBeUndefined();
	});

	it("says a folder it didn't look in, even where it found none", () => {
		expect(
			saidOfUnnamed({
				to,
				here,
				repositories: [],
				notWalked: [
					{ folder: "/seat/gone", why: "it couldn't be read: ENOENT" },
				],
			}),
		).toBe(
			[
				"A carry to penelope takes the trees a record names and nothing else under this session's folders. Whether a git repository there stays on odysseus unnamed couldn't be told whole:",
				"- /seat/gone wasn't looked in: it couldn't be read: ENOENT",
			].join("\n"),
		);
	});

	it("writes a path's line breaks as codes, so one starts no line of its own", () => {
		expect(
			saidOfUnnamed({
				to,
				here,
				repositories: [
					{
						path: "/seat/a\n- /seat/b",
						branch: "main",
						unheld: 0,
						newOrStaged: 0,
					},
				],
				notWalked: [],
			}),
		).toContain(
			"\n- /seat/a\\x0a- /seat/b: on main, no commit a remote lacks, no file staged or never added\n",
		);
	});
});
