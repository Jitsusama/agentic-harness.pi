/**
 * Where this package keeps quests' workspaces: its cache directory,
 * since a workspace holds what a quest can make again or do without,
 * and the backup, Spotlight and the record audit all leave it alone.
 *
 * It lives here rather than in the quest workflow because more than
 * the quest workflow needs it: verification leaves a workspace's
 * scratch files alone, and extensions do not import one another.
 */

import { cacheDir } from "../../paths.ts";

/**
 * Where quests' workspaces live: the folder `PI_QUEST_WORKSPACES`
 * names, as a cloud room names the store its node writes a given
 * quest's scratch in, or the cache folder's, honouring
 * `XDG_CACHE_HOME`.
 */
export function questWorkspacesRoot(): string {
	return process.env.PI_QUEST_WORKSPACES || cacheDir("quest-workspace");
}

/**
 * Where quests' shared folders live, honouring `XDG_CACHE_HOME`: beside
 * the workspaces, never in them, so a share holds only what is put in
 * it, never a `TMPDIR` or a clone, and lies outside the folders a
 * fenced direnv trusts, since a cell on another machine writes in it.
 */
export function questSharesRoot(): string {
	return cacheDir("quest-shares");
}
