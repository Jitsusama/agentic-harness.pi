/**
 * The folders the install heal's tests walk: fresh temp folders, removed
 * after each case, and a predicate that answers for packages only inside
 * one of them, so the walk up from an entry script can't answer from a
 * package.json above the temp folder.
 */

import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";

const folders: string[] = [];

/**
 * A fresh temp folder named from `prefix`, dereferenced as the walk sees
 * it, removed by {@link removeTempFolders}.
 */
export function tempFolder(prefix: string): string {
	const folder = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
	folders.push(folder);
	return folder;
}

/** Remove every folder {@link tempFolder} made, for a test's `afterEach`. */
export function removeTempFolders(): void {
	for (const folder of folders.splice(0))
		rmSync(folder, { recursive: true, force: true });
}

/**
 * Whether `dir` is a package's root, answered only inside `root`: the
 * walk up from an entry script otherwise climbs to the file system's
 * root, and a package.json in any folder above the temp folder would
 * answer for the case.
 */
export function packagesUnder(root: string): (dir: string) => boolean {
	return (dir) =>
		(dir === root || dir.startsWith(root + sep)) &&
		existsSync(join(dir, "package.json"));
}
