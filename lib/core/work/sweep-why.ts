/**
 * Why the sweep took a tree by its first rule, said of every take.
 *
 * A take from a live session, a lost clone's and a stopped removal
 * each said why, and one whose every session had ended said nothing:
 * its line named a path. On 5 December three named worktrees taken so
 * read as a loss until the source was read. So every take carries its
 * reason from where it is made, each saying only what that rule read,
 * and none is filled in where the log is written: a reason given there
 * would vouch for whatever rule forgot its own.
 */

/** What the first rule read of a tree before anything else. */
const ENDED = "every session its record named had ended";

/**
 * What git's status said of a tree before it went, and no more: status
 * isn't asked of files git ignores, which the commit read chooses, so
 * the sentence says they went rather than that there were none.
 */
const CLEAN =
	"git's status showed no uncommitted change or untracked file, and files git ignores went with it";

/**
 * A git worktree on a branch. The branch stays in its checkout to recut
 * it at, unless origin's trunk holds all of it, when the branch goes
 * too and the entry says so; its other fields say what else holds it.
 * Said of the commit it stood at, which is what every such rule read:
 * a commit its HEAD once stood at and left is in its reflog, which
 * goes, and only the rule for a branch no remote holds reads that.
 */
export const ENDED_ON_BRANCH = `${ENDED}; ${CLEAN}; the commit it stood at stays on its branch in its checkout, or on origin's trunk where the branch went too`;

/** A git worktree on no branch, as a snapshot is cut, at a commit a ref holds. */
export const ENDED_AT_HELD_COMMIT = `${ENDED}; ${CLEAN}; trunk, a branch or a tag holds the commit it stood at`;

/**
 * A snapshot still at the commit it was cut at, which no branch or tag
 * holds: most are a pull request's head from before a rebase. The
 * entry names the commit, so whoever wants it knows what to look for.
 */
export const ENDED_AT_PIN = `${ENDED}; ${CLEAN}; it stood at the commit it was cut at, which no branch or tag holds`;

/**
 * A git worktree holding work no commit, branch or remote did, which
 * was put aside whole under a ref of its repository before it went:
 * every file but what a build makes again, what was staged apart from
 * what was not, and each commit only its reflog held. The entry names
 * the ref, whose commit says how to bring the tree back.
 */
export const ENDED_PUT_ASIDE = `${ENDED}; the work only it held was put aside whole under the ref this names, and git read the tree as holding nothing more before it went`;

/**
 * The word a claimed tree's work went aside by: what the node's
 * reader said of every record of it, held to as node-frees.ts holds
 * a word that frees, with nothing weighed where it said less.
 */
export const CLAIM_SPENT_BY_NODE =
	"the machine's node said every session it was cut for had ended, and that it watched each one leave";

/**
 * A git worktree a quest claimed, whose claim the node's word counted
 * spent: its work was put aside whole as {@link ENDED_PUT_ASIDE}
 * says, whatever it held, a branch or a commit no remote holds among
 * it. The entry names the ref and the quests that claimed it.
 */
export const ENDED_CLAIM_PUT_ASIDE = `${ENDED}; a quest claimed it, and ${CLAIM_SPENT_BY_NODE}; its work was put aside whole under the ref this names, and git read the tree as holding nothing more before it went`;

/**
 * Another provider's tree, which the sweep read only as still for a
 * day: what it holds is judged by the provider that cut it, named so
 * a wrong take says whose judgement it was.
 */
export function endedByProvider(provider: string): string {
	return `${ENDED}; it stood still for a day, and ${provider}, which cut it, found nothing in it that would be lost`;
}

/**
 * Another provider's tree whose removal an earlier run began and
 * didn't finish. Nothing was judged this run, and its sessions need
 * not have ended: the removal that stopped may have been a take from a
 * session still open.
 */
export function stoppedRemoval(provider: string): string {
	return `a removal of it through ${provider} had stopped part way and no session took it up since, so it was finished without being judged again`;
}
