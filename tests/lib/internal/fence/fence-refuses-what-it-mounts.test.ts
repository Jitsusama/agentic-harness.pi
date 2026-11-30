/**
 * The fence's two models of where a command may write kept as one:
 * every place `fenceArgs` lays read-only, and no later mount lays
 * writable again, `fenceRefusesWrite` refuses too. A Mac's strict grant
 * is withheld on the second's word alone (fence-run.ts), so were the two
 * to drift apart a grant could reopen what a mount keeps (ISXEG8, on
 * #2563).
 */

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type FencePlace,
	fenceArgs,
	fenceRefusesWrite,
} from "../../../../lib/internal/fence/fence.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { mountsOf } from "../../../../lib/internal/fence/fence-pins.ts";

const HOME = "/home/someone";

/** A disk where every path is a folder but a git folder, the home holding `entries`. */
const disk: Disk = {
	kind: (path) => (path.split("/").includes(".git") ? undefined : "folder"),
	entries: (folder) =>
		folder === HOME
			? [
					"src",
					"world",
					".cache",
					".local",
					".pi",
					".config",
					".ssh",
					".bashrc",
				]
			: [],
};

const scratches = join(HOME, ".cache/pi/agentic-harness.pi/quest-workspace");
const shares = join(HOME, ".cache/pi/agentic-harness.pi/quest-shares");

const place: FencePlace = {
	home: HOME,
	runtimeDir: "/run/user/1000",
	scratch: { root: scratches, own: join(scratches, "QEST-1") },
	share: { root: shares, own: join(shares, "QEST-1") },
};

/** Where each mount lands, as the last mount laid there leaves it. */
function lastAt(args: readonly string[]): Map<string, string> {
	const left = new Map<string, string>();
	for (const mount of mountsOf(args)) {
		if (mount.to) left.set(mount.to, mount.option);
	}
	return left;
}

describe("what the fence mounts read-only, it refuses to write", () => {
	const left = lastAt(fenceArgs(place, disk));
	const readOnly = [...left]
		.filter(([, option]) => option.startsWith("--ro-bind"))
		.map(([to]) => to)
		.filter((to) => to === HOME || to.startsWith(`${HOME}/`));

	it("lays some read-only in the home, so the walk below reads something", () => {
		expect(readOnly.length).toBeGreaterThan(3);
	});

	it.each(readOnly)("refuses a write in %s", (to) => {
		expect(
			fenceRefusesWrite(join(to, "probe"), place, disk),
			"a read-only mount in the home is refused",
		).toBe(true);
	});
});
