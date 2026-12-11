/**
 * A close through the tool ends the branch it closed, and a reopen
 * puts it back.
 *
 * A closed change's branch stood on its remote as a merged one's did
 * until the merge learned to end its own: nobody came for it. A closed
 * change's commits are on no trunk, so the branch goes only where the
 * change's host keeps them under a ref of its own. These drive both
 * acts through the tool against real git and a remote beside the
 * checkout.
 */

import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCommandsWith } from "../../../../extensions/review-integration/commands.ts";
import {
	type AuthoringCapabilities,
	type Change,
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

// Each case runs some twenty real git commands, more than the default
// five seconds allow on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

const BRANCH = "lane/tidy-the-shelf";
const URL = "https://forge.example/acme/tern/pull/7";
const KEY = "plain-forge:acme/tern";

/** Where the forge here keeps a change's head, whatever its branch does. */
const KEPT = "refs/pull/7/head";

const CAN_CLOSE: AuthoringCapabilities = {
	propose: false,
	proposeStack: false,
	reviewersAt: "never",
	retarget: "never",
	setDraft: false,
	close: true,
	reopen: true,
	merge: false,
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
	root = mkdtempSync(join(tmpdir(), "close-ends-"));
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
	git("--git-dir", origin, "update-ref", KEPT, head);
});

afterEach(() => {
	clearReviewProviders();
	clearTargetBindings();
	rmSync(root, { recursive: true, force: true });
	rmSync(ownChangesBeside(stateDir("looks")), { recursive: true, force: true });
});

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

/** What a forge here does beyond closing and opening one change. */
interface Forge {
	/** It says a change's branch is not the tool's to end. */
	readonly endsNone?: true;
	/** It keeps a change's head under no ref of its own. */
	readonly keepsNone?: true;
	/** It fails when asked which ref it keeps. */
	readonly keptThrows?: true;
	/** It refuses to open a change again, whatever its branch. */
	readonly opensNone?: true;
	/** Where the change stands at first; open, unless said. */
	readonly state?: Change["state"];
}

/**
 * A forge with one change, open until closed. It keeps the change's
 * head under a ref of the change's own, and opens a closed change
 * again only where its branch is on the remote, as a real forge does;
 * `opened` counts the times it was asked to.
 */
function forge(more: Forge = {}) {
	let state: Change["state"] = more.state ?? "open";
	const seen = { opened: 0 };
	const proposal = (): Change => ({
		ref: {
			provider: "plain-forge",
			repo: { key: KEY },
			id: "7",
			label: "acme/tern#7",
		},
		title: "Tidy the Shelf",
		body: "It was untidy.\n",
		state,
		draft: false,
		author: { id: "somebody" },
		base: "main",
		head: BRANCH,
		headCommit: head,
		url: URL,
	});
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
			authoring: more.endsNone
				? { ...CAN_CLOSE, endsMergedBranch: false }
				: CAN_CLOSE,
		},
		facets: {
			conversation: signedInAs("somebody"),
			changes: {
				fetch: async () => proposal(),
				diff: unused("diff a change"),
				list: async () => [],
			},
			authoring: {
				propose: unused("propose a change"),
				edit: unused("edit a change"),
				merge: unused("merge a change"),
				close: async () => {
					state = "closed";
				},
				reopen: async () => {
					seen.opened += 1;
					if (more.opensNone) {
						throw new Error("HTTP 403: reopening is not allowed here");
					}
					if (!stands(origin, `refs/heads/${BRANCH}`)) {
						throw new Error("HTTP 422: the branch was deleted");
					}
					state = "open";
				},
				...(more.keepsNone ? {} : { keptHead: () => keptBy(more) }),
			},
		},
	});
	return { provider, seen };
}

/** The ref the forge says it keeps, or its failing to say. */
function keptBy(more: Forge): string {
	if (more.keptThrows) throw new Error("the forge's kept ref is not known");
	return KEPT;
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

/** Close or reopen the change through the tool, from the checkout. */
async function did(
	action: "close" | "reopen",
): Promise<{ said: string; details: unknown }> {
	const stub = activate();
	runCommandsWith(REAL as never);
	try {
		const answer = (await toolNamed(stub, "review_offer").execute(
			"1",
			{ action, change: "7", repo: checkout },
			undefined,
			undefined,
			HEADLESS,
		)) as { content: { text: string }[]; details: unknown };
		return { said: answer.content[0]?.text ?? "", details: answer.details };
	} finally {
		runCommandsWith(undefined);
	}
}

/** Keep the change as one a tool on this machine proposed. */
function proposedHere(): void {
	keepProposed(ownChangesBeside(stateDir("looks")), "0193-session", [URL]);
}

describe("closing a change through the tool", () => {
	it("takes its branch from origin, keeps the checkout's own, and says so in the answer", async () => {
		proposedHere();
		registerReviewProvider(forge().provider);

		const { said, details } = await did("close");

		expect(said).toContain("acme/tern#7 closed.");
		expect(said).toContain(
			`Its branch ${BRANCH} (${head.slice(0, 12)}) went from origin, which keeps its commits under ${KEPT}; a reopen through this tool puts it back. This checkout's own stays, since nothing merged it.`,
		);
		expect(details).toMatchObject({
			branchEnded: { remote: true, local: false },
		});
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(stands(origin, KEPT), "what the forge keeps").toBe(true);
		expect(stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("leaves the branch of a change no tool here put up, and says why", async () => {
		registerReviewProvider(forge().provider);

		const { said } = await did("close");

		expect(said).toContain("acme/tern#7 closed.");
		expect(said).toContain(
			`Its branch ${BRANCH} stays, since no record on this machine says a tool here put the change up.`,
		);
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("leaves the branch where the forge keeps a closed change's commits under no ref of its own", async () => {
		proposedHere();
		registerReviewProvider(forge({ keepsNone: true }).provider);

		const { said } = await did("close");

		expect(said).toContain(
			`Its branch ${BRANCH} stays, since its host keeps a closed change's commits under no ref of its own, and nothing merged them.`,
		);
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("ends nothing, and says nothing of it, where the forge says a branch is not the tool's to end", async () => {
		proposedHere();
		registerReviewProvider(forge({ endsNone: true }).provider);

		const { said, details } = await did("close");

		expect(said).toContain("acme/tern#7 closed.");
		expect(said).not.toContain("Its branch");
		expect(details).not.toHaveProperty("branchEnded");
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});
});

describe("closing a change whose forge can't say the ref it keeps", () => {
	it("closes all the same, and the branch stays", async () => {
		proposedHere();
		registerReviewProvider(forge({ keptThrows: true }).provider);

		const { said } = await did("close");

		expect(said).toContain("acme/tern#7 closed.");
		expect(said).toContain(`Its branch ${BRANCH} stays, since `);
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});
});

describe("opening a closed change again through the tool", () => {
	it("puts its branch back on origin first, since its forge opens none whose branch is gone", async () => {
		proposedHere();
		const { provider, seen } = forge();
		registerReviewProvider(provider);
		await did("close");

		const { said } = await did("reopen");

		expect(said).toContain("acme/tern#7 reopened.");
		expect(said).toContain(
			`Its branch ${BRANCH} was put back on origin at ${head.slice(0, 12)}, from ${KEPT}.`,
		);
		expect(seen.opened, "asked once, and not refused").toBe(1);
		expect(git("-C", origin, "rev-parse", `refs/heads/${BRANCH}`)).toBe(head);
	});

	it("puts back no branch of a change that is not closed, as one that merged", async () => {
		proposedHere();
		registerReviewProvider(forge({ state: "merged" }).provider);
		// The merge's own ending took it, and what merged is on the trunk.
		git("--git-dir", origin, "update-ref", "-d", `refs/heads/${BRANCH}`);

		const { said } = await did("reopen");

		expect(said).not.toContain("was put back on origin");
		expect(stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
	});

	it("says what became of the branch where the forge then refuses to open the change", async () => {
		proposedHere();
		registerReviewProvider(forge({ opensNone: true }).provider);
		await did("close");

		const { said } = await did("reopen");

		expect(said).toContain("reopening is not allowed here");
		expect(said).toContain(
			`Its branch ${BRANCH} was put back on origin at ${head.slice(0, 12)}, from ${KEPT}.`,
		);
	});

	it("says nothing of a branch that never went", async () => {
		registerReviewProvider(forge().provider);
		await did("close");

		const { said } = await did("reopen");

		expect(said).toContain("acme/tern#7 reopened.");
		expect(said).not.toContain("Its branch");
	});
});
