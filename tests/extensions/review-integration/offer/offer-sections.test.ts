/**
 * A description given as its four sections rather than as one string.
 *
 * The tool writes the headings and the order from the fields, so a
 * proposal cannot arrive with the wrong skeleton whatever the guard
 * policy says, and an edit can replace one section and keep the rest.
 */

import { afterEach, describe, expect, it } from "vitest";
import { forgetRefusals } from "../../../../extensions/review-integration/tools/resubmit.ts";
import { cleanupSessionResults } from "../../../../lib/core/result/location.ts";
import {
	type AuthoringCapabilities,
	type Change,
	type ChangesFacet,
	clearReviewProviders,
	clearTargetBindings,
	type RepoLocator,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import {
	composePrBody,
	PR_SECTIONS,
	readPrFields,
} from "../../../../lib/core/sections/index.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../../lib/guardian/report.ts";
import { resultSession } from "../../../support/result-session.ts";
import { signedInAs, stubProvider } from "../../../support/stub-provider.ts";
import {
	activate,
	type ExecAnswers,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const world: RepoLocator = { key: "meteorite:shop/world" };

const CAN_AUTHOR: AuthoringCapabilities = {
	propose: true,
	proposeStack: false,
	reviewersAt: "never",
	retarget: "never",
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

const unused = (method: string) => async (): Promise<never> => {
	throw new Error(`this test never asks a provider to ${method}`);
};

const SECTIONS = {
	problem: "Merging failed 23 times in two months on a short commit id.",
	solution:
		"Merge expands a short id to the full one before it asks, because GitHub wants the full one.",
	validation: "A test sends a short id and checks the full one arrives.",
	tldr: "Merging with a short commit id now works the first time.",
};

/**
 * A TL;DR the tool refuses: past a quarter over its 40 words, since a
 * count a little over goes through.
 */
const TOO_LONG = `${Array.from({ length: 60 }, () => "words").join(" ")}.`;

/** A provider that records what it is asked to open and to edit. */
function recordingProvider(
	current: string = composePrBody(SECTIONS),
	size: Pick<Change, "additions" | "deletions"> = {},
	count?: ChangesFacet["size"],
) {
	const proposed: { body: string; title?: string }[] = [];
	const edited: (string | undefined)[] = [];
	const existing: Change = {
		ref: { provider: "meteorite", repo: world, id: "7", label: "shop/world#7" },
		title: "Merge Short Commit Ids",
		body: current,
		state: "open",
		draft: false,
		author: { id: "joel.gerber" },
		base: "main",
		head: "topic",
		url: "https://example.invalid/7",
		...size,
	};
	const provider = stubProvider({
		id: "meteorite",
		priority: 50,
		claimRepo: () => world,
		claimReference: (input) => ({
			provider: "meteorite",
			repo: world,
			id: input,
			label: `shop/world#${input}`,
		}),
		capabilities: { authoring: CAN_AUTHOR },
		facets: {
			conversation: signedInAs("joel.gerber"),
			changes: {
				fetch: async () => existing,
				diff: unused("diff a change"),
				...(count ? { size: count } : {}),
			},
			authoring: {
				close: unused("close a change"),
				merge: unused("merge a change"),
				propose: async (request: { body: string; title?: string }) => {
					proposed.push(request);
					return { ...existing, body: request.body };
				},
				edit: async (_ref, edit) => {
					edited.push(
						edit.body?.action === "set" ? edit.body.value : undefined,
					);
					return existing;
				},
			},
		},
	});
	return { provider, proposed, edited };
}

async function offer(
	params: Record<string, unknown>,
	answers: ExecAnswers = {},
	ctx: typeof HEADLESS = HEADLESS,
) {
	const stub = activate(answers);
	const tool = toolNamed(stub, "review_offer");
	return await tool.execute("1", params, undefined, undefined, ctx);
}

const proposing = {
	action: "propose",
	draft: true,
	base: "main",
	head: "topic",
	title: "Merge Short Commit Ids",
};

afterEach(() => {
	clearReviewProviders();
	clearTargetBindings();
	forgetRefusals();
	setGuardReportSink(undefined);
});

describe("proposing with sections", () => {
	it("writes the headings and order from the four fields", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		await offer({ ...proposing, ...SECTIONS });

		const body = proposed[0]?.body ?? "";
		expect(body.slice(0, PR_SECTIONS[0].length)).toBe(PR_SECTIONS[0]);
		expect(readPrFields(body).fields).toEqual(SECTIONS);
	});

	it("refuses a proposal missing a section, naming it", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		const { validation: _, ...three } = SECTIONS;
		const answer = JSON.stringify(await offer({ ...proposing, ...three }));

		expect(answer).toContain("missing validation");
		expect(proposed).toHaveLength(0);
	});

	it("refuses sections and a body together", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		const answer = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, body: composePrBody(SECTIONS) }),
		);

		expect(answer).toContain("not both");
		expect(proposed).toHaveLength(0);
	});

	it("refuses a TL;DR that is not an eight-second read, whatever the guards say", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		// Past a quarter over the 40, since a count a little over goes through.
		const tldr = `${Array.from({ length: 60 }, () => "word").join(" ")}.`;
		const answer = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, tldr }),
		);

		expect(answer).toContain("TL;DR is 60 words");
		expect(proposed).toHaveLength(0);
	});

	it("counts a refused description among what the guards refused", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => reports.push(report));

		await offer({ ...proposing, ...SECTIONS, tldr: TOO_LONG });
		await offer({ ...proposing, ...SECTIONS });

		expect(reports.filter((report) => report.kind === "refused")).toEqual([
			{ guard: "sections", kind: "refused", title: proposing.title },
		]);
		expect(proposed, "the second went through").toHaveLength(1);
	});

	it("counts each refusal under the guard whose form was broken", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => reports.push(report));
		const refusedUnder = () =>
			reports.splice(0).map((report) => `${report.guard} ${report.kind}`);
		const title = `${proposing.title} ${"and More ".repeat(12)}`.trim();
		const problem = `${SECTIONS.problem} It failed \u2014 often.`;

		await offer({ ...proposing, ...SECTIONS, title });
		expect(refusedUnder(), "a title past its length").toEqual([
			"titles refused",
		]);

		await offer({ ...proposing, ...SECTIONS, problem });
		expect(refusedUnder(), "an emdash in a section").toEqual(["prose refused"]);

		await offer({ ...proposing, ...SECTIONS, title, tldr: TOO_LONG });
		expect(refusedUnder(), "a long title and a long TL;DR").toEqual([
			"sections refused",
			"titles refused",
		]);

		// The draft kept from the refusals above would fill the gap.
		forgetRefusals();
		const { validation: _, ...three } = SECTIONS;
		await offer({ ...proposing, ...three });
		expect(refusedUnder(), "a section left out").toEqual(["sections refused"]);

		await offer({ ...proposing, ...SECTIONS, body: "And a body." });
		expect(refusedUnder(), "sections and a body together").toEqual([]);
		expect(proposed).toHaveLength(0);
	});

	it("says so when a refused description comes back unchanged", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const tldr = TOO_LONG;

		const first = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, tldr }),
		);
		const again = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, tldr }),
		);
		const changed = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, tldr: `${tldr} More.` }),
		);

		expect(first).not.toContain("word for word");
		expect(again).toContain("word for word the description refused");
		expect(again).toContain("TL;DR is 60 words");
		expect(changed).not.toContain("word for word");
		expect(proposed).toHaveLength(0);
	});

	it("takes a resubmit of only what changed, keeping the rest of the refused draft", async () => {
		// 487 refusals in 44 sessions, each followed by the whole
		// description written out again to change one section.
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const long = TOO_LONG;

		const refused = JSON.stringify(
			await offer({ ...proposing, ...SECTIONS, tldr: long }),
		);
		const { title: _, ...untitled } = proposing;
		await offer({ ...untitled, tldr: SECTIONS.tldr });

		expect(refused).toContain("give only the title or sections you change");
		expect(proposed).toHaveLength(1);
		expect(readPrFields(proposed[0]?.body ?? "").fields).toEqual(SECTIONS);
	});

	it("puts a title written as a sentence in Title Case rather than refusing it", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			...proposing,
			...SECTIONS,
			title: "merge short commit ids the first time",
		});

		expect(proposed).toHaveLength(1);
		expect(proposed[0]).toMatchObject({
			title: "Merge Short Commit Ids the First Time",
		});
	});

	it("keeps nothing from another conversation's refused draft of the same branch", async () => {
		// A host's conversations in one folder share this module, and a
		// draft keyed by the call's own repo and head, which are usually
		// left out, was every conversation's.
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const long = TOO_LONG;
		const other = { ...resultSession(), cwd: process.cwd(), hasUI: false };

		try {
			await offer({ ...proposing, ...SECTIONS, tldr: long });
			const answer = JSON.stringify(
				await offer({ ...proposing, tldr: SECTIONS.tldr }, {}, other),
			);

			expect(answer).toContain("missing problem, solution, validation");
			expect(proposed).toHaveLength(0);
		} finally {
			cleanupSessionResults(other);
		}
	});

	it("keeps nothing from another branch's refused draft", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);
		const long = TOO_LONG;

		await offer({ ...proposing, ...SECTIONS, tldr: long });
		const answer = JSON.stringify(
			await offer({ ...proposing, head: "other", tldr: SECTIONS.tldr }),
		);

		expect(answer).toContain("missing problem, solution, validation");
		expect(proposed).toHaveLength(0);
	});
});

describe("editing some sections", () => {
	it("replaces the sections named and keeps the rest", async () => {
		const { provider, edited } = recordingProvider();
		registerReviewProvider(provider);

		await offer({
			action: "edit",
			change: "7",
			solution: "Merge now asks for the full id itself, so a short one works.",
		});

		expect(readPrFields(edited[0] ?? "").fields).toEqual({
			...SECTIONS,
			solution: "Merge now asks for the full id itself, so a short one works.",
		});
	});

	it("refuses to patch a description in the retired shape", async () => {
		const old = "### Situation\n\nOld.\n\n### Resolution\n\nOld.";
		const { provider, edited } = recordingProvider(old);
		registerReviewProvider(provider);

		const answer = JSON.stringify(
			await offer({ action: "edit", change: "7", tldr: SECTIONS.tldr }),
		);

		expect(answer).toContain("Give all four sections");
		expect(edited).toHaveLength(0);
	});

	it("replaces a retired description when given all four", async () => {
		const old = "### Situation\n\nOld.\n\n### Resolution\n\nOld.";
		const { provider, edited } = recordingProvider(old);
		registerReviewProvider(provider);

		await offer({ action: "edit", change: "7", ...SECTIONS });

		expect(readPrFields(edited[0] ?? "").fields).toEqual(SECTIONS);
	});
});

/** A Solution that goes deeper, as only a large change may. */
const DEEP_SOLUTION = [
	"A commit now writes one log record, and readers build the rest from it.",
	"#### The Sequencer\n\nThe sequencer orders every write before it lands.",
	"#### The Reader\n\nThe reader rebuilds a repository from its records.",
].join("\n\n");

const shortstat = (lines: number) => ({
	"diff --shortstat": {
		stdout: ` 708 files changed, ${lines} insertions(+), 0 deletions(-)\n`,
	},
});

describe("a large change going deeper", () => {
	it("proposes a description with parts once the checkout's diff makes it large", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		await offer(
			{ ...proposing, ...SECTIONS, solution: DEEP_SOLUTION },
			shortstat(252_790),
		);

		expect(proposed).toHaveLength(1);
		expect(readPrFields(proposed[0]?.body ?? "").fields.solution).toBe(
			DEEP_SOLUTION,
		);
	});

	it("refuses the parts of a small change, saying how many lines it has", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		const answer = JSON.stringify(
			await offer(
				{ ...proposing, ...SECTIONS, solution: DEEP_SOLUTION },
				shortstat(412),
			),
		);

		expect(answer).toContain("412 changed lines");
		expect(proposed).toHaveLength(0);
	});

	it("says why when the checkout cannot compare its ends", async () => {
		const { provider, proposed } = recordingProvider();
		registerReviewProvider(provider);

		const answer = JSON.stringify(
			await offer(
				{ ...proposing, ...SECTIONS, solution: DEEP_SOLUTION },
				{ "diff --shortstat": { code: 128 } },
			),
		);

		expect(answer).toContain("git could not compare origin/main or main");
		expect(proposed).toHaveLength(0);
	});

	it("edits one section deeper when the backend reports the change as large", async () => {
		const { provider, edited } = recordingProvider(undefined, {
			additions: 246_678,
			deletions: 6_112,
		});
		registerReviewProvider(provider);

		await offer({ action: "edit", change: "7", solution: DEEP_SOLUTION });

		expect(readPrFields(edited[0] ?? "").fields).toEqual({
			...SECTIONS,
			solution: DEEP_SOLUTION,
		});
	});

	it("measures a whole-body edit against the change before taking it", async () => {
		const large = recordingProvider(undefined, {
			additions: 246_678,
			deletions: 6_112,
		});
		registerReviewProvider(large.provider);
		await offer({
			action: "edit",
			change: "7",
			...SECTIONS,
			solution: DEEP_SOLUTION,
		});
		expect(large.edited).toHaveLength(1);

		clearReviewProviders();
		clearTargetBindings();
		const unmeasured = recordingProvider();
		registerReviewProvider(unmeasured.provider);
		const answer = JSON.stringify(
			await offer({
				action: "edit",
				change: "7",
				...SECTIONS,
				solution: DEEP_SOLUTION,
			}),
		);
		expect(answer).toContain(
			"the meteorite provider does not report how many lines",
		);
		expect(unmeasured.edited).toHaveLength(0);
	});

	it("counts the lines apart when the change leaves them out", async () => {
		const { provider, edited } = recordingProvider(undefined, {}, async () => ({
			additions: 23_211,
			deletions: 2_050,
			changedFiles: 154,
		}));
		registerReviewProvider(provider);

		await offer({ action: "edit", change: "7", solution: DEEP_SOLUTION });

		expect(readPrFields(edited[0] ?? "").fields).toEqual({
			...SECTIONS,
			solution: DEEP_SOLUTION,
		});
	});

	it("says why when counting the lines apart fails", async () => {
		const { provider, edited } = recordingProvider(undefined, {}, async () => {
			throw new Error("the files listing answered 502");
		});
		registerReviewProvider(provider);

		const answer = JSON.stringify(
			await offer({ action: "edit", change: "7", solution: DEEP_SOLUTION }),
		);

		expect(answer).toContain(
			"the meteorite provider could not count the lines this change touches: the files listing answered 502",
		);
		expect(edited).toHaveLength(0);
	});
});
