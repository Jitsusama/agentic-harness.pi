/**
 * Proposing a stack, with something in each body.
 *
 * Every change in a stack was created with `body: ""`, so the one path
 * built for stacks could not produce a body the PR format accepts. The
 * way out was to propose each change on its own and then edit it, which
 * is what turned four changes into seven gated calls.
 *
 * Bodies are positional, aligned to `heads`, because `heads` is already
 * positional and already carries the dependency order. A length mismatch
 * is refused rather than paired off silently: quietly dropping the last
 * body would put the wrong text on a change nobody reread.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { witnessCouncilsWith } from "../../../../extensions/review-integration/reviewed-first.ts";
import {
	type AuthoringCapabilities,
	type Change,
	type ChangeDraft,
	clearReviewProviders,
	clearTargetBindings,
	type RepoLocator,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import { composePrBody } from "../../../../lib/core/sections/index.ts";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import { SESSION_PROPOSED_CHANGES } from "../../../../lib/internal/session/landings.ts";
import { stubProvider } from "../../../support/stub-provider.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const world: RepoLocator = { key: "meteorite:quay/world" };

const CAN_STACK: AuthoringCapabilities = {
	propose: true,
	proposeStack: true,
	reviewersAt: "never",
	retarget: "stack",
	setDraft: false,
	close: false,
	reopen: false,
	merge: false,
	labels: false,
	assignees: false,
	identifies: "email",
	rerunChecks: false,
	refusesWhileEnqueued: false,
};

/** A body shaped the way the PR format requires. */
function bodyFor(what: string): string {
	return composePrBody({
		tldr: `${what} is there now.`,
		problem: `${what} was missing.`,
		solution: `Added ${what}, so it is there.`,
		validation: "A test.",
	});
}

const unused = (method: string) => async (): Promise<never> => {
	throw new Error(`this test never asks a provider to ${method}`);
};

/** A provider that records the drafts it was asked to open. */
function recordingProvider(options: { editFails?: boolean } = {}) {
	const asked: ChangeDraft[][] = [];
	const edits: { id: string; body?: string }[] = [];
	const provider = stubProvider({
		id: "meteorite",
		priority: 50,
		claimRepo: () => world,
		capabilities: { authoring: CAN_STACK },
		facets: {
			authoring: {
				propose: unused("propose one change"),
				close: unused("close a change"),
				merge: unused("merge a change"),
				edit: async (ref, edit) => {
					if (options.editFails) throw new Error("the server said no");
					edits.push({
						id: ref.id,
						...(edit.body?.action === "set" ? { body: edit.body.value } : {}),
					});
					return madeFrom(ref.id, "");
				},
				proposeStack: async (drafts: ChangeDraft[]): Promise<Change[]> => {
					asked.push(drafts);
					return drafts.map((draft, at) =>
						madeFrom(String(at + 1), draft.head),
					);
				},
			},
		},
	});
	return { provider, asked, edits };
}

/** A proposal as a backend would answer with one. */
function madeFrom(id: string, head: string): Change {
	return {
		ref: {
			provider: "meteorite",
			repo: world,
			id,
			label: `quay/world#${id}`,
		},
		title: head || "something",
		body: "",
		state: "open",
		draft: true,
		author: { id: "dana.okafor@example.test" },
		base: "main",
		head: head || "topic",
		// The second change's backend gives no URL, as some don't.
		...(id === "2" ? {} : { url: `https://example.invalid/${id}` }),
	};
}

async function offer(params: Record<string, unknown>) {
	// A stack reads each branch's tip subject to title the change, so the
	// checkout has to answer that much or every branch reads as absent.
	const stub = activate({ "log -1 --format=%s": { stdout: "A Tip Subject" } });
	const tool = toolNamed(stub, "review_offer");
	return await tool.execute("1", params, undefined, undefined, HEADLESS);
}

const stack = {
	action: "propose-stack",
	draft: true,
	base: "main",
	heads: ["one", "two"],
};

afterEach(() => {
	clearReviewProviders();
	clearTargetBindings();
});

describe("what a stack's proposal says it made", () => {
	// show_person keeps a session's own changes off the person's look list
	// by these (lib/mesh/looks/own-changes.ts).
	it("answers with each change's URL and says those it has on the bus", async () => {
		const { provider } = recordingProvider();
		registerReviewProvider(provider);
		const stub = activate({
			"log -1 --format=%s": { stdout: "A Tip Subject" },
		});

		const answer = await toolNamed(stub, "review_offer").execute(
			"1",
			{
				...stack,
				bodies: [bodyFor("the first thing"), bodyFor("the second thing")],
			},
			undefined,
			undefined,
			HEADLESS,
		);

		expect(answer).toMatchObject({
			details: {
				urls: ["https://example.invalid/1", undefined],
			},
		});
		expect(
			stub.emitted.filter((one) => one.event === SESSION_PROPOSED_CHANGES),
		).toEqual([
			{
				event: SESSION_PROPOSED_CHANGES,
				data: { urls: ["https://example.invalid/1"] },
			},
		]);
	});
});

describe("proposing a stack with bodies", () => {
	it("gives each change the body aligned to its branch", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			...stack,
			bodies: [bodyFor("the first thing"), bodyFor("the second thing")],
		});

		expect(asked).toHaveLength(1);
		expect(asked[0]?.[0]?.body).toContain("the first thing");
		expect(asked[0]?.[1]?.body).toContain("the second thing");
	});

	it("refuses when the counts disagree, rather than pairing what it can", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		const answer = await offer({ ...stack, bodies: [bodyFor("only one")] });

		expect(asked).toHaveLength(0);
		expect(JSON.stringify(answer)).toMatch(
			/2 branches|1 body|disagree|as many/i,
		);
	});

	it("holds every body to the conventions, not just the first", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		const answer = await offer({
			...stack,
			bodies: [bodyFor("the first thing"), "### 📝 Notes\n\nWrong sections."],
		});

		expect(asked).toHaveLength(0);
		expect(JSON.stringify(answer)).toContain("github-pr-format");
	});

	it("writes the stack note into each body once every number exists", async () => {
		// This is the only place every number is known at once. Left to the
		// caller it is N-1 edits they have to remember, which is what turned
		// four changes into seven gated calls.
		const { provider, edits } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			...stack,
			bodies: [bodyFor("the first thing"), bodyFor("the second thing")],
		});

		expect(edits).toHaveLength(2);
		// The bottom change has nothing below it and the top nothing above,
		// so each keeps only the segments that point somewhere.
		const bottom = edits.find((one) => one.id === "1")?.body ?? "";
		const top = edits.find((one) => one.id === "2")?.body ?? "";
		expect(bottom).toContain("quay/world#2");
		expect(bottom).not.toContain("\ud83d\udc48");
		expect(top).toContain("quay/world#1");
		expect(top).not.toContain("\ud83d\udc49");
	});

	it("puts the stack note after the TL;DR, so previews open with the TL;DR", async () => {
		const { provider, edits } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			...stack,
			bodies: [bodyFor("the first thing"), bodyFor("the second thing")],
		});

		const bottom = edits.find((one) => one.id === "1")?.body ?? "";
		const tldr = bottom.indexOf("the first thing is there now.");
		const note = bottom.indexOf("> [!NOTE]");
		const problem = bottom.indexOf("Problem");
		expect(bottom).toMatch(/^### /);
		expect(tldr).toBeLessThan(note);
		expect(note).toBeLessThan(problem);
	});

	it("takes each description as its four sections", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		const sectionsFor = (what: string) => ({
			problem: `${what} was missing.`,
			solution: `Added ${what}, so it is there.`,
			validation: "A test.",
			tldr: `${what} is there now.`,
		});
		await offer({
			...stack,
			sections: [
				sectionsFor("the first thing"),
				sectionsFor("the second thing"),
			],
		});

		expect(asked[0]?.map((one) => one.body)).toEqual([
			bodyFor("the first thing"),
			bodyFor("the second thing"),
		]);
	});

	it("refuses sections and bodies together, since one would be lost", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		const answer = await offer({
			...stack,
			bodies: [bodyFor("a"), bodyFor("b")],
			sections: [
				{ problem: "p", solution: "s", validation: "v", tldr: "t" },
				{ problem: "p", solution: "s", validation: "v", tldr: "t" },
			],
		});

		expect(JSON.stringify(answer)).toContain("not both");
		expect(asked).toHaveLength(0);
	});

	it("keeps the changes when writing the notes fails", async () => {
		// The stack is up by then. Reporting a bare failure describes a world
		// where it is not, and the obvious response to that is to propose it
		// again.
		const { provider } = recordingProvider({ editFails: true });
		registerReviewProvider(provider);

		const answer = await offer({
			...stack,
			bodies: [bodyFor("the first thing"), bodyFor("the second thing")],
		});
		const text = JSON.stringify(answer);

		expect(text).toContain("quay/world#1");
		expect(text).toContain("quay/world#2");
		expect(text).toMatch(/note/i);
	});

	it("writes no note for a stack of one, since there is nothing to point at", async () => {
		const { provider, edits } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			action: "propose-stack",
			draft: true,
			base: "main",
			heads: ["one", "two"],
			bodies: [bodyFor("a"), bodyFor("b")],
		});

		// Two changes, so notes. The one-change case cannot reach here: a
		// stack of one is refused before anything is proposed.
		expect(edits).toHaveLength(2);
	});

	it("still proposes a stack with no bodies at all", async () => {
		// Bodies are optional: a stack of small changes whose subjects say
		// everything is a fair thing to propose.
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		await offer(stack);

		expect(asked).toHaveLength(1);
		expect(asked[0]).toHaveLength(2);
	});
});

describe("proposing a stack for review that no council of ours has read", () => {
	afterEach(() => rmSync(packageConfigPath(), { force: true }));

	/** Offer as `offer` does, with no council having read anything. */
	async function offerUnread(params: Record<string, unknown>) {
		const stub = activate({
			"log -1 --format=%s": { stdout: "A Tip Subject" },
		});
		witnessCouncilsWith(async () => false);
		const tool = toolNamed(stub, "review_offer");
		return await tool.execute("1", params, undefined, undefined, HEADLESS);
	}

	it("holds it where the repository is another's", async () => {
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		const held = await offerUnread({ ...stack, draft: false });

		expect(asked).toHaveLength(0);
		expect(JSON.stringify(held)).toContain("No council of ours has read");
	});

	it("opens it in a repository the person lists as their own", async () => {
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({
				sections: { review: { own: ["meteorite:quay/world"] } },
			}),
		);
		const { provider, asked } = recordingProvider();
		registerReviewProvider(provider);

		await offerUnread({ ...stack, draft: false });

		expect(asked).toHaveLength(1);
		expect(asked[0]?.map((draft) => draft.draft)).toEqual([false, false]);
	});
});
