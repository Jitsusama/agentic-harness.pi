/**
 * The work broker's record of each tree an arrival put in place, naming
 * the session that came with it.
 *
 * A carry takes the trees the broker's records name for its session
 * (work-records.ts). An arrival wrote none, so a session that arrived
 * with a tree and was carried on named no tree in its done file, and
 * the commits it made stayed on the machine it left, a room among
 * them. So each tree an arrival made or fetched is written down as the
 * work tool writes one a session takes up, by the broker's own memory
 * (lib/core/work/memory.ts): under the record's lock, added to whoever
 * else holds the tree, and never while a sweep removes it.
 *
 * It names the session and no process. The process arriving ends
 * before the session's pi starts, and a record all of whose processes
 * have ended reads as spent, which a sweep may take. One naming no
 * process reads as held, until the session's pi names itself on it as
 * it lists its trees.
 *
 * Only a tree this arrival made is written down. The records are what
 * a fence grants a session its trees by, and a done file lies where a
 * fenced command can write one, so a tree that stood here before the
 * arrival, which a done file can name whoever's it is, gains no
 * session by it: its line says so ({@link STOOD_ALREADY}), unless the
 * records name the session on it already, as they do where it arrives
 * again. Nor is a record of another tree written over, where one is
 * filed under the name this tree would take. A tree left unwritten is
 * left behind by a carry onward, with what is committed in it since,
 * and nothing reads an arrival's lines once its hold ends: so the
 * session that arrived is told of each ({@link tellUnheld}), by a
 * steer of its own from the machine's pi-carry. No later arrival
 * writes the record: it finds the tree standing, not made.
 *
 * A tree the arrival made that has a record here, as one whose folder
 * went and came back, keeps it, with its key and who cut it.
 * One with none is filed under its folder's name where it lies among
 * the broker's trees, as the broker files one there, and under a name
 * made of its place anywhere else. Who cut it is read from the tree. A
 * worktree of a checkout, lying among the broker's trees, is git's
 * (`git-worktree`), released and swept as any the broker cut: its
 * branch stays in the checkout. Any other is the carry's
 * (`CARRIED`, work-records.ts), which no broker loads, so no sweep and
 * no release takes it: a clone's or a room tree's branches lie nowhere
 * else, and a tree outside the broker's trees may be the person's own,
 * so such a record never says an agent cut the folder, and pi's trust
 * in it is answered as before the record. Nothing
 * lets such a tree go yet: `pi-carry settle` leaves a repository of
 * its own where it stands, so a session that returns to a room with
 * work since finds the tree it left there. That record, naming a
 * carry and the session alone, is what lets its arrival put the tree
 * aside for the carried one ([`earlier-tree.ts`](earlier-tree.ts)).
 */

import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { type ProcessFacts, systemFacts } from "../../core/process/index.ts";
import type { HeldTree } from "../../core/work/broker.ts";
import { createTreeMemory } from "../../core/work/memory.ts";
import { FROM_MACHINE, sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { count } from "../../ui/count.ts";
import { CARRIED } from "../work-records.ts";
import { withinHome } from "./handover.ts";
import { checkoutSaid } from "./last-copy.ts";
import { messageOf } from "./message.ts";

/** The program a machine steer from an arrival names as its writer. */
export const PI_CARRY = "pi-carry";

/** What a tree's line says where it stood here before its arrival. */
const STOOD_ALREADY =
	"It stood here before this arrival and the work tool's records don't name this session on it, so a carry onward from here leaves it behind.";

/** Who cut a worktree of a checkout, as the broker's git provider names itself. */
const GIT_WORKTREE = "git-worktree";

/** Where an arrival's trees are written down, and for whom. */
export interface Holding {
	readonly exec: Exec;
	/** The folder of the work broker's records. */
	readonly records: string;
	/** Where the work broker cuts this machine's trees. */
	readonly trees: string;
	readonly home: string;
	readonly session: string;
}

/**
 * This machine's processes, but for when this one started, which goes
 * unsaid: the broker's memory then writes a tree down for the session
 * alone, naming no process.
 */
const NO_PROCESS: ProcessFacts = {
	...systemFacts,
	startedAt: async () => undefined,
};

/** Characters a record's file name doesn't take, as the broker's keys leave out. */
const UNSAFE_IN_KEY = /[^a-zA-Z0-9._-]+/g;

/**
 * The key a tree at `path` with no record is filed under: its folder's
 * name directly within the broker's `trees`, where the broker names
 * each tree's folder for its key, and elsewhere its place under `home`
 * with a print of the whole path, so two places that read alike once
 * slashes go are still two records.
 */
function keyOf(path: string, trees: string, home: string): string {
	if (dirname(resolve(path)) === resolve(trees)) {
		return path.slice(dirname(path).length + 1);
	}
	const named = withinHome(path, home).replace(/^~\//, "");
	const print = createHash("sha256").update(path).digest("hex").slice(0, 8);
	return `carried-${named.replace(UNSAFE_IN_KEY, "-")}-${print}`;
}

/**
 * Who cut the tree at `path`, read from it: git's worktree provider
 * for a worktree of a checkout directly within the broker's `trees`,
 * and the carry for anything else, or where git won't say.
 */
async function cutBy(exec: Exec, path: string, trees: string): Promise<string> {
	if (dirname(resolve(path)) !== resolve(trees)) return CARRIED;
	const said = await exec("git", [
		"-C",
		path,
		"rev-parse",
		"--path-format=absolute",
		"--git-dir",
		"--git-common-dir",
	]);
	if (said.code !== 0) return CARRIED;
	const [gitDir, common] = said.stdout.trim().split("\n");
	return gitDir !== undefined && common !== undefined && gitDir !== common
		? GIT_WORKTREE
		: CARRIED;
}

/** The folder `path` leads to, or `path` where it can't be followed. */
export function followed(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// It is compared as written.
		return path;
	}
}

/**
 * Writes the tree at `path` down as held by the arriving session,
 * where the arrival `made` it. Answers nothing once it is written, or
 * where the records name the session on it already, however they
 * spell its folder; and otherwise why it wasn't written, never
 * throwing: a tree that arrived stays arrived, and its line says what
 * the missing record costs.
 */
export async function holdArrived(
	holding: Holding,
	path: string,
	made: boolean,
): Promise<string | undefined> {
	const { exec, records, trees, home, session } = holding;
	try {
		const memory = createTreeMemory(records, { sessions: () => [session] });
		const all = memory.recall();
		const real = followed(path);
		const found = all.find(
			(tree) => tree.path === path || followed(tree.path) === real,
		);
		if (found?.sessions?.includes(session)) return undefined;
		if (!made) return STOOD_ALREADY;
		const key = keyOf(path, trees, home);
		const other =
			found === undefined
				? all.find((tree) => tree.identity.key === key)
				: undefined;
		if (other !== undefined) {
			return `The work tool's records hold another tree, ${other.path}, under the name this one is filed under, ${key}, so it wasn't written over and a carry onward from here leaves this tree behind.`;
		}
		const held: HeldTree = found ?? {
			identity: { key, shareable: false },
			path,
			providerId: await cutBy(exec, path, trees),
		};
		await memory.rememberHeldByUs(held, NO_PROCESS);
		return undefined;
	} catch (error) {
		return `The work tool's records couldn't be written to say this session holds it, so a carry onward from here leaves it behind: ${messageOf(error)}`;
	}
}

/** A line an arrival said, as far as it says a tree was left unwritten. */
interface Said {
	readonly kind: string;
	/** A tree's place. */
	readonly path?: string;
	/** Why the records weren't written to name the session on it. */
	readonly unheld?: string;
}

/** The most trees a steer names; the rest it counts. */
const MOST_TOLD = 5;

/** The most said of why one tree was left unwritten. */
const MOST_WHY_SAID = 600;

/**
 * Tells the arriving session, through its own steer inbox under `root`,
 * of each tree its arrival `said` the work tool's records don't name it
 * on, and why, as the machine's pi-carry rather than the person: a
 * carry onward leaves such a tree behind, and the lines that said so
 * went to streams nothing reads once the arrival's hold ends. A place
 * and a why hold what a done file and the records wrote, so each is
 * held to one line and a bound, and the place is in quotes. Answers
 * the steer's file name, or nothing where every tree was written.
 */
export function tellUnheld(
	root: string,
	session: string,
	said: readonly Said[],
): string | undefined {
	const left = said.flatMap(({ kind, path, unheld }) =>
		kind === "tree" && path !== undefined && unheld !== undefined
			? [`${checkoutSaid(path)}: ${cutMiddle(oneLine(unheld), MOST_WHY_SAID)}`]
			: [],
	);
	if (left.length === 0) return undefined;
	const more = left.length - MOST_TOLD;
	const rest =
		more > 0 ? ` And ${more} more, which its arrival's own lines named.` : "";
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived on this machine with ${count(left.length, "tree")} the work tool's records don't name it on. A carry of it onward from here leaves each such tree behind, with what is committed in it since. ${left.slice(0, MOST_TOLD).join(" ")}${rest} No later arrival writes those records, and nothing else reads what an arrival said once it ends.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
