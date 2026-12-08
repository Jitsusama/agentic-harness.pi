/**
 * What an arrival says of the .pi code a carry brought to a tree. A
 * tree can arrive in a checkout pi already trusts, where code in its
 * .pi would run outside the fence at the next plain pi started there,
 * so each tree that came is read against its repository's trunk and
 * marked, and its line says what a plain pi there now leaves out. The
 * marking is the caller's; here it is a stand-in that keeps what it was
 * asked.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Brought } from "../../../../lib/internal/fence/brought-code.ts";
import { git } from "../../../support/git-fixture.ts";
import { arrivals } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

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

	it("says why on its line where what was brought can't be told from its trunk's", async () => {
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

	it("marks a tree whose carry brought none, so an earlier mark goes, and says nothing of it", async () => {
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

	it("marks no tree it refused", async () => {
		const { from } = await carriedWith(async () => {});
		const home = folder(made, "home");
		put(join(home, "src", "app"), "in-the-way.txt", "not a checkout\n");
		const { asked, brought } = marking();

		const { said } = await arriveAt(home, from, undefined, [], { brought });

		expect(said[0]).toMatchObject({ did: "refused" });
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
