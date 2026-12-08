/**
 * The runtime folder the fence lays, as every reader of it must judge it.
 * Its own module because the fence, the file tools' refusals and a
 * machine's grants all start from `XDG_RUNTIME_DIR` and must agree on
 * which folder it names: the kernel reads `/run/user/1000/` and
 * `/srv//run` as `/run/user/1000` and `/srv/run`, so a reader comparing
 * the raw value would miss the folder the fence empties, and a grant
 * could then name it. A relative value names no folder at all (the XDG
 * spec says to ignore one), so it is read as unset, as a pi started
 * from ssh without one is.
 */

import { isAbsolute, normalize } from "node:path";

/**
 * `named` in its plainest absolute form, without a doubled, dotted or
 * trailing slash, or none when it is unset, relative or the root.
 */
export function plainRuntimeDir(named: string | undefined): string | undefined {
	if (named === undefined || !isAbsolute(named)) return undefined;
	const plain = normalize(named).replace(/\/+$/, "");
	return plain === "" ? undefined : plain;
}

/**
 * The folders a Mac's node keeps its holds in, to close to a fenced
 * command and to pi's file tools in a fenced session.
 */
export function macNodeFolders(
	_env: NodeJS.ProcessEnv,
	_runtimes?: () => readonly (string | undefined)[],
): readonly string[] {
	return [];
}

/** The runtime folder `env` names, as the fence lays it, or none. */
export function fenceRuntimeDir(env: {
	readonly XDG_RUNTIME_DIR?: string;
}): string | undefined {
	return plainRuntimeDir(env.XDG_RUNTIME_DIR);
}
