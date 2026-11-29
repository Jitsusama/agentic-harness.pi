/**
 * Pre-dispatch and post-dispatch health checks for the
 * subagent runtime.
 *
 * When pi is updated mid-session (e.g. a nix profile
 * upgrade replaces the package, or brew installs a new
 * version over the running one) the parent process keeps
 * running from a path that no longer exists on disk.
 * Subagents spawned with parent-derived extension paths
 * fail to load and crash with `ENOENT` on a path inside
 * `/.pi/pkg/pi-X.Y.Z/`. The condition is session-fatal:
 * no retry succeeds until the user restarts pi.
 *
 * This module provides two complementary detectors so the
 * dispatcher can replace the misleading "retry" hint with
 * a clear "restart pi" advisory:
 *
 *   - `createSubagentHealthCheck` probes the running pi
 *     install paths before dispatch. The default instance
 *     is bound to the resolved parent install (the node
 *     binary and the entry script, dereferenced) and
 *     `fs.existsSync`; tests inject fakes.
 *
 *   - `detectStaleInstallInStderr` matches the ENOENT
 *     shape every failing subagent emits and returns the
 *     same actionable message. Catches paths the
 *     pre-dispatch probe doesn't know about (extension
 *     resolution, native binaries, etc.).
 */

import { existsSync } from "node:fs";
import {
	getParentPiInstall,
	getParentPiInstallWith,
	type HoldsPackage,
	type PiInstall,
} from "./install.ts";

/**
 * Stable prefix every consumer can grep on to detect the
 * stale-runtime warning. Downstream summary renderers use
 * this to swap the per-reviewer retry hint for a single
 * session-level advisory.
 */
export const STALE_RUNTIME_WARNING_PREFIX = "Pi runtime stale:";

/** Structured error describing a stale subagent runtime. */
export interface SubagentRuntimeError {
	readonly path: string;
	readonly message: string;
}

/** Dependencies for `createSubagentHealthCheck`. */
export interface SubagentHealthDeps {
	/** Every install path that must exist for dispatch to succeed. */
	readonly paths: readonly string[];
	readonly exists: (path: string) => boolean;
}

/**
 * Build a health check bound to captured runtime paths.
 *
 * The check caches only a *failure*: once an install path
 * is found missing, the answer is fixed, because pi cannot
 * restore a deleted nix store entry (or brew cellar entry)
 * without restarting itself. While the paths are all
 * present it re-probes on every dispatch, so a deletion
 * that lands mid-session (the exact scenario this module
 * exists for) is caught on the next dispatch rather than
 * masked by a stale "healthy" memo. The probe is a handful
 * of `existsSync` calls, cheap enough to run per dispatch.
 */
export function createSubagentHealthCheck(
	deps: SubagentHealthDeps,
): () => SubagentRuntimeError | null {
	let cachedError: SubagentRuntimeError | undefined;
	return () => {
		if (cachedError !== undefined) return cachedError;
		const missing = deps.paths.find((path) => !deps.exists(path));
		if (missing === undefined) return null;
		cachedError = {
			path: missing,
			message:
				`${STALE_RUNTIME_WARNING_PREFIX} the running pi install at ` +
				`\`${missing}\` no longer exists on disk. Pi was likely ` +
				"updated (nix gc, brew upgrade, etc.) mid-session; restart pi to " +
				"load the new binary. Subagent dispatch will fail until you do.",
		};
		return cachedError;
	};
}

/**
 * The check production dispatch runs, against the running pi's install
 * as it reads at this dispatch: the startup snapshot, healed when its
 * package folder has gone and the entry script's own package stands in
 * (see `getParentPiInstall`). Read each time rather than at module
 * load, so a healed reading passes and one gone since is named.
 */
export function checkSubagentRuntime(): SubagentRuntimeError | null {
	return runtimeErrorOf(getParentPiInstall());
}

/**
 * {@link checkSubagentRuntime}, with `holdsPackage` saying which folder
 * is a package's root on the heal's walk up from the entry script, as
 * `getParentPiInstallWith` says. For tests, by direct import.
 */
export function checkSubagentRuntimeWith(
	holdsPackage: HoldsPackage,
): SubagentRuntimeError | null {
	return runtimeErrorOf(getParentPiInstallWith(holdsPackage));
}

/** The first of `install`'s paths gone from disk, or null when all stand. */
function runtimeErrorOf(install: PiInstall): SubagentRuntimeError | null {
	return createSubagentHealthCheck({
		paths: [install.node, install.entry, install.packageDir].filter(
			(p): p is string => typeof p === "string" && p.length > 0,
		),
		exists: existsSync,
	})();
}

/**
 * Pattern that matches the canonical "stale pi install"
 * ENOENT shape: an absolute path containing `.pi/pkg/pi-`
 * followed by a semver-shaped version segment. Reliable
 * across Node's stderr formatting and pi's own error
 * surfaces because the directory naming convention is
 * stable.
 */
const STALE_PI_PKG_PATH =
	/ENOENT[^\n]*?(['"`])?(\S*?\.pi\/pkg\/pi-\d+\.\d+\.\d+[^\s'"`)]*)/;

/**
 * Detect the stale-install signature in a subagent's
 * stderr and return an actionable message.
 *
 * Returns null when the stderr doesn't match, so callers
 * fall back to the regular non-zero-exit warning shape.
 */
export function detectStaleInstallInStderr(stderr: string): string | null {
	if (!stderr) return null;
	const match = STALE_PI_PKG_PATH.exec(stderr);
	if (!match) return null;
	const path = match[2];
	return (
		`${STALE_RUNTIME_WARNING_PREFIX} subagent crashed loading \`${path}\`, ` +
		"which no longer exists. Pi was likely updated mid-session; restart pi " +
		"to recover. Retrying will keep failing until you do."
	);
}
