/**
 * A room for the tests of arriving in its shared trees, through real
 * git: the trees folder its sessions share, its store of an origin, the
 * folder its arrivals make trees in, the one they put a returning
 * session's earlier tree aside in, and a home whose `world/trees` is a
 * link to those trees, as a room's is.
 */

import { execFile } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import type { Exec } from "../../../../../lib/core/exec/index.ts";
import {
	type ArrivalLine,
	arrive,
} from "../../../../../lib/internal/carry/arrive.ts";
import { carryAway } from "../../../../../lib/internal/carry/carry-away.ts";
import { doneFileOf } from "../../../../../lib/internal/carry/handover.ts";
import { git } from "../../../../support/git-fixture.ts";
import { fakeClock, QUEST, SESSION, scratchOf } from "./arriving.ts";
import { bareOrigin, cloneAt, commit, exec, folder } from "./machines.ts";

const run = promisify(execFile);

/** Where the work tool cuts trees, under a home. */
export const TREES = join(".local", "state", "pi", "work", "trees");

/** A carried tree's place as World lays one: the `src` of a folder in the trees. */
export const PLACE = ["world", "trees", "app", "src"];

/** A room's folders, and the origin its store is a store of. */
export interface TestRoom {
	readonly trees: string;
	readonly store: string;
	readonly making: string;
	readonly aside: string;
	readonly home: string;
	readonly origin: string;
}

/**
 * A room whose store holds `origin` as a room keeps one: origin's
 * address under a second remote's name, its own origin another address.
 */
export async function roomOf(
	made: string[],
	origin: string,
): Promise<TestRoom> {
	const root = folder(made, "room");
	const trees = join(root, "trees");
	mkdirSync(trees);
	const store = join(root, "world.git");
	await run("git", ["clone", "-q", "--bare", origin, store]);
	await git(store, "remote", "set-url", "origin", "https://example.com/x.git");
	await git(store, "remote", "add", "upstream", origin);
	const home = folder(made, "arriving");
	mkdirSync(join(home, "world"));
	symlinkSync(trees, join(home, "world", "trees"));
	const making = join(trees, ".pi-work", ".arriving");
	const aside = join(trees, ".pi-work", ".returned");
	return { trees, store, making, aside, home, origin };
}

/**
 * `tree`, lying in `room`'s shared trees, as its home's link reaches
 * it: how a carry from the room spells a tree its record names where
 * it lies on the room's disk (lib/internal/carry/held-once.ts).
 */
export function fromHome(
	room: Pick<TestRoom, "trees" | "home">,
	tree: string,
): string {
	return join(room.home, "world", "trees", relative(room.trees, tree));
}

/** How a tree is left before it is carried. */
interface Left {
	/** Its branch pushed to origin, so its bundle holds nothing. */
	readonly pushed?: boolean;
	/** With no change and no file never added. */
	readonly clean?: boolean;
}

/**
 * A tree of `origin` at `place` under the leaving home, on `topic` with
 * a commit, carried: by default the commit is one no remote has, with a
 * change and a file never added. `shaped` works in it on main first.
 */
export async function carriedFrom(
	made: string[],
	origin: string,
	place: readonly string[],
	shaped: (tree: string) => Promise<void> = async () => {},
	left: Left = {},
) {
	const leaving = folder(made, "leaving");
	const tree = await cloneAt(origin, join(leaving, ...place));
	await shaped(tree);
	const based = await git(tree, "rev-parse", "HEAD");
	await git(tree, "checkout", "-q", "-b", "topic");
	const head = await commit(tree, "work.txt", "unpushed\n");
	if (left.pushed) await git(tree, "push", "-q", "-u", "origin", "topic");
	if (!left.clean) {
		writeFileSync(join(tree, "README.md"), "changed, never committed\n");
		writeFileSync(join(tree, "draft.txt"), "never added\n");
	}
	const from = join(folder(made, "scratch"), QUEST, "handover", "desk");
	await carryAway({
		exec,
		into: from,
		home: leaving,
		quest: QUEST,
		session: { id: SESSION, cwd: tree },
		trees: [tree],
	});
	return { from, head, based };
}

/** How an arrival in a test is run. */
interface Arriving {
	/**
	 * Told each run's words as it starts, to change the room under an
	 * arrival part way.
	 */
	readonly before?: (args: readonly string[]) => void | Promise<void>;
	/**
	 * Origin stays where it is. Otherwise it is moved away for as long
	 * as the arrival runs, so anything asked of it fails.
	 */
	readonly reaches?: "origin";
	/** The work broker's records; the machine's own where left out. */
	readonly records?: string;
	/** What works in a folder; what the machine says where left out. */
	readonly working?: (folder: string) => readonly (number | string)[];
	/**
	 * Whether a pi here runs the arriving session: none does where left
	 * out, and the arrival is told nothing of it where this is `null`.
	 */
	readonly runsHere?: (() => boolean) | null;
	/** The session asked to arrive; the one carried where left out. */
	readonly session?: string;
	/**
	 * Hears of a tree a folder was moved for, handed how many lines the
	 * arrival had said by then.
	 */
	readonly moved?: (line: ArrivalLine, said: number) => void;
}

/** Arrives on `room`, keeping every line said and each git run. */
export async function arriveOn(
	made: string[],
	room: TestRoom,
	from: string,
	{
		before = () => {},
		reaches,
		records,
		working,
		runsHere = () => false,
		session,
		moved,
	}: Arriving = {},
) {
	const said: ArrivalLine[] = [];
	const ran: string[][] = [];
	const through: Exec = async (command, args) => {
		ran.push([command, ...args]);
		await before(args);
		return exec(command, args);
	};
	const away = `${room.origin}.away`;
	if (reaches === undefined) renameSync(room.origin, away);
	try {
		const whole = await arrive({
			exec: through,
			from,
			session: session ?? SESSION,
			home: room.home,
			scratch: scratchOf(from),
			sessions: folder(made, "store"),
			clock: fakeClock(),
			say: (line) => said.push(line),
			timed: () => {},
			takeNotes: async (_quest, notes) => notes.length,
			trees: join(room.home, TREES),
			room: {
				trees: room.trees,
				store: room.store,
				making: room.making,
				aside: room.aside,
			},
			// Spread in, since an arrival told neither asks the machine.
			...(records === undefined ? {} : { records }),
			...(working === undefined ? {} : { working }),
			...(runsHere === null ? {} : { runsHere }),
			...(moved === undefined
				? {}
				: { moved: (line) => moved(line, said.length) }),
		});
		const tree = said.find((line) => line.kind === "tree");
		return {
			whole,
			tree,
			said,
			ran,
			why:
				tree?.kind === "tree" && tree.did === "refused" ? tree.why : undefined,
		};
	} finally {
		if (reaches === undefined) renameSync(away, room.origin);
	}
}

/**
 * A session's tree carried to a room, where it arrived and left work,
 * and carried there again from elsewhere with a commit made since.
 */
export async function returningTo(
	made: string[],
	place: readonly string[] = PLACE,
) {
	const origin = await bareOrigin(made);
	const room = await roomOf(made, origin);
	const records = join(folder(made, "records"), "cut");
	const first = await carriedFrom(made, origin, place);
	await arriveOn(made, room, first.from, { records });
	const tree = join(room.trees, ...place.slice(2));
	writeFileSync(join(tree, "left.txt"), "left on the room\n");
	const back = await carriedFrom(made, origin, place, async (clone) => {
		await commit(clone, "since.txt", "made since it left\n");
	});
	return {
		room,
		records,
		/** The carry it first arrived there by, which it has moved on from. */
		first: first.from,
		tree,
		/** The tree as the records name it: under the room's home. */
		named: join(room.home, ...place),
		from: back.from,
		head: back.head,
		stood: printOf(tree),
	};
}

/**
 * The carry at `from` once more under another done file's time, as a
 * second carry of the same tree: answers its handover.
 */
export function carriedAgain(made: string[], from: string, at: string) {
	const again = join(folder(made, "scratch"), QUEST, "handover", "desk");
	cpSync(from, again, { recursive: true });
	const file = doneFileOf(again, SESSION);
	const handover = JSON.parse(readFileSync(file, "utf8"));
	writeFileSync(file, JSON.stringify({ ...handover, at }));
	return again;
}

/** Makes the carried tree's done file say its bundle left out `needs`. */
export function needing(
	from: string,
	needs: readonly { commit: string; on?: string }[],
): void {
	const file = doneFileOf(from, SESSION);
	const handover = JSON.parse(readFileSync(file, "utf8"));
	handover.trees[0].needs = needs;
	writeFileSync(file, JSON.stringify(handover));
}

/** What the tree at `path` holds by name beside its own branches, and where. */
export const heldByName = (path: string) =>
	git(
		path,
		"for-each-ref",
		"--format=%(refname) %(objectname)",
		"refs/remotes",
		"refs/carry",
	);

/** The runs among `ran` that ask git to clone, or to fetch from a remote. */
export const askedOrigin = (ran: readonly string[][], from: string) =>
	ran.filter(
		(one) =>
			one.includes("clone") ||
			(one.includes("fetch") && !one.some((arg) => arg.startsWith(from))),
	);

/** Rewrites each record in `records` as `changed` makes it. */
export function rewritten(
	records: string,
	changed: (record: Record<string, unknown>) => Record<string, unknown>,
): void {
	for (const name of readdirSync(records)) {
		if (!name.endsWith(".json")) continue;
		const file = join(records, name);
		const record = JSON.parse(readFileSync(file, "utf8"));
		writeFileSync(file, JSON.stringify(changed(record)));
	}
}

/** What `dir` holds that no dot hides, as the sessions seated there see it. */
export const visibleIn = (dir: string) =>
	readdirSync(dir).filter((name) => !name.startsWith("."));

/**
 * Everything under `dir` with its size and when it was last written, so
 * two prints are equal only where nothing there was written between.
 */
export function printOf(dir: string): string {
	const lines: string[] = [];
	const walk = (at: string) => {
		for (const entry of readdirSync(at, { withFileTypes: true })) {
			const path = join(at, entry.name);
			if (entry.isDirectory()) walk(path);
			const { size, mtimeMs } = statSync(path);
			lines.push(`${relative(dir, path)} ${size} ${mtimeMs}`);
		}
	};
	walk(dir);
	return lines.sort().join("\n");
}
