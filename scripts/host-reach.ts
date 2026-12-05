/**
 * The modules a host's own program reaches in the harness tree at the
 * folder named, as paths from that folder, each ended by a NUL: what
 * host-gate.sh asks of the base a change is judged against, so a change
 * to any of them runs test:host. The walk is the host's own
 * (host/service/reach.ts), the one a running host fingerprints to know
 * when to restart, so the gate and the host can't count differently.
 *
 *   node scripts/host-reach.ts TREE
 */

import { relative, resolve } from "node:path";
import { hostModules } from "../host/service/reach.ts";

/** Each module the host's program reaches under `tree`, as a path from it. */
export async function reachedIn(tree: string): Promise<string[]> {
	const root = resolve(tree);
	return (await hostModules(root)).map((file) => relative(root, file));
}

if (import.meta.main) {
	const tree = process.argv[2];
	if (tree === undefined || tree === "") {
		process.stderr.write("Name the tree to walk: host-reach.ts TREE\n");
		process.exit(64);
	}
	for (const file of await reachedIn(tree)) process.stdout.write(`${file}\0`);
}
