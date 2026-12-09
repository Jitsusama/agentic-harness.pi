/**
 * The note a sweep keeps while one tree's work is being put aside.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HeldTree } from "./broker.ts";
import type { MovedAside } from "./sweep-take.ts";

/** The note's name, beside the sweep's lock. */
export const ASIDE_GOING = "aside-going.json";

/** Why a tree a run ended on, part way through putting aside, is kept. */
export const CAME_HOME =
	"a run ended while its work was being put aside; it is back where it was";

/** A tree whose work is being put aside: its record, and where it is. */
export interface GoingAside {
	tree: HeldTree;
	moved: MovedAside;
}

/** Note in `dir` that `going` is being put aside. */
export function noteGoing(dir: string, going: GoingAside): void {
	writeFileSync(join(dir, ASIDE_GOING), JSON.stringify(going));
}
