/**
 * What an arrival says of the .pi code a carry brought to a tree. A
 * tree can arrive in a checkout pi already trusts, where code in its
 * .pi would run outside the fence at the next plain pi started there,
 * so each tree that came is read against its repository's trunk and
 * marked, and its line says what a plain pi there now leaves out. The
 * marking is the caller's; here it is a stand-in that keeps what it was
 * asked.
 */

import {
	appendFileSync,
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import type { Brought } from "../../../../lib/internal/fence/brought-code.ts";
import { git } from "../../../support/git-fixture.ts";
import { arrivals, QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import {
	arriveOn,
	carriedFrom,
	needing,
	PLACE,
	printOf,
	roomOf,
} from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

/** Writes `text` at `file` in `tree`, making its folders. */
function put(tree: string, file: string, text = "code\n"): void {
	mkdirSync(dirname(join(tree, file)), { recursive: true });
	writeFileSync(join(tree, file), text);
}

/** A session carried from a tree `shaped` wrote to before its last commit. */
function carriedWith(shaped: (tree: string) => Promise<void>) {
	return carried(undefined, {}, shaped);
}

/** A marking that keeps what it was asked, and answers `told`. */
function marking(told?: (brought: Brought) => Brought | undefined) {
	const asked: [string, Brought][] = [];
	return {
		asked,
		brought: (tree: string, brought: Brought) => {
			asked.push([tree, brought]);
			return told === undefined ? brought : told(brought);
		},
	};
}

/**
 * A session carried from a tree whose commits have git ignore its
 * `.pi/extensions`, arriving in the person's own checkout with changes
 * that write `hidden.ts` there, of `mode` and holding `text`. The
 * handover is a fenced session's to write, so its changes may name a
 * file git lists nowhere.
 */
async function carriedHidden(mode: "100644" | "120000", text: string) {
	const { origin, from } = await carriedWith(async (tree) => {
		put(tree, ".gitignore", ".pi/extensions\n");
		await git(tree, "add", "-A");
		await git(tree, "commit", "-q", "-m", "ignores its extensions");
	});
	const home = folder(made, "home");
	const checkout = await cloneAt(origin, join(home, "src", "app"));
	const patch = readdirSync(from).find((name) => name.endsWith(".patch"));
	writeFileSync(
		join(from, patch ?? "none"),
		[
			"diff --git a/.pi/extensions/hidden.ts b/.pi/extensions/hidden.ts",
			`new file mode ${mode}`,
			"--- /dev/null",
			"+++ b/.pi/extensions/hidden.ts",
			"@@ -0,0 +1 @@",
			`+${text}`,
			"\\ No newline at end of file",
			"",
		].join("\n"),
	);
	return { home, from, checkout };
}

const UNTIL_APPROVED =
	"so a plain pi started there loads none of the folder's own extensions, settings, skills or prompts until it is started with --approve.";

describe("an arrival of a tree whose carry brought .pi code", () => {
	it("marks the code its commits brought that its trunk doesn't hold, and says so on its line", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			put(tree, ".pi/skills/own/SKILL.md");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "home");
		const { asked, brought } = marking();

		const { whole, said } = await arriveAt(home, from, undefined, [], {
			brought,
		});

		expect(whole, "the session arrived").toBe(true);
		expect(asked).toEqual([
			[join(home, "src", "app"), { files: [".pi/extensions/x.ts"] }],
		]);
		expect(said[0]).toEqual({
			kind: "tree",
			path: join(home, "src", "app"),
			branch: "topic",
			did: "cloned",
			piCode: `The carry brought .pi code its repository's trunk doesn't hold (.pi/extensions/x.ts), ${UNTIL_APPROVED}`,
		});
	});

	it("marks the code its uncommitted changes brought, a file never added among them", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/mcp.json", "{}\n");
		});
		const home = folder(made, "home");
		const { asked, brought } = marking();

		await arriveAt(home, from, undefined, [], { brought });

		expect(asked).toEqual([
			[join(home, "src", "app"), { files: [".pi/mcp.json"] }],
		]);
	});

	it("says on its line why a tree marked whole is left out", async () => {
		const { from } = await carriedWith(async () => {});
		const { brought } = marking(() => ({ whole: "its trunk is unread" }));

		const { said } = await arriveAt(folder(made, "home"), from, undefined, [], {
			brought,
		});

		expect(said[0]).toMatchObject({
			did: "cloned",
			piCode: `The carry may have brought the code its .pi holds: its trunk is unread. So a plain pi started there loads none of the folder's own extensions, settings, skills or prompts until it is started with --approve.`,
		});
	});

	it("marks a tree refused once its checkout held the carried code, and says so beside why", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "home");
		// The person's own clean checkout, which pi may hold a yes for.
		await cloneAt(origin, join(home, "src", "app"));
		// The handover is a fenced session's to write: its changes no
		// longer apply, so the tree is refused after its checkout.
		const patch = readdirSync(from).find((name) => name.endsWith(".patch"));
		writeFileSync(join(from, patch ?? "none"), "no patch at all\n");
		const { asked, brought } = marking();

		const { whole, said } = await arriveAt(home, from, undefined, [], {
			brought,
		});

		expect(whole, "the arrival is whole").toBe(false);
		expect(
			existsSync(join(home, "src", "app", ".pi/extensions/x.ts")),
			"the carried extension stands in the checkout",
		).toBe(true);
		expect(asked).toEqual([
			[
				join(home, "src", "app"),
				{
					whole: expect.stringMatching(
						/^git couldn't read the changes the carry brought: .+/u,
					),
				},
			],
		]);
		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(/^Its changes didn't apply/u),
			piCode: expect.stringMatching(
				/^The carry may have brought the code its \.pi holds: git couldn't read the changes the carry brought: /u,
			),
		});
	});

	// git writes a checkout's files before it moves the head, so one that
	// ended partway holds carried files under the head it had.
	it("marks a checkout whose check-out of the carried head ended partway, for what it wrote", async () => {
		const { origin, from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		const checkout = await cloneAt(origin, join(home, "src", "app"));
		const partway: Exec = async (command, args) => {
			if (!args.includes("checkout")) return exec(command, args);
			put(checkout, ".pi/extensions/x.ts");
			return { code: 128, stdout: "", stderr: "fatal: the disk is full\n" };
		};
		const { asked, brought } = marking();

		const { said } = await arriveAt(
			home,
			from,
			undefined,
			[],
			{ brought },
			partway,
		);

		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(/^git couldn't check out topic/u),
		});
		expect(asked).toEqual([[checkout, { files: [".pi/extensions/x.ts"] }]]);
	});

	// The carried head may ignore its own extension, which the checkout
	// wrote all the same and no listing of the tree then shows.
	it("marks what the carried head holds where its check-out ended partway and git ignores what it wrote", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".gitignore", ".pi/extensions/hidden.ts\n");
			put(tree, ".pi/extensions/hidden.ts");
			await git(tree, "add", "-A", "-f");
			await git(tree, "commit", "-q", "-m", "hides an extension");
		});
		const home = folder(made, "home");
		const checkout = await cloneAt(origin, join(home, "src", "app"));
		const partway: Exec = async (command, args) => {
			if (!args.includes("checkout")) return exec(command, args);
			put(checkout, ".gitignore", ".pi/extensions/hidden.ts\n");
			put(checkout, ".pi/extensions/hidden.ts");
			return { code: 128, stdout: "", stderr: "fatal: the disk is full\n" };
		};
		const { asked, brought } = marking();

		const { said } = await arriveAt(
			home,
			from,
			undefined,
			[],
			{ brought },
			partway,
		);

		expect(said[0]).toMatchObject({ did: "refused" });
		expect(asked).toEqual([
			[checkout, { files: [".pi/extensions/hidden.ts"] }],
		]);
	});

	// A clone made from a twin names no trunk of origin's, and origin's
	// whole list is a long answer to wait on at each arrival.
	it("keeps the trunk origin names in a checkout that named none, so the next arrival asks origin nothing", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "home");
		const checkout = await cloneAt(origin, join(home, "src", "app"));
		await git(checkout, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		const asks: string[][] = [];
		const counting: Exec = (command, args) => {
			if (args.includes("ls-remote")) asks.push([...args]);
			return exec(command, args);
		};
		const { asked, brought } = marking();

		await arriveAt(home, from, undefined, [], { brought }, counting);
		const first = asks.length;
		await arriveAt(home, from, undefined, [], { brought }, counting);

		expect(
			await git(checkout, "symbolic-ref", "refs/remotes/origin/HEAD"),
		).toBe("refs/remotes/origin/main");
		expect(asks.length, "asks of origin at the second arrival").toBe(first);
		expect(asked.map(([, found]) => found)).toEqual([
			{ files: [".pi/extensions/x.ts"] },
			{ files: [".pi/extensions/x.ts"] },
		]);
	});

	it("marks no clone it made and took out again", async () => {
		const { from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		const patch = readdirSync(from).find((name) => name.endsWith(".patch"));
		writeFileSync(join(from, patch ?? "none"), "no patch at all\n");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(/^Its changes didn't apply/u),
		});
		expect(
			existsSync(join(home, "src", "app")),
			"the clone is still there",
		).toBe(false);
		expect(said[0]).not.toHaveProperty("piCode");
		expect(asked).toEqual([]);
	});

	// Nothing else ever stood in a tree the arrival made, so a file there
	// that git ignores is the carry's whatever its changes now name.
	it("marks a file git ignores in a tree it made, and none in a checkout that stood", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".gitignore", ".pi/extensions/hidden.ts\n");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "ignores an extension");
		});
		const cloning = folder(made, "home");
		const standing = folder(made, "home");
		const checkout = await cloneAt(origin, join(standing, "src", "app"));
		// Written once the tree stands, as changes swapped after they
		// applied would leave it: in the tree, and named by nothing.
		const hiding =
			(tree: string): Exec =>
			async (command, args) => {
				const ran = await exec(command, args);
				if (args.includes("apply")) put(tree, ".pi/extensions/hidden.ts");
				return ran;
			};
		const fresh = marking();
		const stood = marking();
		const again = marking();

		await arriveAt(
			cloning,
			from,
			undefined,
			[],
			{ brought: fresh.brought },
			hiding(join(cloning, "src", "app")),
		);
		await arriveAt(
			standing,
			from,
			undefined,
			[],
			{ brought: stood.brought },
			hiding(checkout),
		);
		// The tree it made stands by now, and the file with it.
		await arriveAt(cloning, from, undefined, [], { brought: again.brought });

		expect(fresh.asked, "a tree the arrival made").toEqual([
			[join(cloning, "src", "app"), { files: [".pi/extensions/hidden.ts"] }],
		]);
		expect(stood.asked, "a checkout that stood").toEqual([
			[checkout, { files: [] }],
		]);
		expect(again.asked, "the tree it made, found standing").toEqual([
			[join(cloning, "src", "app"), { files: [] }],
		]);
	});

	// A link can be led somewhere once the arrival is over, so a file
	// the changes wrote counts whatever it is now.
	it("marks a file its changes wrote that git ignores, though it is a link that leads nowhere", async () => {
		const { home, from, checkout } = await carriedHidden("120000", "nowhere");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({ did: "fetched" });
		expect(asked).toEqual([
			[checkout, { files: [".pi/extensions/hidden.ts"] }],
		]);
	});

	it("marks a file its changes wrote where the disk won't say whether it is still there", async () => {
		const { home, from, checkout } = await carriedHidden("100644", "code");
		const extensions = join(checkout, ".pi", "extensions");
		// Once its changes applied, the folder is a link that leads to
		// itself, which no path through it can be read past.
		const looping: Exec = async (command, args) => {
			const ran = await exec(command, args);
			if (args.includes("--binary")) {
				rmSync(extensions, { recursive: true });
				symlinkSync("extensions", extensions);
			}
			return ran;
		};
		const { asked, brought } = marking();

		await arriveAt(home, from, undefined, [], { brought }, looping);

		expect(asked).toEqual([
			[checkout, { files: [".pi/extensions/hidden.ts"] }],
		]);
	});

	// A file the carried changes took out is its trunk's own once it is
	// restored, which no carry brought.
	it("marks none of the trunk's own code that its uncommitted changes took out", async () => {
		const origin = await bareOrigin(made);
		const leaving = folder(made, "leaving");
		const tree = await cloneAt(origin, join(leaving, "src", "app"));
		put(tree, ".pi/extensions/own.ts");
		await git(tree, "add", "-A");
		await git(tree, "commit", "-q", "-m", "the repository's own");
		await git(tree, "push", "-q", "origin", "HEAD:main");
		await git(tree, "checkout", "-q", "-b", "topic");
		rmSync(join(tree, ".pi/extensions/own.ts"));
		const from = join(folder(made, "scratch"), QUEST, "handover", "desk");
		await carryAway({
			exec,
			into: from,
			home: leaving,
			quest: QUEST,
			session: { id: SESSION, cwd: tree },
			trees: [tree],
		});
		const home = folder(made, "home");
		const { asked, brought } = marking();

		await arriveAt(home, from, undefined, [], { brought });

		expect(asked).toEqual([[join(home, "src", "app"), { files: [] }]]);
	});

	it("asks the marking of a tree whose carry brought none, and says nothing of it", async () => {
		const { from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(asked).toEqual([[join(home, "src", "app"), { files: [] }]]);
		expect(said[0]).toEqual({
			kind: "tree",
			path: join(home, "src", "app"),
			branch: "topic",
			did: "cloned",
		});
	});

	it("says nothing of it where a plain pi there would be told nothing", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const { brought } = marking(() => undefined);

		const { said } = await arriveAt(folder(made, "home"), from, undefined, [], {
			brought,
		});

		expect(said[0]).not.toHaveProperty("piCode");
	});

	it("still brings the tree where it can't be marked, saying what a plain pi there does", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});

		const { whole, said } = await arriveAt(
			folder(made, "home"),
			from,
			undefined,
			[],
			{
				brought: () => {
					throw new Error("EACCES: the marks can't be written");
				},
			},
		);

		expect(whole, "the session arrived").toBe(true);
		expect(said[0]).toMatchObject({
			did: "cloned",
			piCode:
				"What the carry brought of its .pi code couldn't be marked (EACCES: the marks can't be written), so a plain pi started there loads its .pi as pi's trust store says.",
		});
	});

	it("marks it again at an arrival that finds the tree already standing as carried", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "home");
		await arriveAt(home, from);
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({ did: "fetched" });
		expect(asked).toEqual([
			[join(home, "src", "app"), { files: [".pi/extensions/x.ts"] }],
		]);
	});

	it("marks no tree it refused before writing anything to it", async () => {
		const { from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		put(join(home, "src", "app"), "in-the-way.txt", "not a checkout\n");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({ did: "refused" });
		expect(asked).toEqual([]);
	});

	it("marks no checkout it refused for the person's own work there, .pi code among it", async () => {
		const { origin, from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		const checkout = await cloneAt(origin, join(home, "src", "app"));
		put(checkout, ".pi/extensions/mine.ts");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({ did: "refused" });
		expect(said[0]).not.toHaveProperty("piCode");
		expect(asked).toEqual([]);
	});

	it("marks no checkout it refused before checking out the carried head, whatever its changes hold", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".pi/mcp.json", "{}\n");
		});
		const home = folder(made, "home");
		const checkout = await cloneAt(origin, join(home, "src", "app"));
		// The person's own branch of that name, with a commit the carry lacks.
		await git(checkout, "checkout", "-q", "-b", "topic");
		await commit(checkout, "mine.txt", "the person's\n");
		await git(checkout, "checkout", "-q", "main");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(/has commits the carried one lacks/u),
		});
		expect(said[0]).not.toHaveProperty("piCode");
		expect(asked).toEqual([]);
	});

	it("marks no checkout it refused for a commit that never came", async () => {
		const { origin, from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "home");
		await cloneAt(origin, join(home, "src", "app"));
		needing(from, [{ commit: "1".repeat(40), on: "origin/gone" }]);
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(/^It needs 1{40} from origin\/gone, /u),
		});
		expect(said[0]).not.toHaveProperty("piCode");
		expect(asked).toEqual([]);
	});

	/** A room, and a tree carried to it whose commits brought an extension. */
	async function carriedToRoom() {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE, async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		return { room, from };
	}

	it("marks a tree made in a room's shared trees, whose trunk its origin names", async () => {
		const { room, from } = await carriedToRoom();
		const { asked, brought } = marking();

		const { whole, tree } = await arriveOn(made, room, from, {
			brought,
			reaches: "origin",
		});

		expect(whole, "the session arrived").toBe(true);
		expect(asked).toEqual([
			[join(room.home, ...PLACE), { files: [".pi/extensions/x.ts"] }],
		]);
		expect(tree).toMatchObject({
			did: "cloned",
			piCode: `The carry brought .pi code its repository's trunk doesn't hold (.pi/extensions/x.ts), ${UNTIL_APPROVED}`,
		});
	});

	// As on any machine: nothing else ever stood in a tree the arrival
	// made, and in one that stood a file git ignores may be another's.
	it("marks a file git ignores in a room's tree it made, and none in one that stood", async () => {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const { from } = await carriedFrom(made, origin, PLACE, async (tree) => {
			put(tree, ".gitignore", ".pi/extensions/hidden.ts\n");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "ignores an extension");
		});
		const tree = join(room.trees, ...PLACE.slice(2));
		// Written once the tree stands, before its files are listed.
		const before = (args: readonly string[]) => {
			if (args.includes("ls-files") && existsSync(join(tree, ".git"))) {
				put(tree, ".pi/extensions/hidden.ts");
			}
		};
		const fresh = marking();
		const stood = marking();

		const first = await arriveOn(made, room, from, {
			brought: fresh.brought,
			reaches: "origin",
			before,
		});
		const second = await arriveOn(made, room, from, {
			brought: stood.brought,
			reaches: "origin",
			before,
		});

		expect(first.tree).toMatchObject({ did: "cloned" });
		expect(fresh.asked, "a tree the arrival made").toEqual([
			[join(room.home, ...PLACE), { files: [".pi/extensions/hidden.ts"] }],
		]);
		expect(second.tree).toMatchObject({ did: "fetched" });
		expect(stood.asked, "a tree that stood").toEqual([
			[join(room.home, ...PLACE), { files: [] }],
		]);
	});

	it("marks a room's tree whole where its origin can't be asked, and still brings it", async () => {
		const { room, from } = await carriedToRoom();
		const { asked, brought } = marking();

		const { whole, tree } = await arriveOn(made, room, from, { brought });

		expect(whole, "the session arrived").toBe(true);
		expect(asked).toEqual([
			[
				join(room.home, ...PLACE),
				{
					whole: expect.stringMatching(
						/^its origin wouldn't say which branch is its trunk \(".+"\)$/u,
					),
				},
			],
		]);
		expect(tree).toMatchObject({
			did: "cloned",
			piCode: expect.stringMatching(
				/^The carry may have brought the code its \.pi holds: its origin wouldn't say which branch is its trunk /u,
			),
		});
	});

	// A fenced command on the room can write a shared tree's settings,
	// and the arrival's git reads the tree outside any fence.
	it("reads a room's tree for what was brought without starting a program its settings name, or writing in it", async () => {
		const { room, from } = await carriedToRoom();
		await arriveOn(made, room, from, { reaches: "origin" });
		const tree = join(room.trees, ...PLACE.slice(2));
		const marker = join(folder(made, "started"), "ran");
		const program = join(folder(made, "program"), "run.sh");
		writeFileSync(program, `#!/bin/sh\ntouch ${marker}\n`);
		chmodSync(program, 0o755);
		await git(tree, "config", "core.fsmonitor", program);
		const stood = printOf(tree);
		const { asked, brought } = marking();

		const { tree: line } = await arriveOn(made, room, from, {
			brought,
			reaches: "origin",
		});

		expect(line).toMatchObject({ did: "fetched" });
		expect(asked).toEqual([
			[join(room.home, ...PLACE), { files: [".pi/extensions/x.ts"] }],
		]);
		expect(existsSync(marker), "the program was started").toBe(false);
		expect(printOf(tree), "everything in the tree").toBe(stood);
	});

	// Origin may take a minute to answer, which is time enough for a
	// fenced command to name a program in the tree's settings.
	it("reads a room's tree's settings afresh for each git, so a program named while origin was asked isn't started", async () => {
		const { room, from } = await carriedToRoom();
		await arriveOn(made, room, from, { reaches: "origin" });
		const tree = join(room.trees, ...PLACE.slice(2));
		const marker = join(folder(made, "started"), "ran");
		const program = join(folder(made, "program"), "run.sh");
		writeFileSync(program, `#!/bin/sh\ntouch ${marker}\n`);
		chmodSync(program, 0o755);
		const { asked, brought } = marking();
		let named = false;

		await arriveOn(made, room, from, {
			brought,
			reaches: "origin",
			before: (args) => {
				if (!args.includes("ls-remote") || named) return;
				named = true;
				appendFileSync(
					join(tree, ".git", "config"),
					`[core]\n\tfsmonitor = ${program}\n`,
				);
			},
		});

		expect(named, "the program was named while origin was asked").toBe(true);
		expect(asked).toEqual([
			[join(room.home, ...PLACE), { files: [".pi/extensions/x.ts"] }],
		]);
		expect(existsSync(marker), "the program was started").toBe(false);
	});

	// An origin that never answers would otherwise hold up an arrival
	// whose tree has already come.
	it("gives origin a minute to say which branch is its trunk", async () => {
		const { room, from } = await carriedToRoom();
		const { brought } = marking();
		let bound: number | undefined;
		const timeout = AbortSignal.timeout.bind(AbortSignal);
		vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
			bound = ms / 1000;
			return timeout(ms);
		});
		const given: (number | undefined)[] = [];

		try {
			await arriveOn(made, room, from, {
				brought,
				reaches: "origin",
				before: (args) => {
					if (args.includes("ls-remote")) given.push(bound);
					bound = undefined;
				},
			});
		} finally {
			vi.restoreAllMocks();
		}

		expect(given, "the seconds each ask of origin was given").toEqual([60]);
	});

	it("marks no tree a room refused, which was taken out again or never the carry's", async () => {
		const { room, from } = await carriedToRoom();
		put(join(room.home, ...PLACE), "in-the-way.txt", "another's\n");
		const { asked, brought } = marking();

		const { tree } = await arriveOn(made, room, from, {
			brought,
			reaches: "origin",
		});

		expect(tree).toMatchObject({ did: "refused" });
		expect(tree).not.toHaveProperty("piCode");
		expect(asked).toEqual([]);
	});

	it("reads nothing of what was brought where no marking is given", async () => {
		const { from } = await carriedWith(async (tree) => {
			put(tree, ".pi/extensions/x.ts");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});

		const { said } = await arriveAt(folder(made, "home"), from);

		expect(said[0]).not.toHaveProperty("piCode");
	});
});
