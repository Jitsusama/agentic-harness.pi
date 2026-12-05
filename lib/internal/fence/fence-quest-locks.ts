/**
 * The quest lock folder, bound back writable into the fence's empty
 * runtime folder, or over a login's that the fence keeps unwritten, so
 * a fenced writer and one outside take one lock.
 */

import type { Disk } from "./fence-disk.ts";

/**
 * bubblewrap's arguments for the quest lock folder in `runtimeDir`,
 * which the fence has just emptied: the folder bound back writable, and
 * nothing else there, where the runtime folder is a login's own. Bound
 * only where it is a folder of this user's alone; for anything else (a
 * link, another's, open to others) an empty file stands in its place,
 * which a fenced writer reads as no folder let through and so writes no
 * quest rather than lock where writers outside never look (ISXEG8, 17
 * November). Nothing where there is no folder and no bus to make one
 * for, since writers outside lock in each quest's `.writing` there too.
 */
export function questLockArgs(runtimeDir: string, disk: Disk): string[] {
	const locks = disk.questLocks?.(runtimeDir);
	if (!locks) return [];
	return locks.ours
		? ["--bind", locks.folder, locks.folder]
		: ["--ro-bind", "/dev/null", locks.folder];
}

/**
 * bubblewrap's arguments for the quest lock folder in `login`, a
 * login's runtime folder the fence leaves filled and keeps unwritten:
 * the folder bound once more, a mount of its own, which making the
 * folder around it read-only doesn't reach. A writer finds the lock
 * folder there whatever runtime folder its pi was told of
 * (`../quest/io.ts`), so one fenced under a pi told of none, or of
 * another, would otherwise write no quest and note none in the journal
 * kept there. Nothing where it is anything but a folder of this user's
 * alone: that is seen inside as it stands, and refused there as every
 * writer outside refuses it.
 */
export function keptQuestLockArgs(login: string, disk: Disk): string[] {
	const locks = disk.questLocks?.(login);
	return locks?.ours ? ["--bind", locks.folder, locks.folder] : [];
}
