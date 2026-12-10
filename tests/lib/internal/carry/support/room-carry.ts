/**
 * A tree seated on a room, an origin whose branches move elsewhere,
 * and the tree's carry away, for the tests of what a carry from a room
 * brings and how it names what its bundle needs. Through real git.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Exec } from "../../../../../lib/core/exec/index.ts";
import { carryAway } from "../../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../../lib/internal/carry/handover.ts";
import { git } from "../../../../support/git-fixture.ts";
import { QUEST, SESSION } from "./arriving.ts";
import { bareOrigin, cloneAt, commit, exec, folder } from "./machines.ts";
import { roomOf, type TestRoom } from "./room.ts";

/**
 * A tree seated on `room` as a room seats one: a repository of its own
 * that borrows the room's store, `origin` its remote, on `branch` cut
 * from its view of origin's main.
 */
async function seated(
	room: TestRoom,
	origin: string,
	branch = "topic",
): Promise<string> {
	const led = join(room.trees, "app", "src");
	mkdirSync(led, { recursive: true });
	await git(led, "init", "-q");
	writeFileSync(
		join(led, ".git", "objects", "info", "alternates"),
		`${join(room.store, "objects")}\n`,
	);
	await git(led, "remote", "add", "origin", origin);
	await git(led, "config", "user.email", "test@example.com");
	await git(led, "config", "user.name", "Test");
	await git(led, "config", "commit.gpgsign", "false");
	await git(led, "fetch", "-q", "origin", "main");
	await git(led, "checkout", "-q", "-b", branch, "origin/main");
	return led;
}

/** Commits on the tree's branch and pushes it; answers the commit. */
async function pushed(led: string, branch = "topic"): Promise<string> {
	const head = await commit(led, "work.txt", "pushed\n");
	await git(led, "push", "-q", "-u", "origin", branch);
	return head;
}

/**
 * The helpers of a test file whose folders are removed through `made`:
 * its origin's branches moved elsewhere, its trees seated and carried.
 */
export function roomCarries(made: string[]) {
	/** A clone of `origin` elsewhere, to move its branches from. */
	const elsewhereOf = (origin: string) =>
		cloneAt(origin, join(folder(made, "elsewhere"), "src"));

	/** Moves origin's main on by a commit made elsewhere; answers it. */
	async function mainMoved(origin: string): Promise<string> {
		const elsewhere = await elsewhereOf(origin);
		const later = await commit(elsewhere, "later.txt", "made since\n");
		await git(elsewhere, "push", "-q", "origin", "main");
		return later;
	}

	/** Makes `branch` on origin, a commit past its main; answers the commit. */
	async function branchMade(origin: string, branch: string): Promise<string> {
		const elsewhere = await elsewhereOf(origin);
		await git(elsewhere, "checkout", "-q", "-b", branch);
		const file = `${branch.replaceAll("/", "-")}.txt`;
		const tip = await commit(elsewhere, file, "made elsewhere\n");
		await git(elsewhere, "push", "-q", "origin", branch);
		return tip;
	}

	/** Moves origin's `branch` on by a commit made elsewhere; answers it. */
	async function branchMoved(origin: string, branch: string): Promise<string> {
		const elsewhere = await elsewhereOf(origin);
		await git(elsewhere, "checkout", "-q", branch);
		const file = `${branch.replaceAll("/", "-")}-later.txt`;
		const tip = await commit(elsewhere, file, "made since\n");
		await git(elsewhere, "push", "-q", "origin", branch);
		return tip;
	}

	/**
	 * Merges origin's `branch` into its main elsewhere, by a commit of
	 * the merge's own: main holds the branch's commits and never stood at
	 * one.
	 */
	async function mergedIntoMain(
		origin: string,
		branch: string,
	): Promise<string> {
		const elsewhere = await elsewhereOf(origin);
		const theirs = `origin/${branch}`;
		await git(elsewhere, "merge", "-q", "--no-ff", "-m", "merged", theirs);
		await git(elsewhere, "push", "-q", "origin", "main");
		return git(elsewhere, "rev-parse", "HEAD");
	}

	/**
	 * Carries the tree at `led` away from `room`, or from the same
	 * folders as a machine that is no room; answers the handover it went
	 * into and how its done file names the tree. Its git runs `through`
	 * where a test answers for some of it.
	 */
	async function carried(
		room: TestRoom,
		led: string,
		onRoom = true,
		through: Exec = exec,
	) {
		const into = join(folder(made, "scratch"), QUEST, "handover", "room");
		const away = await carryAway({
			exec: through,
			into,
			home: room.home,
			quest: QUEST,
			session: { id: SESSION, cwd: led },
			trees: [led],
			...(onRoom ? { room } : {}),
			whole: true,
		});
		const [tree] = readHandover(away.file)?.trees ?? [];
		return { into, tree };
	}

	/** An origin, a room whose store is a store of it, and a second such room. */
	async function twoRooms() {
		const origin = await bareOrigin(made);
		const room = await roomOf(made, origin);
		const far = await roomOf(made, origin);
		const base = await git(room.store, "rev-parse", "main");
		return { origin, room, far, base };
	}

	return {
		seated,
		pushed,
		mainMoved,
		branchMade,
		branchMoved,
		mergedIntoMain,
		carried,
		twoRooms,
	};
}
