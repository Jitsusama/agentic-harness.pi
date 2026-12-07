import type {
	Actor,
	Capabilities,
	ChangeRef,
	ChangesFacet,
	ConversationFacet,
	RepoLocator,
	RepoProbe,
	ReviewProvider,
} from "../../lib/core/review/index.ts";

/** Overrides a test cares about; the rest is inert. */
export interface StubOptions {
	id: string;
	priority: number;
	/** Recognize a reference, or claim nothing by default. */
	claimReference?: (input: string, repo?: RepoLocator) => ChangeRef | null;
	/** Recognize a repo, or claim nothing by default. */
	claimRepo?: (probe: RepoProbe) => RepoLocator | null;
	capabilities?: Capabilities;
	facets?: Partial<
		Pick<ReviewProvider, "changes" | "stacking" | "conversation" | "authoring">
	>;
}

/**
 * A provider that claims nothing and does nothing unless a
 * test says otherwise. Tests of resolution care only about
 * claiming, so everything else stays absent rather than
 * being stubbed into existence.
 */
export function stubProvider(options: StubOptions): ReviewProvider {
	return {
		id: options.id,
		priority: options.priority,
		claimReference: options.claimReference ?? (() => null),
		claimRepo: options.claimRepo ?? (() => null),
		capabilities: () => options.capabilities ?? {},
		...options.facets,
	};
}

/** Who a stub host says is signed in. */
export const SIGNED_IN: Actor = { id: "joel" };

/**
 * Changes read back as the signed-in person's own. A session posts on
 * another's change only where its author is on the person's list, so a
 * stub host whose test posts, and is about something else, says the
 * change is theirs: these, and `viewer: async () => SIGNED_IN` on its
 * conversation.
 */
export const ownChanges: ChangesFacet = {
	fetch: async (ref) => ({
		ref,
		title: "A change of their own",
		body: "",
		state: "open",
		draft: false,
		author: SIGNED_IN,
		base: "main",
		head: "topic",
	}),
	diff: async () => "",
};

/**
 * A conversation that says only who is signed in. `review_offer` acts
 * on a hosted change only where it is the signed-in person's own, so a
 * stub host whose test acts on one, and is about something else, says
 * with this that its change's author is who is signed in.
 */
export function signedInAs(id: string): ConversationFacet {
	const unused = async (): Promise<never> => {
		throw new Error("this stub's conversation says only who is signed in");
	};
	return {
		reviews: unused,
		threads: unused,
		messages: unused,
		postReview: unused,
		reply: unused,
		resolve: unused,
		comment: unused,
		viewer: async () => ({ id }),
	};
}

/** A provider that claims any reference for one repo. */
export function claimingProvider(
	id: string,
	priority: number,
	repo: RepoLocator,
): ReviewProvider {
	return stubProvider({
		id,
		priority,
		claimReference: (input) => ({
			provider: id,
			repo,
			id: input,
			label: `${repo.key}#${input}`,
		}),
		claimRepo: () => repo,
	});
}
