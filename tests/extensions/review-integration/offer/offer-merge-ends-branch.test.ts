/**
 * A merge through the tool ends the branch it merged.
 *
 * A merged change's branch stood on its remote until somebody came for
 * it, and nobody did: a repository held 218 branches there, 198 of them
 * cut by agents. These drive the merge through the tool against real
 * git and a remote beside the checkout, since what matters is what each
 * is left holding and what the answer says of it.
 */

import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandsWith } from "../../../../extensions/review-integration/commands.ts";
import {
	type AuthoringCapabilities,
	type Change,
	type ChangeFilter,
	clearReviewProviders,
	clearTargetBindings,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import { stateDir } from "../../../../lib/internal/paths.ts";
import {
	keepProposed,
	ownChangesBeside,
} from "../../../../lib/mesh/looks/own-changes.ts";
import { signedInAs, stubProvider } from "../../../support/stub-provider.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const BRANCH = "lane/tidy-the-shelf";
const URL = "https://forge.example/acme/tern/pull/7";
const KEY = "plain-forge:acme/tern";

const CAN_MERGE: AuthoringCapabilities = {
	propose: false,
	proposeStack: false,
	reviewersAt: "never",
	retarget: "never",
	setDraft: false,
	close: false,
	reopen: false,
	merge: true,
	labels: false,
	assignees: false,
	identifies: "login",
	rerunChecks: false,
	refusesWhileEnqueued: false,
	endsMergedBranch: true,
};

const unused = (method: string) => async (): Promise<never> => {
	throw new Error(`this test never asks a provider to ${method}`);
};

let root: string;
let origin: string;
let checkout: string;
let head: string;

const git = (...args: string[]): string =>
	execFileSync("git", args, { encoding: "utf8" }).trim();

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "merge-ends-"));
	// Named as a host names a repository, which is how the checkout's
	// origin is told to be the change's own.
	mkdirSync(join(root, "acme"));
	origin = join(root, "acme", "tern");
	checkout = join(root, "checkout");
	execFileSync("git", ["init", "-q", "--bare", origin]);
	const stamp = "committer Test <test@example.com> 1700000000 +0000";
	execFileSync("git", ["--git-dir", origin, "fast-import", "--quiet"], {
		input: [
			"commit refs/heads/main",
			stamp,
			"data 5",
			"main",
			"",
			`commit refs/heads/${BRANCH}`,
			stamp,
			"data 5",
			"tidy",
			"from refs/heads/main",
			"",
		].join("\n"),
	});
	git("--git-dir", origin, "symbolic-ref", "HEAD", "refs/heads/main");
	git("clone", "-q", origin, checkout);
	git("-C", checkout, "branch", "-q", BRANCH, `origin/${BRANCH}`);
	head = git("-C", checkout, "rev-parse", BRANCH);
});

afterEach(() => {
	clearReviewProviders();
	clearTargetBindings();
	rmSync(root, { recursive: true, force: true });
	rmSync(ownChangesBeside(stateDir("looks")), { recursive: true, force: true });
});

/** The change as its forge reports it. */
function proposal(): Change {
	return {
		ref: {
			provider: "plain-forge",
			repo: { key: KEY },
			id: "7",
			label: "acme/tern#7",
		},
		title: "Tidy the Shelf",
		body: "It was untidy.\n",
		state: "open",
		draft: false,
		author: { id: "somebody" },
		base: "main",
		head: BRANCH,
		headCommit: head,
		url: URL,
	};
}

/**
 * A forge that lands a merge by moving the remote's trunk to the
 * change's head, or only queues it, and lists `open` as the open
 * changes whatever is asked, or can list none; `asked` keeps each
 * filter it was asked by. It says a merged branch is the merge's to
 * end unless `ends` is false.
 */
function forge(
	how: "merges" | "queues" = "merges",
	open: Change[] | "unlisted" = [],
	ends = true,
) {
	const asked: ChangeFilter[] = [];
	const provider = stubProvider({
		id: "plain-forge",
		priority: 50,
		claimRepo: () => ({ key: KEY }),
		claimReference: (input) => ({
			provider: "plain-forge",
			repo: { key: KEY },
			id: input,
			label: `acme/tern#${input}`,
		}),
		capabilities: {
			authoring: ends ? CAN_MERGE : { ...CAN_MERGE, endsMergedBranch: false },
		},
		facets: {
			conversation: signedInAs("somebody"),
			changes: {
				fetch: async () => proposal(),
				diff: unused("diff a change"),
				...(open === "unlisted"
					? {}
					: {
							list: async (_repo: unknown, filter: ChangeFilter) => {
								asked.push(filter);
								return open;
							},
						}),
			},
			authoring: {
				propose: unused("propose a change"),
				edit: unused("edit a change"),
				close: unused("close a change"),
				merge: async () => {
					if (how === "queues") return { kind: "enqueued" as const };
					git("--git-dir", origin, "update-ref", "refs/heads/main", head);
					return { kind: "merged" as const, commit: head };
				},
			},
		},
	});
	return { provider, asked };
}

/** Real commands, in place of the stub's empty answers. */
const REAL = {
	exec: async (command: string, args: string[] = []) => {
		try {
			const { stdout, stderr } = await promisify(execFile)(command, args);
			return { code: 0, stdout, stderr, killed: false };
		} catch (error) {
			const e = error as { code?: number; stdout?: string; stderr?: string };
			return {
				code: typeof e.code === "number" ? e.code : 1,
				stdout: e.stdout ?? "",
				stderr: e.stderr ?? "",
				killed: false,
			};
		}
	},
};

/** Merge the change through the tool, from the checkout, with real git. */
async function merged(): Promise<{ said: string; details: unknown }> {
	const stub = activate();
	runCommandsWith(REAL as never);
	try {
		const answer = (await toolNamed(stub, "review_offer").execute(
			"1",
			{ action: "merge", change: "7", expectedHead: head, repo: checkout },
			undefined,
			undefined,
			HEADLESS,
		)) as { content: { text: string }[]; details: unknown };
		return { said: answer.content[0]?.text ?? "", details: answer.details };
	} finally {
		runCommandsWith(undefined);
	}
}

/** Whether `ref` stands in the repository at `at`. */
function stands(at: string, ref: string): boolean {
	try {
		git("-C", at, "rev-parse", "--verify", "--quiet", ref);
		return true;
	} catch {
		// Git exits non-zero for a ref that is not there.
		return false;
	}
}

/** Keep the change as one a tool on this machine proposed. */
function proposedHere(): void {
	keepProposed(ownChangesBeside(stateDir("looks")), "0193-session", [URL]);
}

describe("merging a change through the tool", () => {
	it("takes its branch from origin and the checkout, and says so in the answer", async () => {
		proposedHere();
		const { provider, asked } = forge();
		registerReviewProvider(provider);

		const { said, details } = await merged();

		expect(said).toContain("acme/tern#7 merged");
		expect(said).toContain(
			`Its branch ${BRANCH} went from origin and from this checkout.`,
		);
		expect(details).toMatchObject({
			merged: true,
			branchEnded: { remote: true, local: true },
		});
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(false);
		// Both ways a change can stand on the branch were asked after.
		expect(asked).toEqual([
			{ state: "open", base: BRANCH },
			{ state: "open", head: BRANCH },
		]);
	});

	it("leaves the branch of a change no tool here put up, and says why", async () => {
		const { provider } = forge();
		registerReviewProvider(provider);

		const { said, details } = await merged();

		expect(said).toContain("acme/tern#7 merged");
		expect(said).toContain(
			`Its branch ${BRANCH} stays, since no record on this machine says a tool here put the change up.`,
		);
		expect(details).toMatchObject({
			merged: true,
			branchEnded: { remote: false, local: false },
		});
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("leaves a branch an open change still stands on", async () => {
		proposedHere();
		const { provider } = forge("merges", [{ ...proposal(), base: BRANCH }]);
		registerReviewProvider(provider);

		const { said } = await merged();

		// Asked twice, by base and by head, and the stub answers one each.
		expect(said).toContain(
			`Its branch ${BRANCH} stays, since 2 open changes are based on it or propose it too.`,
		);
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("leaves the branch where the forge can't list what stands on it", async () => {
		proposedHere();
		const { provider } = forge("merges", "unlisted");
		registerReviewProvider(provider);

		const { said } = await merged();

		expect(said).toContain(
			`Its branch ${BRANCH} stays, since whether an open change is based on it couldn't be read.`,
		);
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("ends nothing, and says nothing of it, where the forge doesn't say a merged branch is the merge's to end", async () => {
		proposedHere();
		const { provider } = forge("merges", [], false);
		registerReviewProvider(provider);

		const { said, details } = await merged();

		expect(said).toContain("acme/tern#7 merged");
		expect(said).not.toContain("Its branch");
		expect(details).not.toHaveProperty("branchEnded");
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("ends nothing for a change a queue has only accepted", async () => {
		proposedHere();
		const { provider } = forge("queues");
		registerReviewProvider(provider);

		const { said, details } = await merged();

		expect(said).toContain("enqueued");
		expect(said).not.toContain("Its branch");
		expect(details).not.toHaveProperty("branchEnded");
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});
});
