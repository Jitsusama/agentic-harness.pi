/**
 * A session as its carry reads it, the quest it is loaded on, and one
 * holding a snapshot whose checkout is gone: what the tests of a
 * steered session's carry share.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CarriedContext } from "../../../../extensions/mesh-workflow/carrying.ts";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { sessionRegistryDir } from "../../../../lib/internal/quest/sessions/loaded.ts";
import { treeRecordDir } from "../../../../lib/internal/work-records.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
} from "../../../lib/internal/carry/support/machines.ts";

/** A session as carrying reads it, idle once `busyFor` looks have passed. */
export function session(
	id: string,
	cwd: string,
	file: string,
	busyFor = 0,
): CarriedContext {
	let looks = 0;
	return {
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => file,
			getSessionName: () => "Carry me",
			getCwd: () => cwd,
		} as unknown as CarriedContext["sessionManager"],
		isIdle: () => looks++ >= busyFor,
		hasUI: false,
		ui: {} as CarriedContext["ui"],
	};
}

/** The quest workflow's record of `id` working on `quest`. */
export function loaded(id: string, quest: string): void {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		join(sessionRegistryDir(), `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest,
			openedAt: "2026-11-07T20:00:00.000Z",
		}),
	);
}

/** Why a carry left a snapshot cut from the checkout `home` had here. */
export const snapshotLeft = (home: string) =>
	`The work tool pinned it as a snapshot and the checkout it was cut from, "${join(home, "gone")}", is gone, so git reads no tree in it and there is nothing of it to carry: its folder stays here as it is, and one is cut again there when it is wanted.`;

/**
 * The session `id`, loaded on `quest`, holding a clone under `home`
 * as its record says: at `at`, else in `~/src`. `made` keeps its
 * folders for removal.
 */
export async function holdingTree(
	made: string[],
	quest: string,
	id: string,
	home: string,
	at?: string,
) {
	const tree = await cloneAt(
		await bareOrigin(made),
		at ?? join(home, "src", "app"),
	);
	createTreeMemory(treeRecordDir()).remember({
		identity: { key: `app-${id}`, shareable: false },
		path: tree,
		providerId: "git",
		sessions: [id],
	});
	loaded(id, quest);
	const file = join(folder(made, "sessions"), `2026-12-08_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	return { tree, file };
}

/**
 * The session `id`, loaded on `quest`, holding a clone under `home` and
 * a snapshot whose checkout is gone, which git reads no tree in, as its
 * records say: each where `at` puts it, else the clone in `~/src` and
 * the snapshot outside home. `made` keeps its folders for removal.
 */
export async function holdingSnapshot(
	made: string[],
	quest: string,
	id: string,
	home: string,
	at: { tree?: string; pinned?: string } = {},
) {
	const { tree, file } = await holdingTree(made, quest, id, home, at.tree);
	const pinned = at.pinned ?? folder(made, "pinned");
	mkdirSync(pinned, { recursive: true });
	writeFileSync(
		join(pinned, ".git"),
		`gitdir: ${join(home, "gone", ".git", "worktrees", "pinned")}\n`,
	);
	createTreeMemory(treeRecordDir()).remember({
		identity: {
			key: `snapshot-${id}-0123456789abcdef0123456789abcdef01234567`,
			shareable: true,
		},
		path: pinned,
		providerId: "git",
		sessions: [id],
	});
	return { tree, pinned, file };
}
