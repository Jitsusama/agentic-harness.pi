/**
 * A carry onward from a cloud room takes a tree once, however many of
 * the work tool's records spell its folder (lib/internal/carry/
 * held-once.ts): the arrival files a tree as its done file names it,
 * under home, and a pi there that takes it up files it as home's link
 * leads. Through real git, by both of the carry's doors.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import { git } from "../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere } from "./support/resting.ts";
import { roomOf } from "./support/room.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** The tree as a done file names it. */
const NAMED = "~/world/trees/app/src";

/**
 * A session's tree in a room's shared trees with a commit no remote
 * has: `led`, as home's link leads to it, and `named`, under home; and
 * the handover a carry from the room goes into.
 */
async function treeSpelledTwice() {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const led = await cloneAt(origin, join(room.trees, "app", "src"));
	await git(led, "checkout", "-q", "-b", "topic");
	await commit(led, "work.txt", "unpushed\n");
	const named = join(room.home, "world", "trees", "app", "src");
	const into = join(folder(made, "scratch"), QUEST, "handover", "room");
	return { room, led, named, into };
}

/** The trees the done file `file` names. */
const namedIn = (file: string) =>
	readHandover(file)?.trees.map((tree) => tree.path);

/** What `carryRest` said of each tree: whose carry, which tree, what it did. */
const treesSaid = (said: readonly RestLine[]) =>
	said.flatMap((line) =>
		line.kind === "tree" ? [[line.under, line.path, line.did]] : [],
	);

describe("a session's carry away from a room, of a tree its records spell two ways", () => {
	it.each([
		["as home's link leads first", true],
		["under home first", false],
	] as const)("takes the tree once, named under home: %s", async (_, first) => {
		const { room, led, named, into } = await treeSpelledTwice();

		const away = await carryAway({
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: first ? [led, named] : [named, led],
			room,
			whole: true,
		});

		expect(away.trees.map((tree) => [tree.path, tree.kind])).toEqual([
			[named, "carried"],
		]);
		expect(namedIn(away.file)).toEqual([NAMED]);
		expect(away.handover.cwd, "and the session's folder lies in it").toBe(
			NAMED,
		);
	});
});

describe("what is left of a quest carried away from a room, of a tree its records spell two ways", () => {
	/** `carryRest` from the room, of the quest as `here` has it, with what it said. */
	async function rest(
		room: Awaited<ReturnType<typeof roomOf>>,
		into: string,
		here: Parameters<typeof questHere>[0],
	) {
		const said: RestLine[] = [];
		const whole = await carryRest({
			exec,
			into,
			home: room.home,
			here: questHere(here),
			room,
			say: (line) => said.push(line),
			clock: { now: () => 0 },
			timed: () => undefined,
		});
		return { whole, said };
	}

	it("takes a resting session's tree once, and leaves none of it to the quest's own carry", async () => {
		const { room, led, named, into } = await treeSpelledTwice();

		const { whole, said } = await rest(room, into, {
			resting: [{ id: SESSION, cwd: led }],
			sessions: new Set([SESSION]),
			held: [
				{ path: named, sessions: [SESSION] },
				{ path: led, sessions: [SESSION] },
			],
		});

		expect(whole, "the carry is whole").toBe(true);
		expect(treesSaid(said)).toEqual([[SESSION, named, "carried"]]);
		expect(namedIn(join(into, `${SESSION}.done.json`))).toEqual([NAMED]);
		expect(
			readHandover(join(into, `${QUEST}.done.json`)),
			"the quest's own carry wrote no done file",
		).toBeUndefined();
	});

	// A session's own carry went first and named the tree under home;
	// the record that spells it as the link leads is of another of the
	// quest's sessions, so the quest's carry meets it among its own.
	it("leaves to the quest's own carry no tree a session's done file names by another spelling", async () => {
		const { room, led, named, into } = await treeSpelledTwice();
		await carryAway({
			exec,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: [named],
			room,
			whole: true,
		});

		const { whole, said } = await rest(room, into, {
			sessions: new Set([SESSION, "another"]),
			held: [{ path: led, sessions: ["another"] }],
		});

		expect(whole, "the carry is whole").toBe(true);
		expect(treesSaid(said)).toEqual([]);
	});

	it("takes a tree of the quest's own once, named under home", async () => {
		const { room, led, named, into } = await treeSpelledTwice();

		const { said } = await rest(room, into, { trees: [led, named] });

		expect(treesSaid(said)).toEqual([[QUEST, named, "carried"]]);
		expect(namedIn(join(into, `${QUEST}.done.json`))).toEqual([NAMED]);
	});
});
