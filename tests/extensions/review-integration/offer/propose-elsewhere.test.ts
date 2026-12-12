/**
 * Proposing to a repo you are not in.
 *
 * The repo a proposal goes to comes from the attached change, because nothing
 * resolves the repo you are standing in to the system hosting it: `fromLocal`
 * mints a `local:` key, which the plain git provider claims and which has no
 * authoring facet. The branch, meanwhile, comes from the checkout. So the two
 * can disagree, and the result is a proposal offering a branch to a repo that
 * does not have it.
 *
 * Found by driving: with a Meteorite change attached and a public checkout in
 * front of me, `propose` would have offered the local branch to the
 * attached change's repository,
 * and the gate named a head and a base and never a repo.
 */

import { describe, expect, it } from "vitest";
import { proposingElsewhere } from "../../../../extensions/review-integration/tools/offer-checkout.ts";

/** A pi whose `exec` answers one origin URL, or fails. */
function inCheckout(origin: string | undefined) {
	return withRemotes(origin === undefined ? {} : { origin });
}

/**
 * A pi whose `exec` answers a checkout's remotes, each by its name:
 * every one where git's config is asked for them all, and origin's
 * alone where origin is asked for.
 */
function withRemotes(remotes: Readonly<Record<string, string>>) {
	return {
		exec: async (_command: string, args: readonly string[]) => {
			const urls = args.includes("get-url")
				? [remotes.origin].filter((url) => url !== undefined)
				: Object.entries(remotes).map(
						([name, url]) => `remote.${name}.url ${url}`,
					);
			return urls.length === 0
				? { code: 1, stdout: "", stderr: "no such remote" }
				: { code: 0, stdout: `${urls.join("\n")}\n`, stderr: "" };
		},
	} as unknown as Parameters<typeof proposingElsewhere>[0];
}

describe("refusing a proposal aimed at another repo", () => {
	it("refuses when the checkout and the change in play disagree", async () => {
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/Jitsusama/agentic-harness.pi.git"),
			"/anywhere",
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toContain("meteorite:quay/world");
		expect(refusal).toContain("Jitsusama/agentic-harness.pi");
	});

	it("says how to get out of it, both ways", async () => {
		// A refusal that names the collision without naming a door leaves a
		// caller stuck, since the attachment is the reason and is not
		// obviously connected to a proposal failing.
		const refusal = await proposingElsewhere(
			inCheckout("git@github.com:Jitsusama/agentic-harness.pi.git"),
			"/anywhere",
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toMatch(/detach/i);
		expect(refusal).toMatch(/repo/);
	});

	it("permits the ordinary case, where they are the same repo", async () => {
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/Jitsusama/agentic-harness.pi.git"),
			"/anywhere",
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("treats ssh and https spellings of the same repo as the same", async () => {
		// Anything more exact would need a URL parser per backend, and this
		// only has to catch a disagreement rather than adjudicate a match.
		const refusal = await proposingElsewhere(
			inCheckout("git@github.com:Jitsusama/agentic-harness.pi.git"),
			"/anywhere",
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("says nothing when there is no remote to compare against", async () => {
		// A clone with no origin is a legitimate place to propose from: the
		// work may be going up to a repo it has never spoken to.
		const refusal = await proposingElsewhere(
			inCheckout(undefined),
			"/anywhere",
			{
				repo: { key: "github:Jitsusama/agentic-harness.pi" },
			},
		);

		expect(refusal).toBeUndefined();
	});

	// 12 December 2026: a clone cut from a local clone, its host under
	// another remote's name, was refused with its repo named and nothing
	// attached, since origin alone was asked where the repo was found by
	// any remote.
	it("permits a checkout whose origin is a local clone and whose other remote is the repo", async () => {
		const refusal = await proposingElsewhere(
			withRemotes({
				origin: "/srv/clones/agentic-harness.pi",
				github: "git@github.com:Jitsusama/agentic-harness.pi.git",
			}),
			"/anywhere",
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("permits a checkout with no origin whose one remote is the repo", async () => {
		const refusal = await proposingElsewhere(
			withRemotes({
				upstream: "https://github.com/Jitsusama/agentic-harness.pi.git",
			}),
			"/anywhere",
			{ repo: { key: "github:Jitsusama/agentic-harness.pi" } },
		);

		expect(refusal).toBeUndefined();
	});

	it("refuses where none of several remotes is the repo, naming origin", async () => {
		const refusal = await proposingElsewhere(
			withRemotes({
				fork: "git@github.com:someone/agentic-harness.pi.git",
				origin: "https://github.com/Jitsusama/agentic-harness.pi.git",
			}),
			"/anywhere",
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toContain("meteorite:quay/world");
		expect(refusal).toContain("Jitsusama/agentic-harness.pi");
		expect(refusal).not.toContain("someone/");
	});

	it("refuses where no remote is the repo and none is origin, naming the first", async () => {
		const refusal = await proposingElsewhere(
			withRemotes({
				fork: "git@github.com:someone/agentic-harness.pi.git",
				mirror: "/srv/clones/agentic-harness.pi",
			}),
			"/anywhere",
			{ repo: { key: "meteorite:quay/world" } },
		);

		expect(refusal).toContain("meteorite:quay/world");
		expect(refusal).toContain("someone/agentic-harness.pi");
	});

	it("says nothing about an unhosted target", async () => {
		// A `local:` key is a range or a stack in a checkout, which is not
		// something anybody proposes to.
		const refusal = await proposingElsewhere(
			inCheckout("https://github.com/other/repo.git"),
			"/anywhere",
			{ repo: { key: "local:/tmp/repo", localPath: "/tmp/repo" } },
		);

		expect(refusal).toBeUndefined();
	});
});
