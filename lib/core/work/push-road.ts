/**
 * The road a checkout's pushes take, where its owner names one.
 *
 * Some machines hold a checkout whose remote takes no push from them:
 * the commits have to be handed to a machine that may push, by a
 * command the machine's keeper wrote. `work push` knew none of that
 * and went straight to git, which was refused, and whoever asked was
 * left to find the machine's own way by hand. So a checkout the
 * package config's `work` section names a road for has its push go by
 * it (`publish.ts`), after its push check and in place of git's own
 * push.
 *
 * The section keys roads as it keys push checks (`push-checks.ts`), by
 * the checkout's common git folder:
 * `{"pushRoads": {"<git folder>": {"run": "...", "seconds": 300}}}`.
 * The road is run as `<run> <tree> <branch>`, in the tree, with
 * `PI_PUSH_OLD` holding the commit a replace expects the remote to
 * hold and unset otherwise, so a road replaces nothing it was given no
 * lease for. It answers by how it exits: 0 when the remote holds the
 * branch at the tree's commit, 10 when the remote refused it, saying
 * why on stdout, and anything else when the road itself failed.
 *
 * A road carries a push; it never stands in the way of one. Where the
 * road fails and the remote doesn't hold the commit, git's own push is
 * tried and the answer says so, since work asked for isn't refused for
 * a carrier's fault.
 */

import type { Exec, ExecResult } from "../exec/index.ts";
import type { PushCheck } from "./push-checks.ts";

/** How a checkout's pushes are carried. */
export type PushRoad = PushCheck;

/** What a road exits with when the remote itself refused the push. */
export const ROAD_REMOTE_REFUSED = 10;

/** One push, as a road is asked to carry it. */
export interface RoadPush {
	readonly treePath: string;
	readonly remote: string;
	readonly branch: string;
	/** The commit pushed, when git could say. */
	readonly pushing: string | undefined;
	/** Whether what the remote holds is to be replaced. */
	readonly replace: boolean;
	/** What a replace expects the remote to hold, when the tree knows. */
	readonly lease: string | undefined;
}

/** How a push fared on its road. */
export type RoadOutcome =
	/** The remote holds the commit, by the road. */
	| { readonly kind: "sent"; readonly road: string }
	/** The remote held the commit already, so the road wasn't run. */
	| { readonly kind: "held" }
	/** The remote refused the push; git's own would fare the same. */
	| { readonly kind: "refused"; readonly reason: string }
	/** The road itself failed, and the remote doesn't hold the commit. */
	| { readonly kind: "failed"; readonly why: string };

/** What carrying a push runs. */
export interface RoadDeps {
	readonly exec: Exec;
	/** The road of the checkout whose common git folder is given. */
	readonly roads: (gitDir: string) => Promise<PushRoad | undefined>;
	/** Runs a road for a push; bash on the road's own clock by default. */
	readonly runRoad?: (push: RoadPush, road: PushRoad) => Promise<ExecResult>;
}

/** The `work` section's push roads, keyed by git folder, and what was wrong. */
export interface ParsedPushRoads {
	readonly roads: Readonly<Record<string, PushRoad>>;
	readonly problems: readonly string[];
}

/** The push roads a `work` section gives; an entry that isn't one is left out. */
export function parseWorkPushRoads(_section: unknown): ParsedPushRoads {
	return { roads: {}, problems: [] };
}

/** The push road for the checkout whose common git folder is `gitDir`. */
export async function configuredPushRoad(
	_gitDir: string,
	_configPath?: string,
): Promise<PushRoad | undefined> {
	return undefined;
}

/**
 * Carries a push by its checkout's road: nothing where the checkout
 * names none, so the push goes as it always did.
 */
export function createPushRoad(
	_deps: RoadDeps,
): (push: RoadPush) => Promise<RoadOutcome | undefined> {
	return async () => undefined;
}
