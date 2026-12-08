/**
 * A snapshot an earlier carry took work of, whose checkout goes, and
 * what a carry kept here for its last copy says: shared by the tests
 * of that hold (lib/internal/carry/last-copy.ts) through real git.
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Exec } from "../../../../../lib/core/exec/exec.ts";
import { readHandover } from "../../../../../lib/internal/carry/handover.ts";
import { git } from "../../../../support/git-fixture.ts";
import { commit, exec } from "./machines.ts";
import { questHere } from "./resting.ts";

/** What a tree's work is carried in, in `into`: bundles and patches. */
export const work = (into: string) =>
	readdirSync(into).filter((name) => /\.(bundle|patch)$/.test(name));

/**
 * The clone at `kept` made a worktree whose checkout, at `gone`, is
 * gone.
 */
export function checkoutGoes(
	home: string,
	kept: string,
	gone = join(home, "gone"),
): void {
	rmSync(join(kept, ".git"), { recursive: true });
	writeFileSync(
		join(kept, ".git"),
		`gitdir: ${join(gone, ".git", "worktrees", "kept")}\n`,
	);
}

/**
 * A snapshot at `kept` as the work tool cuts one: a worktree of the
 * checkout at `checkout`, on a branch of its own with a commit nothing
 * else has.
 */
export async function snapshotOf(
	checkout: string,
	kept: string,
	branch = "wide",
): Promise<string> {
	mkdirSync(dirname(kept), { recursive: true });
	await git(checkout, "worktree", "add", "-q", "-b", branch, kept);
	await commit(kept, `${branch}.txt`, "unpushed\n");
	return kept;
}

/** git, with each call it was asked for kept in `calls`. */
export function watched(calls: string[]): Exec {
	return (command, args) => {
		calls.push([command, ...args].join(" "));
		return exec(command, args);
	};
}

/** The quest holding the snapshot at `kept` for its session `s-read`. */
export const holding = (kept: string) =>
	questHere({
		sessions: new Set(["s-read"]),
		held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
	});

/** The clone at `kept` given work of `kind` nothing else has. */
export async function worked(kept: string, kind: string): Promise<void> {
	if (kind === "patch") {
		writeFileSync(join(kept, "kept.txt"), "never committed\n");
		return;
	}
	await git(kept, "checkout", "-q", "-b", "wide");
	await commit(kept, "kept.txt", "unpushed\n");
}

/** What a carry kept for a last copy says to do. */
export const WAY_ON =
	"If that checkout only moved or isn't mounted, put it back where it was, which loses nothing, and carry again. Otherwise it is for a person, not the session, to remove the snapshot's folder by hand, once that carry has arrived or its work is fetched from what it left beside that file: the work tool can't release a snapshot whose checkout is gone, and removing it drops anything changed in it since that carry. Then carry again.";

/**
 * Why a snapshot is refused where its checkout was at `gone` and the
 * done file at `done` names its work.
 */
export const refusedFor = (gone: string, done: string) =>
	`git couldn't read it as a tree: the checkout it was cut from, "${gone}", is gone. It is refused rather than left here, since ${done} names work of it from an earlier carry, which may be the last copy on this machine. ${WAY_ON}`;

/**
 * Why a carry that never tried the snapshot at `kept`, whose checkout
 * was at `gone`, is kept from taking the done file at `done` out.
 */
export const keptFor = (gone: string, kept: string, done: string) =>
	`${done} names work of ${kept} from an earlier carry, a snapshot whose checkout, "${gone}", is gone since, so this carry would take what may be the last copy of that work on this machine out with it. ${WAY_ON}`;

/** What a carry kept for a snapshot git can't read, its checkout not gone, says to do. */
export const UNREAD_WAY_ON =
	"Mend what keeps git from reading it, which loses nothing, and carry again. Otherwise it is for a person, not the session, to remove the snapshot's folder by hand, once that carry has arrived or its work is fetched from what it left beside that file: removing it drops anything changed in it since that carry. Then carry again.";

/**
 * Why a snapshot git read no tree in is refused where its checkout
 * can't be told to be gone and the done file at `done` names its work.
 */
export const unreadRefusedFor = (done: string) =>
	`git couldn't read it as a tree, and the checkout it was cut from isn't known to be gone. No carry places while it stands so, since ${done} names work of it from an earlier carry, which may be the last copy on this machine. ${UNREAD_WAY_ON}`;

/**
 * Why a carry that never tried the snapshot at `kept`, which git
 * can't read though its checkout isn't known to be gone, is kept from
 * taking the done file at `done` out.
 */
export const unreadKeptFor = (kept: string, done: string) =>
	`${done} names work of ${kept} from an earlier carry, a snapshot git reads no tree in now, though the checkout it was cut from isn't known to be gone, so this carry would take what may be the last copy of that work on this machine out with it. ${UNREAD_WAY_ON}`;

/** What a snapshot is kept for, where the done file at `done` names its work. */
const lastCopyOf = (done: string) =>
	`since ${done} names work of it from an earlier carry, which may be the last copy on this machine.`;

/**
 * Why a snapshot is refused where git read only the tree at `above`
 * for it and the done file at `done` names its work.
 */
export const aboveRefusedFor = (above: string, done: string) =>
	`It lies inside another tree, "${above}", not a tree of its own: git reads none in it. No carry places while it stands so, ${lastCopyOf(done)} ${UNREAD_WAY_ON}`;

/**
 * Why a snapshot is refused where git ended `code` before it answered
 * and the done file at `done` names its work.
 */
export const unfinishedRefusedFor = (code: number, done: string) =>
	`git didn't run to its end there (it ended ${code}), so whether it reads a tree in it isn't known. No carry places meanwhile, ${lastCopyOf(done)} Carry again.`;

/**
 * Why a carry that never tried the snapshot at `kept`, which git
 * ended `code` over before it answered, is kept from taking the done
 * file at `done` out.
 */
export const unfinishedKeptFor = (code: number, kept: string, done: string) =>
	`${done} names work of ${kept} from an earlier carry, a snapshot git didn't run to its end in now (it ended ${code}), so this carry would take what may be the last copy of that work on this machine out with it. Carry again.`;

/** The trees `done` in `into` still names. */
export const namedIn = (into: string, done: string) =>
	readHandover(join(into, done))?.trees.map((tree) => tree.path);
