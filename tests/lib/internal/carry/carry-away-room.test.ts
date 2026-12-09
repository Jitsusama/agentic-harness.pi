/**
 * A carry away from a cloud room starts no program a tree's own
 * settings name (lib/internal/carry/carry-away.ts): a fenced command
 * there writes those settings, and the carry's git runs outside every
 * fence. Nor one a repository inside the tree names, nor as a carried
 * tree is let go there (settle.ts). Through real git and real
 * programs, each of which leaves a mark where it ran; the same carry
 * off a room shows the mark is one the program does leave.
 */

import { createHash } from "node:crypto";
import {
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { createGitRebaser } from "../../../../lib/core/work/index.ts";
import {
	carryAway,
	type TreeCarried,
} from "../../../../lib/internal/carry/carry-away.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import {
	type SettleLine,
	settle,
} from "../../../../lib/internal/carry/settle.ts";
import { staysHere } from "../../../../lib/internal/carry/stays-here.ts";
import { git } from "../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./support/arriving.ts";
import { snapshotOf } from "./support/last-copy.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere } from "./support/resting.ts";
import { fromHome, roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * A session's tree in a room's shared trees, with a commit no remote
 * has, a change and a file never added, and a program beside the room
 * that marks where it ran and then does `does`. `led` is where it lies
 * on the room's disk, which is how the room's work tool records it;
 * `tree` is the same folder as home's link reaches it, which is how a
 * carry spells it (lib/internal/carry/held-once.ts).
 */
async function treeOnRoom(does: string) {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const led = await cloneAt(origin, join(room.trees, "app", "src"));
	const tree = fromHome(room, led);
	await git(tree, "checkout", "-q", "-b", "topic");
	await commit(tree, "work.txt", "unpushed\n");
	writeFileSync(join(tree, "README.md"), "changed, never committed\n");
	writeFileSync(join(tree, "draft.txt"), "never added\n");
	const ran = folder(made, "ran");
	const mark = join(ran, "mark");
	const program = join(ran, "program.sh");
	writeFileSync(program, `#!/bin/sh\necho ran >> '${mark}'\n${does}\n`, {
		mode: 0o755,
	});
	const into = join(folder(made, "scratch"), QUEST, "handover", "room");
	/** Carries the tree away, from a room or from a machine that is none. */
	const carried = async (onRoom: boolean, through: Exec = exec) => {
		const away = await carryAway({
			exec: through,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: [led],
			...(onRoom ? { room } : {}),
		});
		return away.trees[0];
	};
	return { room, led, tree, program, mark, into, carried };
}

/** A repository made at `path`, with one commit. */
async function repositoryAt(path: string): Promise<void> {
	mkdirSync(path, { recursive: true });
	await git(path, "init", "-q");
	await git(path, "config", "user.email", "test@example.com");
	await git(path, "config", "user.name", "Test");
	await git(path, "config", "commit.gpgsign", "false");
	await commit(path, "inner.txt", "first\n");
}

/**
 * Has the repository at `inner` clean a file changed in it with
 * `program`: to the size it had, so git reads the file to tell.
 */
async function cleanedBy(inner: string, program: string): Promise<void> {
	await git(inner, "config", "filter.theirs.clean", program);
	writeFileSync(join(inner, ".gitattributes"), "* filter=theirs\n");
	writeFileSync(join(inner, "inner.txt"), "other\n");
}

/**
 * A repository inside `tree`, named in the tree's index, whose own
 * settings have `program` clean a file changed in it since.
 */
async function repositoryInside(tree: string, program: string): Promise<void> {
	const inner = join(tree, "inner");
	await repositoryAt(inner);
	await git(tree, "add", "inner");
	await git(tree, "commit", "-q", "-m", "name the repository inside");
	await cleanedBy(inner, program);
}

/**
 * A repository inside `tree` that was never added to it, whose own
 * settings have `program` print what changed in it, in a tree whose
 * settings have a diff print what changed in each repository inside.
 */
async function repositoryNeverAdded(
	tree: string,
	program: string,
): Promise<void> {
	const inner = join(tree, "inner");
	await repositoryAt(inner);
	await commit(inner, "inner.txt", "second\n");
	await git(inner, "config", "diff.external", program);
	await git(tree, "config", "diff.submodule", "diff");
}

/** Has `tree`'s index keep one folder closed, as a sparse index does. */
async function closedFolder(tree: string): Promise<void> {
	mkdirSync(join(tree, "closed"));
	await commit(tree, "closed/deep.txt", "kept closed\n");
	await git(tree, "sparse-checkout", "set", "--cone", "--sparse-index", "open");
}

/**
 * Has `tree`'s index keep one folder closed whose tree its objects
 * lack, its settings say no index is sparse, and a remote that
 * promises what is missing be reached by `program`: git reading that
 * index opens the folder, and fetches its tree to.
 */
async function closedFolderToFetch(
	tree: string,
	program: string,
): Promise<void> {
	await closedFolder(tree);
	const closed = await git(tree, "rev-parse", "HEAD:closed");
	rmSync(join(tree, ".git", "objects", closed.slice(0, 2), closed.slice(2)));
	await git(tree, "config", "remote.theirs.promisor", "true");
	await git(tree, "config", "remote.theirs.url", `ext::${program}`);
	await git(tree, "config", "protocol.ext.allow", "always");
	await git(tree, "config", "--worktree", "index.sparse", "false");
}

/**
 * Has the folder `tree`'s index keeps closed ({@link closedFolder})
 * named by a tree its objects lack, which names a repository inside
 * the folder; that repository stand there, `program` cleaning a file
 * changed in it; and the tree's settings say no index is sparse and
 * that a repository beside it promises what is missing, reached by
 * git's own transport, which no setting names. Git reading that index
 * opens the folder, fetches its tree and enters the repository.
 */
async function repositoryToFetch(tree: string, program: string): Promise<void> {
	const holds = folder(made, "holds");
	await repositoryAt(holds);
	await repositoryAt(join(holds, "closed", "inner"));
	await commit(holds, "closed/deep.txt", "kept closed\n");
	await git(holds, "add", "closed/inner");
	await git(holds, "commit", "-q", "-m", "name the repository inside");
	const was = await git(tree, "rev-parse", "HEAD:closed");
	const names = await git(holds, "rev-parse", "HEAD:closed");
	// A sandboxed command writes the index as bytes: the closed folder's
	// entry is given the other tree's name, and the file its sum again.
	const index = await git(
		tree,
		"rev-parse",
		"--path-format=absolute",
		"--git-path",
		"index",
	);
	const renamed = Buffer.from(
		readFileSync(index)
			.subarray(0, -20)
			.toString("latin1")
			.replaceAll(
				Buffer.from(was, "hex").toString("latin1"),
				Buffer.from(names, "hex").toString("latin1"),
			),
		"latin1",
	);
	writeFileSync(
		index,
		Buffer.concat([renamed, createHash("sha1").update(renamed).digest()]),
	);
	const inner = join(tree, "closed", "inner");
	cpSync(join(holds, "closed", "inner"), inner, { recursive: true });
	await cleanedBy(inner, program);
	await git(tree, "config", "remote.theirs.promisor", "true");
	await git(tree, "config", "remote.theirs.url", holds);
	await git(tree, "config", "--worktree", "index.sparse", "false");
}

/** What is laid in a carried tree for its letting go: before its carry, and since. */
interface Laid {
	readonly before: (tree: string) => Promise<void>;
	readonly since: (tree: string, program: string) => Promise<void>;
}

/** A repository in a closed folder, which git enters once it has fetched the folder's tree. */
const ENTERED_ONCE_FETCHED: Laid = {
	before: closedFolder,
	since: repositoryToFetch,
};

/**
 * What the changes a tree went with say, as the patch beside its done
 * file in `into`; nothing for a tree that went with none.
 */
function changesOf(into: string, went: TreeCarried | undefined): string {
	if (went?.kind !== "carried" || went.tree.patch === undefined) return "";
	return readFileSync(join(into, went.tree.patch), "utf8");
}

/**
 * A worktree in a room's shared trees that was carried away, whose
 * settings name a program for the setting `laid` since, or which has
 * what `laid` lays, let go: on a room, or on a machine that is none.
 */
async function letGoAfter(
	onRoom: boolean,
	laid: string | Laid = "core.fsmonitor",
) {
	const {
		room,
		tree: checkout,
		program,
		mark,
		into,
	} = await treeOnRoom("exit 1");
	const tree = join(room.trees, "app-cut");
	await git(checkout, "worktree", "add", "-q", "-b", "cut", tree);
	await commit(tree, "cut.txt", "unpushed\n");
	if (typeof laid !== "string") await laid.before(tree);
	await carryAway({
		exec,
		into,
		home: room.home,
		quest: QUEST,
		session: { id: SESSION, cwd: tree },
		trees: [tree],
		room,
	});
	if (typeof laid === "string") await git(checkout, "config", laid, program);
	else await laid.since(tree, program);
	const lines: SettleLine[] = [];
	await settle({
		exec,
		from: into,
		session: SESSION,
		home: room.home,
		runsHere: false,
		holderOf: async () => undefined,
		forget: () => undefined,
		say: (line) => lines.push(line),
		...(onRoom ? { room } : {}),
	});
	return { lines, ran: existsSync(mark) };
}

/** Each setting that names a program by a name the tree chooses, and what has git start it. */
const BY_NAME = [
	["a clean filter", "filter.theirs.clean", "* filter=theirs", "cat"],
	["a textconv driver", "diff.theirs.textconv", "* diff=theirs", 'cat "$1"'],
] as const;

describe("a carry away from a cloud room", () => {
	it("starts no filesystem monitor the tree's settings name, and carries the tree with its commit and its changes", async () => {
		const { tree, program, mark, into, carried } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);

		const went = await carried(true);

		expect(went).toMatchObject({
			kind: "carried",
			path: tree,
			tree: {
				branch: "topic",
				head: await git(tree, "rev-parse", "HEAD"),
				bundle: expect.stringMatching(/\.bundle$/u),
			},
		});
		const changes = changesOf(into, went);
		expect(changes, "the change never committed").toContain(
			"+changed, never committed",
		);
		expect(changes, "the file never added").toContain("+never added");
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// Which branch a tree is on is asked before anything is read of it,
	// and git starts no program to say: a tree on none is passed by as
	// on any machine, where refusing it held its session's whole carry.
	// A filter is named to a path here only by a line in the tree, so
	// none runs as the head is let go of its branch.
	it("passes by a tree on no branch whose settings name a program that can't be put aside", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("cat");
		await git(tree, "checkout", "-q", "--detach");
		await git(tree, "config", "filter.theirs.clean", program);

		const went = await carried(true);

		expect(went).toMatchObject({
			kind: "skipped",
			path: tree,
			why: expect.stringMatching(/^It is on no branch/u),
		});
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	it.each(BY_NAME)(
		"starts no program %s of the tree's names, and leaves the tree here saying which setting",
		async (_, setting, attribute, does) => {
			const { tree, program, mark, carried } = await treeOnRoom(does);
			await git(tree, "config", setting, program);
			writeFileSync(join(tree, ".gitattributes"), `${attribute}\n`);

			const went = await carried(true);

			expect(went).toMatchObject({ kind: "refused", path: tree });
			expect(went?.kind === "refused" ? went.why : "").toContain(
				`name a program for ${setting}`,
			);
			expect(existsSync(mark), "the program ran").toBe(false);
		},
	);

	// A fenced command can make a repository inside the tree, settings
	// and all, and name its folder in the tree's index: git starts in
	// each folder so named as it reads the tree.
	it("starts no program a repository inside the tree names, though the tree's index names its folder, and carries the tree's own changes", async () => {
		const { tree, program, mark, into, carried } = await treeOnRoom("cat");
		await repositoryInside(tree, program);

		const went = await carried(true);

		expect(went).toMatchObject({ kind: "carried", path: tree });
		const changes = changesOf(into, went);
		expect(changes, "the tree's own change").toContain(
			"+changed, never committed",
		);
		expect(changes, "the tree's own file").toContain("+never added");
		expect(changes, "what the repository inside holds").not.toContain("inner");
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// A fenced command writes a tree's `.git` file too. Git takes the
	// path in one as it is spelled, a space before it included, so a
	// reading that drops the space looks for the index in another
	// folder, finds none there, and names no repository to keep out of.
	it("starts no program a repository inside the tree names, where the tree's .git file spells its folder with a space before it", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("cat");
		renameSync(join(tree, ".git"), join(tree, " g"));
		writeFileSync(join(tree, ".git"), "gitdir:  g\n");
		await repositoryInside(tree, program);

		await carried(true);

		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// An add names a repository never added before in the index it
	// writes, starting nothing, and the diff that takes the changes
	// reads that index: told by the tree's settings to print what
	// changed inside, it starts a git there, which runs the program
	// that repository's settings name for a diff.
	it("starts no diff program a repository never added to the tree names, though the tree's settings have a diff print what changed inside one", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 0");
		await repositoryNeverAdded(tree, program);

		const went = await carried(true);

		expect(went).toMatchObject({ kind: "carried", path: tree });
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// Git reading an index opens each folder a sparse one keeps closed
	// where the settings say no index is sparse, and fetches a tree its
	// objects lack from the remote that promises it, by the transport
	// the settings name (run on git 2.56.1, 9 December). The look for
	// repositories inside reads the index with no setting put aside, so
	// it is told to fetch nothing, and an index it couldn't list whole
	// for that is one that couldn't be read.
	it("starts no transport the tree's settings name as its index is listed, where a closed folder's tree would be fetched", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 1");
		await closedFolderToFetch(tree, program);

		const went = await carried(true);

		expect(existsSync(mark), "the program ran").toBe(false);
		expect(went).toMatchObject({
			kind: "refused",
			path: tree,
			why: expect.stringContaining("index couldn't be read"),
		});
	});

	// A fenced command may write a setting while the carry reads the
	// tree, and each reader takes a git that failed for git's own no:
	// a tree whose head couldn't be told, or with no commits to bundle.
	it("leaves the tree here saying which setting, where one is written once its first git has run", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("cat");
		writeFileSync(join(tree, ".gitattributes"), "* filter=theirs\n");
		let written = false;
		const writing: Exec = async (command, args) => {
			const said = await exec(command, args);
			if (!written && args.includes("remote.origin.url")) {
				written = true;
				await git(tree, "config", "filter.theirs.clean", program);
			}
			return said;
		};

		const went = await carried(true, writing);

		expect(written, "the setting was written as the tree was read").toBe(true);
		expect(went).toMatchObject({ kind: "refused", path: tree });
		expect(went?.kind === "refused" ? went.why : "").toMatch(
			/name a program for filter\.theirs\.clean.+ So it wasn't read whole, nothing of it is carried, and it stays here\.$/u,
		);
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// A snapshot the carry doesn't take is asked only whether git reads
	// a tree in it, which starts nothing: refused for its settings, it
	// read as a last copy and held every carry of its session.
	it("isn't held for a snapshot it doesn't take whose settings name such a program", async () => {
		const { room, tree, program, mark, into } = await treeOnRoom("cat");
		const snapshot = await snapshotOf(tree, join(room.trees, "snapshot-kept"));
		const going = {
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: room.home },
			pinned: [snapshot],
			room,
		};
		const first = await carryAway({ ...going, trees: [snapshot] });
		await git(tree, "config", "filter.theirs.clean", program);

		const next = await carryAway({ ...going, trees: [] });

		expect(first.trees, "it went with work once").toMatchObject([
			{ kind: "carried", path: fromHome(room, snapshot) },
		]);
		expect(next.trees).toEqual([]);
		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// Before a carry, a room it would go to is asked of with the trees'
	// own git, their settings as they stand: which branch a tree is on,
	// and whether a rebase is halted in it. Neither reads the tree's
	// files, so git starts none of the programs its settings name.
	it("starts no program in the looks before it, which ask only where a tree's head stands", async () => {
		const { tree, program, mark } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);
		await git(tree, "config", "core.pager", program);
		await git(tree, "config", "core.editor", program);
		await git(tree, "config", "core.hooksPath", dirname(program));

		expect(await staysHere(exec, tree), "on a branch, it goes").toBe(false);
		expect(
			await createGitRebaser({ exec }).halted(tree),
			"no rebase is halted in it",
		).toBe(false);

		expect(existsSync(mark), "the program ran").toBe(false);
	});

	// The checkout a snapshot was cut from being gone is read from git
	// having given up there, which settings put aside mustn't hide.
	it("still leaves a snapshot whose checkout is gone where it is, as on any machine", async () => {
		const { room } = await treeOnRoom("exit 1");
		const snapshot = join(room.trees, "snapshot-local-gone");
		mkdirSync(snapshot);
		writeFileSync(
			join(snapshot, ".git"),
			`gitdir: ${join(room.trees, "gone", ".git", "worktrees", "snapshot-local-gone")}\n`,
		);

		const away = await carryAway({
			exec,
			into: join(folder(made, "scratch"), QUEST, "handover", "room"),
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: snapshot },
			trees: [snapshot],
			pinned: [snapshot],
			room,
		});

		expect(away.trees).toEqual([
			{
				kind: "skipped",
				path: fromHome(room, snapshot),
				why: expect.stringMatching(
					/^The work tool pinned it as a snapshot and the checkout it was cut from, ".+\/gone", is gone/u,
				),
			},
		]);
	});
});

// A quest's rest goes by two doors, a resting session's trees with
// its log and the quest's own under its id: each is the room's git.
describe("what is left of a quest carried away from a cloud room", () => {
	it.each([
		["a resting session's tree", true],
		["a tree of the quest's own", false],
	] as const)(
		"starts no filesystem monitor the settings of %s name",
		async (_, resting) => {
			const { room, led, tree, program, mark } = await treeOnRoom("exit 1");
			await git(tree, "config", "core.fsmonitor", program);
			const said: RestLine[] = [];

			await carryRest({
				exec,
				into: join(folder(made, "scratch"), QUEST, "handover", "room"),
				home: room.home,
				here: questHere(
					resting
						? {
								resting: [{ id: SESSION, cwd: led }],
								held: [{ path: led, sessions: [SESSION] }],
							}
						: { trees: [led] },
				),
				room,
				say: (line) => said.push(line),
				clock: { now: () => 0 },
				timed: () => undefined,
			});

			expect(said).toContainEqual(
				expect.objectContaining({ kind: "tree", path: tree, did: "carried" }),
			);
			expect(existsSync(mark), "the program ran").toBe(false);
		},
	);
});

// The session may be long gone when its old place is let go, and a
// fenced command there may have written the tree's settings since.
describe("a carried tree let go on a cloud room", () => {
	it("starts no filesystem monitor its settings name since, and is let go", async () => {
		const { lines, ran } = await letGoAfter(true);

		expect(lines).toContainEqual(
			expect.objectContaining({ kind: "tree", did: "let go" }),
		);
		expect(ran, "the program ran").toBe(false);
	});

	// What the tree is, and where its head stands, is asked with git
	// that starts no program, so a tree whose settings name one that
	// can't be put aside is kept in the words of the git that would
	// have taken its changes, which say which setting to unset.
	it("is kept saying which setting, where its settings name a program that can't be put aside since", async () => {
		const { lines, ran } = await letGoAfter(true, "filter.theirs.clean");

		expect(lines).toContainEqual(
			expect.objectContaining({
				kind: "tree",
				did: "kept",
				why: expect.stringContaining("name a program for filter.theirs.clean"),
			}),
		);
		expect(ran, "the program ran").toBe(false);
	});

	// A listing told to fetch nothing lists the rest of an index where
	// it can't read a closed folder's tree, and the git after it fetches
	// that tree by git's own transport and reads every name in it: so
	// such a listing counts as an index that couldn't be read.
	it("starts no program of a repository in a closed folder whose tree git fetches since, and is kept", async () => {
		const { lines, ran } = await letGoAfter(true, ENTERED_ONCE_FETCHED);

		expect(lines).toContainEqual(
			expect.objectContaining({ kind: "tree", did: "kept" }),
		);
		expect(ran, "the program ran").toBe(false);
	});
});

// What the cases above would miss without it: that each program is
// one git does start for a carry's commands where nothing is put aside.
describe("the same carry away from a machine that is no room", () => {
	it("starts the filesystem monitor the tree's settings name", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 1");
		await git(tree, "config", "core.fsmonitor", program);

		await carried(false);

		expect(existsSync(mark), "the program ran").toBe(true);
	});

	it("starts the program a repository inside the tree names, where the tree's index names its folder", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("cat");
		await repositoryInside(tree, program);

		await carried(false);

		expect(existsSync(mark), "the program ran").toBe(true);
	});

	it("starts the diff program a repository never added to the tree names, where the tree's settings have a diff print what changed inside one", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 0");
		await repositoryNeverAdded(tree, program);

		await carried(false);

		expect(existsSync(mark), "the program ran").toBe(true);
	});

	it("starts the transport the tree's settings name, where a closed folder's tree is fetched", async () => {
		const { tree, program, mark, carried } = await treeOnRoom("exit 1");
		await closedFolderToFetch(tree, program);

		await carried(false);

		expect(existsSync(mark), "the program ran").toBe(true);
	});

	it("starts the filesystem monitor a carried tree's settings name since, as the tree is let go", async () => {
		const { ran } = await letGoAfter(false);

		expect(ran, "the program ran").toBe(true);
	});

	it("starts the program of a repository in a closed folder whose tree git fetches since, as the tree is let go", async () => {
		const { ran } = await letGoAfter(false, ENTERED_ONCE_FETCHED);

		expect(ran, "the program ran").toBe(true);
	});

	it.each(BY_NAME)(
		"starts the program %s of the tree's names",
		async (_, setting, attribute, does) => {
			const { tree, program, mark, carried } = await treeOnRoom(does);
			await git(tree, "config", setting, program);
			writeFileSync(join(tree, ".gitattributes"), `${attribute}\n`);

			await carried(false);

			expect(existsSync(mark), "the program ran").toBe(true);
		},
	);
});
