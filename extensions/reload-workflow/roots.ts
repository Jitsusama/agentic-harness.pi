/**
 * The installs a session's follower watches: every installed package
 * root the personal settings name (follow.ts).
 */

import { lstatSync } from "node:fs";
import { resolve } from "node:path";
import {
	type PackageSettings,
	sourceOf,
} from "../../lib/internal/reload/settings.ts";
import { canonical } from "./lifecycle.ts";

/**
 * Every installed package root the personal settings name. A root that
 * is a link is kept as the link, since the link is what moves.
 */
export function installedRoots(settings: PackageSettings): string[] {
	const roots = new Set<string>();
	let entries: ReturnType<PackageSettings["read"]>;
	try {
		entries = settings.read();
	} catch {
		// Settings pi couldn't read: nothing is known yet, and the follower
		// reads them again while it knows no install.
		return [];
	}
	for (const entry of entries) {
		try {
			const root = settings.rootOf(sourceOf(entry));
			if (root === undefined) continue;
			roots.add(
				lstatSync(root).isSymbolicLink() ? resolve(root) : canonical(root),
			);
		} catch {
			// An entry pi cannot place is not one to follow.
		}
	}
	return [...roots];
}
