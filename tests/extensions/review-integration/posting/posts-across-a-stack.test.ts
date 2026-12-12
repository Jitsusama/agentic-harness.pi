/**
 * Publishing across a stack asks of each change that has a draft
 * whether it may be posted on, before any is sent: a stack's changes
 * can be by different authors, and a review half sent over a rule that
 * was the same from the start helps nobody.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Change,
	type ChangeRef,
	type ConversationFacet,
	clearReviewProviders,
	clearTargetBindings,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import { SIGNED_IN, stubProvider } from "../../../support/stub-provider.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const REPO = { key: "stacked:quay/world" };

const refOf = (id: string): ChangeRef => ({
	provider: "stacked",
	repo: REPO,
	id,
	label: `stk#${id}`,
});

/**
 * Who wrote each change: an odd one is the person's own, an even one
 * another's. Each case has a stack of its own, since a draft outlives
 * a case.
 */
const authorOf = (id: string) =>
	Number(id) % 2 === 1 ? SIGNED_IN.id : "morgan";

const changeOf = (ref: ChangeRef): Change => ({
	ref,
	title: `Change ${ref.id}`,
	body: "",
	state: "open",
	draft: false,
	author: { id: authorOf(ref.id) },
	base: "main",
	head: `topic-${ref.id}`,
});

/** A host of one stack of these changes, whose reviews are recorded. */
function stacked(posted: string[], ids: readonly string[]): void {
	const unused = async (): Promise<never> => {
		throw new Error("this test never asks for that");
	};
	const conversation: ConversationFacet = {
		reviews: unused,
		threads: async () => [],
		messages: async () => [],
		postReview: async (ref) => {
			posted.push(ref.id);
			return {};
		},
		reply: unused,
		resolve: unused,
		comment: unused,
		viewer: async () => SIGNED_IN,
	};
	registerReviewProvider(
		stubProvider({
			id: "stacked",
			priority: 1,
			claimReference: (input) => {
				const id = /^(?:stk#|https:\/\/stacked\.example\/)(\d+)$/.exec(
					input,
				)?.[1];
				return id === undefined ? null : refOf(id);
			},
			// Enough of a host's say for a verdict to plan as one review.
			capabilities: {
				conversation: {
					anchoredBatchReview: true,
					fileLevelComments: "standalone",
					multiLineRanges: true,
					unresolve: false,
					reactions: [],
					topLevelThreading: false,
					staleness: "flagged",
				},
			},
			facets: {
				changes: { fetch: async (ref) => changeOf(ref), diff: async () => "" },
				conversation,
				stacking: {
					stack: async () => ({
						provenance: "authoritative",
						nodes: ids.map((id) => ({
							ref: `topic-${id}`,
							change: changeOf(refOf(id)),
						})),
					}),
				},
			},
		}),
	);
}

const started = process.argv;

beforeEach(() => {
	// As a pi just started with no words on its command line, so the
	// first line a case types is no start prompt.
	for (const kept of [
		"pi:review-typed-words",
		"pi:review-shown-and-typed",
		"pi:held-for-the-persons-word",
		"pi:review-asked:2",
		"agentic-harness.pi/first-prompt",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
	process.argv = started.slice(0, 2);
});
afterEach(() => {
	process.argv = started;
	clearReviewProviders();
	clearTargetBindings();
});

describe("publishing across a stack", () => {
	it("sends none of it where one change with a draft may not be posted on, naming which", async () => {
		const posted: string[] = [];
		const stub = activate();
		stacked(posted, ["1", "2"]);
		const draft = toolNamed(stub, "review_draft");
		const call = async (params: object) =>
			(
				(await draft.execute("x", params, undefined, undefined, HEADLESS)) as {
					content: { text: string }[];
				}
			).content[0]?.text;
		for (const change of ["stk#1", "stk#2"]) {
			await call({
				action: "verdict",
				change,
				verdict: "comment",
				body: "Looks fine overall.",
			});
		}

		const refused = await call({ action: "publish-stack", change: "stk#1" });

		expect(refused).toMatch(/^⊘ topic-2: morgan wrote this change/);
		expect(refused).toContain(
			"Publish the stack's other changes one at a time",
		);
		expect(posted).toEqual([]);
	});

	it("sends the review of their own where the other's has no draft", async () => {
		const posted: string[] = [];
		const stub = activate();
		stacked(posted, ["3", "4"]);
		const draft = toolNamed(stub, "review_draft");
		const call = (params: object) =>
			draft.execute("x", params, undefined, undefined, HEADLESS);
		await call({
			action: "verdict",
			change: "stk#3",
			verdict: "comment",
			body: "Looks fine overall.",
		});

		// From the upper change, which is another's and has no draft.
		const answer = (await call({
			action: "publish-stack",
			change: "stk#4",
		})) as { content: { text: string }[] };

		expect(posted, answer.content[0]?.text).toEqual(["3"]);
	});

	it("sends another's too where it was shown and the person then typed to post, said back under its change", async () => {
		const posted: string[] = [];
		const stub = activate();
		stacked(posted, ["5", "6"]);
		const draft = toolNamed(stub, "review_draft");
		const window = { ...HEADLESS, hasUI: true, ui: { notify: () => {} } };
		const call = async (params: object) =>
			(
				(await draft.execute("x", params, undefined, undefined, window)) as {
					content: { text: string }[];
				}
			).content[0]?.text;
		for (const change of ["stk#5", "stk#6"]) {
			await call({
				action: "verdict",
				change,
				verdict: "comment",
				body: "Looks fine overall.",
			});
		}
		const says = () =>
			stub.lifecycle.get("input")?.(
				{ type: "input", text: "post them", source: "interactive" },
				window,
			);
		says();
		const unshown = await call({ action: "publish-stack", change: "stk#5" });
		await call({ action: "render", change: "stk#6" });
		says();

		const sent = await call({ action: "publish-stack", change: "stk#5" });
		await call({
			action: "verdict",
			change: "stk#6",
			verdict: "comment",
			body: "One more thing.",
		});
		const again = await call({ action: "publish-stack", change: "stk#5" });

		expect(unshown).toMatch(/^⊘ topic-6: morgan wrote this change/);
		expect(posted, sent).toEqual(["5", "6"]);
		expect(sent).toContain(
			"Posted a review on stk#6, as shown, because the person typed",
		);
		expect(sent).not.toContain("on stk#5, as shown");
		expect(again).toMatch(/^⊘ topic-6: morgan wrote this change/);
	});
});
