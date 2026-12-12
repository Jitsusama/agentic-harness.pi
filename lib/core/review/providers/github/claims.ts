/**
 * What GitHub recognizes as one of its own.
 *
 * Pure pattern matching, deliberately separate from anything
 * that runs a command, because claiming happens on every
 * resolution and must stay cheap. The Graphite URL is included
 * because it is a different view onto the same pull request,
 * not a different backend.
 */

import type { ChangeRef, RepoLocator } from "../../change.ts";
import type { RepoProbe } from "../../provider.ts";

/** Provider id, used as the prefix of every repo key it mints. */
export const GITHUB_PROVIDER_ID = "github";

const PULL_URL = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/;
const GRAPHITE_URL =
	/^https?:\/\/app\.graphite\.com\/github\/pr\/([^/]+)\/([^/]+)\/(\d+)/;
const SHORT_FORM = /^([^/\s]+)\/([^/#\s]+)#(\d+)$/;
const BARE_NUMBER = /^#?(\d+)$/;

const HTTPS_REMOTE =
	/^https?:\/\/(?:[^@]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/;
const SSH_REMOTE = /^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/;

/** The repo key GitHub uses: `github:owner/repo`. */
export function githubRepoKey(owner: string, repo: string): string {
	return `${GITHUB_PROVIDER_ID}:${owner}/${repo}`;
}

/** Owner and repo from a GitHub remote URL, if it is one. */
export function ownerRepoFromRemote(
	remoteUrl: string,
): { owner: string; repo: string } | null {
	const [, owner, repo] =
		HTTPS_REMOTE.exec(remoteUrl) ?? SSH_REMOTE.exec(remoteUrl) ?? [];
	return owner !== undefined && repo !== undefined ? { owner, repo } : null;
}

/** Owner and repo from a repo key this provider minted. */
export function ownerRepoFromKey(
	key: string,
): { owner: string; repo: string } | null {
	const prefix = `${GITHUB_PROVIDER_ID}:`;
	if (!key.startsWith(prefix)) return null;
	const [owner, repo] = key.slice(prefix.length).split("/");
	return owner && repo ? { owner, repo } : null;
}

function change(owner: string, repo: string, number: string): ChangeRef {
	return githubChange({ key: githubRepoKey(owner, repo) }, number);
}

/**
 * The richer of two locators for the same repo.
 *
 * A reference written out in full carries an owner and a name and nothing
 * else, so it used to describe the repo as a key alone even when the
 * caller was standing in a checkout of it. Anything wanting the working
 * copy then had nowhere to look: a round asking for a snapshot pinned to
 * the commit under review was refused for a repo with "neither a local
 * checkout nor a remote", and reviewers silently read the mutable
 * directory they happened to be in instead.
 *
 * Only ever the same repo. Keys are compared before anything is borrowed,
 * because standing in one checkout says nothing about where a different
 * repo lives, and quietly attaching the wrong path would have a round
 * review the wrong code.
 */
function enriched(named: RepoLocator, probed?: RepoLocator): RepoLocator {
	if (!probed || probed.key !== named.key) return named;
	return {
		...named,
		...(probed.remoteUrl === undefined ? {} : { remoteUrl: probed.remoteUrl }),
		...(probed.localPath === undefined ? {} : { localPath: probed.localPath }),
	};
}

/**
 * A reference to a pull request in a repo this provider
 * already identified. Every GitHub reference is built here, so
 * one place decides how a pull request is spelled: the way a
 * person writes it, which is also what `gh` accepts back.
 */
export function githubChange(repo: RepoLocator, id: string): ChangeRef {
	const owned = ownerRepoFromKey(repo.key);
	return {
		provider: GITHUB_PROVIDER_ID,
		repo,
		id,
		label: owned ? `${owned.owner}/${owned.repo}#${id}` : `${repo.key}#${id}`,
	};
}

/**
 * Recognize a reference. A bare number needs a repo to belong
 * to, and only counts when that repo is one of GitHub's: a
 * number typed while standing in another host's checkout is not a
 * GitHub pull request.
 */
export function claimGitHubReference(
	input: string,
	repo?: RepoLocator,
): ChangeRef | null {
	const trimmed = input.trim();

	// Each explicit form is told what the caller is standing in, so a
	// reference to the repo around you knows where that repo is on disk.
	const here = (named: ChangeRef): ChangeRef => ({
		...named,
		repo: enriched(named.repo, repo),
	});

	const named =
		changeFrom(PULL_URL.exec(trimmed)) ??
		changeFrom(GRAPHITE_URL.exec(trimmed)) ??
		changeFrom(SHORT_FORM.exec(trimmed));
	if (named) return here(named);

	const [, number] = BARE_NUMBER.exec(trimmed) ?? [];
	if (number === undefined || !repo) return null;
	const owned = ownerRepoFromKey(repo.key);
	// Enriched like the rest. This form reads the repo off the probe to
	// understand the number at all, and then threw the rest of it away by
	// rebuilding the locator from the owner and name it had just read.
	return owned ? here(change(owned.owner, owned.repo, number)) : null;
}

/** The change a match of an explicit form names by its owner, repo and number. */
function changeFrom(match: RegExpExecArray | null): ChangeRef | null {
	const [, owner, repo, number] = match ?? [];
	return owner !== undefined && repo !== undefined && number !== undefined
		? change(owner, repo, number)
		: null;
}

/** Recognize a checkout by its remotes. */
export function claimGitHubRepo(probe: RepoProbe): RepoLocator | null {
	for (const remoteUrl of probe.remoteUrls ?? []) {
		const owned = ownerRepoFromRemote(remoteUrl);
		if (!owned) continue;
		return {
			key: githubRepoKey(owned.owner, owned.repo),
			remoteUrl,
			...(probe.repoRoot ? { localPath: probe.repoRoot } : {}),
		};
	}
	return null;
}

/**
 * Who GitHub attributes content to once its author is gone.
 *
 * A deleted account comes back as a null author, and GitHub itself
 * reassigns that content to the ghost user, so this is reporting
 * what the forge says rather than filling a hole with a guess.
 */
export const GHOST = "ghost";
