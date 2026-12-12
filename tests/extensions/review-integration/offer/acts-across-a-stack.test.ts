/**
 * Retargeting a stack moves several changes in one act, and a stack's
 * changes can be by different authors: each change it would move is
 * asked of, not only the one the call names, and where one is not the
 * person's own none is moved.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type AuthoringCapabilities,
	type Change,
	type ChangeRef,
	clearReviewProviders,
	clearTargetBindings,
	registerReviewProvider,
	type Stack,
} from "../../../../lib/core/review/index.ts";
import {
	SIGNED_IN,
	signedInAs,
	stubProvider,
} from "../../../support/stub-provider.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const REPO = { key: "stacked:quay/world" };

const CAN: AuthoringCapabilities = {
	propose: true,
	proposeStack: false,
	reviewersAt: "any-time",
	retarget: "change",
	setDraft: true,
	close: true,
	reopen: false,
	merge: true,
	labels: false,
	assignees: false,
	identifies: "login",
	rerunChecks: false,
	refusesWhileEnqueued: false,
};

const refOf = (id: string): ChangeRef => ({
	provider: "stacked",
	repo: REPO,
	id,
	label: `stk#${id}`,
});

const changeOf = (ref: ChangeRef, author: string): Change => ({
	ref,
	title: `Change ${ref.id}`,
	body: "",
	state: "open",
	draft: false,
	author: { id: author },
	// Each still targets the trunk, so every one above the root moves.
	base: "main",
	head: `topic-${ref.id}`,
});

const unused = (method: string) => async (): Promise<never> => {
	throw new Error(`this test never asks a provider to ${method}`);
};

/**
 * A host of one stack, each change by the author `by` names for it, and
 * what was done to it. Its stack names no author, as a host's listing
 * may not, so who wrote a change is read from the change itself. With
 * `native` the host moves a stack as one, with `mute` it has no way to
 * say who is signed in, and the change `unread` names can't be read.
 */
function stacked(
	by: Record<string, string>,
	{ native = false, mute = false, unread = "" } = {},
): string[] {
	const did: string[] = [];
	const ids = Object.keys(by);
	const stack = async (): Promise<Stack> => ({
		provenance: "authoritative",
		nodes: ids.map((id, at) => {
			const below = ids[at - 1];
			return {
				ref: `topic-${id}`,
				...(below === undefined ? {} : { parent: `topic-${below}` }),
				change: changeOf(refOf(id), ""),
			};
		}),
	});
	registerReviewProvider(
		stubProvider({
			id: "stacked",
			priority: 1,
			claimReference: (input) => {
				const id = /^stk#(\d+)$/.exec(input)?.[1];
				return id === undefined ? null : refOf(id);
			},
			capabilities: { authoring: CAN },
			facets: {
				changes: {
					fetch: async (ref) => {
						if (ref.id === unread) throw new Error("HTTP 502");
						return changeOf(ref, by[ref.id] ?? "");
					},
					diff: async () => "",
				},
				...(mute ? {} : { conversation: signedInAs(SIGNED_IN.id) }),
				stacking: {
					stack,
					...(native
						? {
								restack: async () => {
									did.push("restack");
									return stack();
								},
							}
						: {}),
				},
				authoring: {
					propose: unused("propose a change"),
					edit: async (ref, edit) => {
						const base = edit.base?.action === "set" ? edit.base.value : "";
						did.push(`${ref.id} onto ${base}`);
						return changeOf(ref, "");
					},
					close: unused("close a change"),
					merge: unused("merge a change"),
				},
			},
		}),
	);
	return did;
}

const started = process.argv;

beforeEach(() => {
	// What a session heard is kept for the process: each case starts as
	// a pi just started with no words on its command line.
	for (const kept of [
		"pi:review-shown-and-typed",
		"pi:held-for-the-persons-word",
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

/** review_offer's retarget-stack, named by the person's own change. */
async function retarget(): Promise<string> {
	const answer = (await toolNamed(activate(), "review_offer").execute(
		"x",
		{ action: "retarget-stack", change: "stk#1" },
		undefined,
		undefined,
		HEADLESS,
	)) as { content: { text: string }[] };
	return answer.content.map((part) => part.text).join("\n");
}

const ANOTHERS =
	/^⊘ stk#2: morgan wrote this change, and no line the person typed in this session's window asks for this of it/;

describe("retargeting a stack that holds another's change", () => {
	it("moves none of it one at a time, naming the change that is another's", async () => {
		const did = stacked({
			"1": SIGNED_IN.id,
			"2": "morgan",
			"3": SIGNED_IN.id,
		});

		const refused = await retarget();

		expect(refused).toMatch(ANOTHERS);
		expect(refused).toContain("No change in the stack was moved.");
		expect(did).toEqual([]);
	});

	it("moves none of it as one either, where the host moves a stack whole", async () => {
		const did = stacked({ "1": SIGNED_IN.id, "2": "morgan" }, { native: true });

		expect(await retarget()).toMatch(ANOTHERS);
		expect(did).toEqual([]);
	});

	it("moves none of it where a change it would move names no author", async () => {
		const did = stacked({ "1": SIGNED_IN.id, "2": "" });

		expect(await retarget()).toMatch(
			/^⊘ stk#2: This change's host didn't say who wrote it/,
		);
		expect(did).toEqual([]);
	});

	it("moves none of it where a change it would move can't be read", async () => {
		const did = stacked(
			{ "1": SIGNED_IN.id, "2": SIGNED_IN.id },
			{ unread: "2" },
		);

		expect(await retarget()).toMatch(/^⊘ stk#2: This change couldn't be read/);
		expect(did).toEqual([]);
	});
});

describe("retargeting a stack that holds another's change, on a line the person typed", () => {
	it("moves it and tells them which line it went on", async () => {
		const did = stacked({ "1": SIGNED_IN.id, "2": "morgan" });
		const told: string[] = [];
		const window = {
			...HEADLESS,
			hasUI: true,
			ui: { notify: (line: string) => void told.push(line) },
		};
		const stub = activate();
		stub.lifecycle.get("input")?.(
			{ type: "input", text: "restack the stack", source: "interactive" },
			window,
		);

		await toolNamed(stub, "review_offer").execute(
			"x",
			{ action: "retarget-stack", change: "stk#1" },
			undefined,
			undefined,
			window,
		);

		expect(did).not.toEqual([]);
		expect(told).toEqual([
			'Going ahead with review_offer retarget-stack on stk#1 because you typed: "restack the stack"',
		]);
	});
});

describe("a host with no way to say who is signed in", () => {
	it("is refused in words told apart from a host that failed to say", async () => {
		const did = stacked(
			{ "1": SIGNED_IN.id, "2": SIGNED_IN.id },
			{ mute: true },
		);

		expect(await retarget()).toMatch(
			/^⊘ This change's host didn't say who is signed in \(the stacked provider has no way to say who is signed in\)/,
		);
		expect(did).toEqual([]);
	});
});

describe("retargeting a stack that is all the person's own", () => {
	it("moves each change onto what it sits on, as before", async () => {
		const did = stacked({ "1": SIGNED_IN.id, "2": SIGNED_IN.id });

		expect(await retarget()).not.toMatch(/^⊘/);
		expect(did).toEqual(["topic-2 onto topic-1"]);
	});
});
