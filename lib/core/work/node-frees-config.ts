/**
 * The `work` section's switch for the node's word freeing a tree.
 *
 * A node says a session ended and that it watched it leave, and a tree
 * a quest claims until spent is taken by that word. What a node reads
 * of a leaving has been wrong before: a build older than the fix for
 * a look that read nothing says a leaving it never saw. Nothing in a
 * reader's answer says which build its node runs, so the machine's
 * owner says it: the word frees only where the package config turns
 * this on, and everywhere else it keeps trees and frees none. Off is
 * the default, so a machine nobody has judged takes what it took
 * before.
 *
 * It is read from the home folder's settings alone, never from where
 * `XDG_CONFIG_HOME` points: the fence keeps the home folder's settings
 * read-only to every command and no other folder a config home may
 * name, so a switch read from one could be written by a command. A
 * machine whose settings live elsewhere leaves it off.
 */

import { homedir } from "node:os";
import { loadPackageConfig } from "../../internal/config/loader.ts";
import { packageConfigPath } from "../../internal/paths.ts";
import { isRecord } from "../../internal/record.ts";
import { WORK_SLUG } from "./fetch-rule-config.ts";

/** The `work` section's key that lets the node's word free a tree. */
export const NODE_WORD_FREES_KEY = "nodeWordFrees";

/** What the sweep's line says where the switch is off. */
export const SWITCHED_OFF = `the package config's ${WORK_SLUG}.${NODE_WORD_FREES_KEY} isn't true on this machine`;

/** The file the switch is read from, under `home`. */
export function nodeWordFreesFile(home: string = homedir()): string {
	return packageConfigPath({}, home);
}

/**
 * Whether the config under `home` lets the node's word free a tree:
 * only where the `work` section says exactly `true`.
 */
export async function nodeWordFreesOn(
	home: string = homedir(),
): Promise<boolean> {
	const loaded = await loadPackageConfig(nodeWordFreesFile(home));
	if (!loaded.ok) return false;
	const section = loaded.config.sections[WORK_SLUG];
	return isRecord(section) && section[NODE_WORD_FREES_KEY] === true;
}
