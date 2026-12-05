/**
 * What a host's own program reaches: every module it loads through
 * relative imports, from the entries a unit starts. A running host
 * fingerprints these to know when to restart (host/service/
 * what-starts.ts), and the merge gate asks the same walk which changed
 * paths are a host's (host-gate.sh), so the two can't count
 * differently.
 *
 * The walk is here, among the gate's scripts, and imports nothing of
 * the package: a gate laid out for another machine's commit holds
 * scripts/ alone (gate-there-run.sh), and runs before any package is
 * installed.
 *
 * Run by itself it prints the modules of the harness tree named, as
 * paths from that tree, each ended by a NUL:
 *
 *   node scripts/host-reach.ts TREE
 */

import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";

/**
 * The host program, from a version's root: the entry a unit starts,
 * which starts the stripped-source cache before it runs the program,
 * and the program itself, which a unit written before that entry
 * starts directly.
 */
const HOST_ENTRIES = ["scripts/pi-host.mjs", "scripts/pi-host.ts"] as const;

/**
 * A module's relative imports, each a static import or re-export that
 * isn't type-only, a side-effect import, or a dynamic import of a
 * literal. Type-only imports vanish as node strips types, so a change to
 * a module only they reach changes nothing the host runs.
 */
const IMPORTS = [
	/(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?[^;'"]*?\sfrom\s*["'](\.{1,2}\/[^"']+)["']/g,
	/(?:^|[\n;])\s*import\s*()["'](\.{1,2}\/[^"']+)["']/g,
	/\bimport\(\s*()["'](\.{1,2}\/[^"']+)["']\s*\)/g,
] as const;

/** Every module the host program under `root` reaches, in a stable order. */
export async function hostModules(root: string): Promise<string[]> {
	const seen = new Set<string>();
	const waiting = HOST_ENTRIES.map((entry) => resolve(root, entry));
	for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
		if (seen.has(file)) continue;
		seen.add(file);
		let text: string;
		try {
			text = await readFile(file, "utf8");
		} catch {
			// A module the program names but the version lacks: kept in the
			// list, so its absence is part of the fingerprint.
			continue;
		}
		for (const specifier of relativeImports(text))
			waiting.push(resolve(dirname(file), specifier));
	}
	return [...seen].sort();
}

/** The relative specifiers a module imports at runtime. */
export function relativeImports(text: string): string[] {
	const found: string[] = [];
	for (const pattern of IMPORTS)
		for (const match of text.matchAll(pattern)) {
			const [, typeOnly, specifier] = match;
			if (!typeOnly && specifier) found.push(specifier);
		}
	return found;
}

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
