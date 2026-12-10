/**
 * The `work` section's switch for the node's word freeing a tree
 * outright.
 *
 * A node says a session ended and that it watched it leave, and a tree
 * a quest claims until spent is taken by that word. What a node reads
 * of a leaving has been wrong before: a build older than the fix for
 * a look that read nothing says a leaving it never saw. Nothing in a
 * reader's answer says which build its node runs, so the machine's
 * owner says it: the word takes a tree outright only where the
 * package config turns this on. Off is the default, so a machine
 * nobody has judged takes outright what it took before.
 *
 * It guards the outright take and no more. A sweep that paces its
 * removals puts the work of a claimed tree aside by the node's whole
 * word with this off as with it on (sweep.ts): the tree leaves its
 * folder, and all it held stands under a ref it comes back whole
 * from, so a wrong word there costs a restore and no work. No setting
 * stops that road.
 *
 * It is read from the home folder's settings alone, never from where
 * `XDG_CONFIG_HOME` points: the fence keeps the home folder's settings
 * read-only to every command, and pi's folder in a config home named
 * elsewhere only on Linux, only for the pi that laid the fence and not
 * past a link a command can swap (`fence-config-home.ts`), which is
 * too little for a switch that removes trees: read from one, it could
 * be written by a command. A machine whose settings live elsewhere
 * leaves it off. The fence keeps
 * that entry of the home folder and not where a link in it leads, so
 * the file must truly lie under it: a home whose settings, or whose
 * config, are a link into another folder leaves it off as well.
 *
 * The home folder is this process's own, as the fence that guards it
 * reads it. The package config's other settings are still read by the
 * config home; this is the one that lets a tree be removed with
 * nothing of it put aside.
 */

import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, sep } from "node:path";
import { loadPackageConfig } from "../../internal/config/loader.ts";
import { packageConfigPath } from "../../internal/paths.ts";
import { isRecord } from "../../internal/record.ts";
import { WORK_SLUG } from "./fetch-rule-config.ts";

/** The `work` section's key that lets the node's word free a tree. */
export const NODE_WORD_FREES_KEY = "nodeWordFrees";

/** What the sweep's line says where the switch is off. */
export const SWITCHED_OFF = `${WORK_SLUG}.${NODE_WORD_FREES_KEY} isn't true in ${nodeWordFreesFile("~")} on this machine`;

/**
 * The home folder's entry the file lies under, which the fence keeps
 * read-only (`READ_ONLY` in lib/internal/fence/fence-home.ts).
 */
const SETTINGS = ".config";

/**
 * The file the switch is read from, under `home`: the package config
 * with no config home named, so none is honoured.
 */
export function nodeWordFreesFile(home: string = homedir()): string {
	return packageConfigPath({}, home);
}

/**
 * Whether the config under `home` lets the node's word free a tree:
 * only where the `work` section says exactly `true`, in a file that
 * truly lies under the home folder's settings. A config that can't be
 * read, is reached through a link out of them, or says anything else
 * leaves it off.
 */
export async function nodeWordFreesOn(
	home: string = homedir(),
): Promise<boolean> {
	const file = nodeWordFreesFile(home);
	if (!(await liesUnderSettings(file, home))) return false;
	const loaded = await loadPackageConfig(file);
	if (!loaded.ok) return false;
	const section = loaded.config.sections[WORK_SLUG];
	return isRecord(section) && section[NODE_WORD_FREES_KEY] === true;
}

/**
 * Whether `file`, every link on the way followed, lies under the
 * settings entry of `home` as that truly lies; not where either can't
 * be resolved.
 */
async function liesUnderSettings(file: string, home: string): Promise<boolean> {
	try {
		const settings = join(await realpath(home), SETTINGS);
		return (await realpath(file)).startsWith(settings + sep);
	} catch {
		return false;
	}
}
