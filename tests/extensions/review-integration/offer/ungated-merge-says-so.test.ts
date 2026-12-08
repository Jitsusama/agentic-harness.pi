/**
 * A merge no gate read says that none did.
 *
 * A repo's gate is named in the package config of the machine the merge
 * is asked on (`review.merge.gates`). A machine whose config names none
 * for the repo merged it with the words a gated merge ends in, so on a
 * machine laid without the entry every merge went through unread and
 * nothing said so: one such merge put a change onto a main whose gate
 * builds the merge's net, and the answer read as any other.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type AuthoringCapabilities,
	type Change,
	clearReviewProviders,
	clearTargetBindings,
	registerReviewProvider,
} from "../../../../lib/core/review/index.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../../lib/guardian/policy.ts";
import { GUARDS } from "../../../../lib/internal/guardian/guards.ts";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import { signedInAs, stubProvider } from "../../../support/stub-provider.ts";
import {
	activate,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

const AT = "b8210c7420448a5390ca3b2d8bc65c5ceab2af0f";
const KEY = "delta:shop/world";
const UNGATED = `No merge gate is named for ${KEY} on this machine, so none ran.`;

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
};

const unused = (method: string) => async (): Promise<never> => {
	throw new Error(`this test never asks a provider to ${method}`);
};

const proposal: Change = {
	ref: {
		provider: "delta",
		repo: { key: KEY },
		id: "438",
		label: "shop/world#438",
	},
	title: "Make a Panel Cover What It Is Drawn Over",
	body: "### 🌐 Situation\n\nIt did not.\n",
	state: "open",
	draft: false,
	author: { id: "Jitsusama" },
	base: "main",
	head: "jitsusama/validate-pr-arc",
	headCommit: AT,
	url: "https://example.invalid/438",
};

/** A backend whose merge ends as `ending` says, counting its merges. */
function backend(ending: "merged" | "enqueued") {
	const merges: unknown[] = [];
	const provider = stubProvider({
		id: "delta",
		priority: 50,
		claimRepo: () => ({ key: KEY }),
		claimReference: (input) => ({
			provider: "delta",
			repo: { key: KEY },
			id: input,
			label: `shop/world#${input}`,
		}),
		capabilities: { authoring: CAN_MERGE },
		facets: {
			conversation: signedInAs("Jitsusama"),
			changes: {
				fetch: async () => proposal,
				diff: unused("diff a change"),
			},
			authoring: {
				propose: unused("propose a change"),
				edit: unused("edit a change"),
				close: unused("close a change"),
				merge: async (
					_change: unknown,
					{ trailer: _trailer, ...request }: { trailer?: string },
				) => {
					merges.push(request);
					return ending === "merged"
						? { kind: "merged" as const, commit: "deadbeefcafe" }
						: { kind: "enqueued" as const };
				},
			},
		},
	});
	return { provider, merges };
}

/** Write `review` as the package config's review section. */
function reviewIs(review: unknown): void {
	mkdirSync(dirname(packageConfigPath()), { recursive: true });
	writeFileSync(
		packageConfigPath(),
		JSON.stringify({ version: 1, sections: { review } }),
	);
}

/** A gate for the repo that passes the head and reads no base. */
const PASSING = {
	merge: {
		gates: { [KEY]: { command: `test ${AT} =`, minutes: 1, base: "queued" } },
	},
};

/**
 * A context whose person is asked and turns the merge back, so the
 * answer quotes the panel they were shown.
 */
function turningBack(): typeof HEADLESS {
	setSessionMode(GUARDS.reviewOffer.name, "block");
	return {
		...HEADLESS,
		hasUI: true,
		ui: {
			setStatus: () => {},
			notify: () => {},
			custom: async () => ({ type: "redirect", note: "not yet" }),
		},
	} as typeof HEADLESS;
}

/**
 * Merge 438 with `params` added to the ask, after attaching it where
 * `attached` says so, answering what the tool said and its details.
 */
async function merged(
	params: Record<string, unknown> = {},
	{ attached = false, ctx = HEADLESS } = {},
): Promise<{ text: string; details: unknown }> {
	const stub = activate();
	if (attached) {
		await toolNamed(stub, "review").execute(
			"0",
			{ action: "attach", change: "438" },
			undefined,
			undefined,
			HEADLESS,
		);
	}
	const answer = (await toolNamed(stub, "review_offer").execute(
		"1",
		{ action: "merge", change: "438", ...params },
		undefined,
		undefined,
		ctx,
	)) as { content: { text: string }[]; details: unknown };
	return {
		text: answer.content.map((part) => part.text).join(""),
		details: answer.details,
	};
}

afterEach(() => {
	clearReviewProviders();
	clearTargetBindings();
	rmSync(packageConfigPath(), { force: true });
	restoreSessionModes({});
});

describe("a merge where this machine names no gate for the repo", () => {
	it("says none ran, after the commit it merged at", async () => {
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);

		const { text, details } = await merged();

		expect(merges, "it merged").toHaveLength(1);
		expect(text).toBe(`✔ shop/world#438 merged at deadbeefcafe. ${UNGATED}`);
		expect(details).toEqual({
			ok: true,
			merged: true,
			detached: false,
			commit: "deadbeefcafe",
			mergeGate: "none",
		});
	});

	it("says none ran where the config names a gate for another repo alone", async () => {
		const { provider } = backend("merged");
		registerReviewProvider(provider);
		reviewIs({ merge: { gates: { "github:Jitsusama/core.nix": "false" } } });

		const { text } = await merged();

		expect(text).toBe(`✔ shop/world#438 merged at deadbeefcafe. ${UNGATED}`);
	});

	it("says none ran where the config has a review section and no merge in it", async () => {
		// A cloud room's config as it was laid: the section is there, for
		// where a repo is checked out, and names no gate at all.
		const { provider } = backend("merged");
		registerReviewProvider(provider);
		reviewIs({ repos: [{ match: KEY, path: "/world/src/world" }] });

		const { text } = await merged();

		expect(text).toBe(`✔ shop/world#438 merged at deadbeefcafe. ${UNGATED}`);
	});

	it("says none ran of a change a queue took, before what the queue may do", async () => {
		const { provider, merges } = backend("enqueued");
		registerReviewProvider(provider);

		const { text, details } = await merged();

		expect(merges, "it was handed to the queue").toHaveLength(1);
		expect(text).toBe(
			`▷ shop/world#438 enqueued. ${UNGATED} It lands when the queue reaches it, and not at all if its checks fail, so do not prune the branch on the strength of this.`,
		);
		expect(details).toEqual({
			ok: true,
			merged: false,
			enqueued: true,
			mergeGate: "none",
		});
	});

	it("says none ran before that it let go of a change it was attached to", async () => {
		const { provider } = backend("merged");
		registerReviewProvider(provider);

		const { text, details } = await merged({}, { attached: true });

		expect(text).toBe(
			`✔ shop/world#438 merged at deadbeefcafe. ${UNGATED} Detached, since it is no longer what you are working on.`,
		);
		expect(details).toMatchObject({ detached: true, mergeGate: "none" });
	});

	it("says none ran on top of what the person is asked, before anything merges", async () => {
		// The answer comes once it has merged; whoever can still stop it
		// reads the panel, which a merge turned back quotes whole.
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);

		const { text } = await merged({}, { ctx: turningBack() });

		expect(merges, "turned back, nothing merged").toEqual([]);
		expect(text).toContain(`⊘ ${UNGATED}\n\n▶ shop/world#438`);
	});
});

describe("a merge that says nothing of a gate", () => {
	it("is one its repo's gate passed", async () => {
		const root = mkdtempSync(join(tmpdir(), "ungated-"));
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		reviewIs(PASSING);

		let said: Awaited<ReturnType<typeof merged>>;
		try {
			said = await merged({ repo: root });
		} finally {
			rmSync(root, { recursive: true, force: true });
		}

		expect(merges, "the gate let it through").toEqual([{ expectedHead: AT }]);
		expect(said.text).toBe("✔ shop/world#438 merged at deadbeefcafe.");
		expect(said.details).toEqual({
			ok: true,
			merged: true,
			detached: false,
			commit: "deadbeefcafe",
		});
	});

	it("is one its repo's gate passed that a queue then took", async () => {
		const root = mkdtempSync(join(tmpdir(), "ungated-"));
		const { provider, merges } = backend("enqueued");
		registerReviewProvider(provider);
		reviewIs(PASSING);

		let said: Awaited<ReturnType<typeof merged>>;
		try {
			said = await merged({ repo: root });
		} finally {
			rmSync(root, { recursive: true, force: true });
		}

		expect(merges, "the gate let it through").toEqual([{ expectedHead: AT }]);
		expect(said.text).toBe(
			"▷ shop/world#438 enqueued. It lands when the queue reaches it, and not at all if its checks fail, so do not prune the branch on the strength of this.",
		);
		expect(said.details).toEqual({ ok: true, merged: false, enqueued: true });
	});

	it("is one its repo's gate passed, as the person is asked", async () => {
		const root = mkdtempSync(join(tmpdir(), "ungated-"));
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		reviewIs(PASSING);

		let text: string;
		try {
			({ text } = await merged({ repo: root }, { ctx: turningBack() }));
		} finally {
			rmSync(root, { recursive: true, force: true });
		}

		expect(merges, "turned back, nothing merged").toEqual([]);
		expect(text).toContain("▶ shop/world#438");
		expect(text).not.toContain("No merge gate");
	});

	it("is one refused for a gate whose checkout isn't there", async () => {
		// A gate that can't run refuses; read as no gate named, it would
		// merge unread and say so as though that were the machine's config.
		const root = mkdtempSync(join(tmpdir(), "ungated-"));
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		reviewIs({ merge: { gates: { [KEY]: `test ${AT} =` } } });

		let text: string;
		try {
			({ text } = await merged({ repo: join(root, "gone") }));
		} finally {
			rmSync(root, { recursive: true, force: true });
		}

		expect(merges, "nothing merged").toEqual([]);
		expect(text).toMatch(/^⊘ .*there is no such folder\. Not merged/u);
		expect(text).not.toContain("No merge gate");
	});

	it.each([
		["a review section that is no object", "gates"],
		[
			"a key under merge that nothing reads",
			{ merge: { gate: { [KEY]: `test ${AT} =` } } },
		],
		[
			"merge written in another case",
			{ Merge: { gates: { [KEY]: `test ${AT} =` } } },
		],
		["a gate that names no command", { merge: { gates: { [KEY]: {} } } }],
	])(
		"is one refused for %s, naming the file to mend",
		async (_what, review) => {
			// Read as no gate named, each would merge unread; refused with no
			// file named, a session nobody watches has nothing to mend.
			const { provider, merges } = backend("merged");
			registerReviewProvider(provider);
			reviewIs(review);

			const { text } = await merged();

			expect(merges, "nothing merged").toEqual([]);
			expect(text).toMatch(/^⊘ review/u);
			expect(
				text.endsWith(
					` It is read from sections.review in ${packageConfigPath()}: mend it there, then merge again. Not merged.`,
				),
				text,
			).toBe(true);
			expect(text).not.toContain("No merge gate");
		},
	);

	it("is one refused for a review section written at the file's root, where nothing reads it", async () => {
		// The shape a sample without its `sections` invites: read as no
		// gate named, a machine laid from it merges every change unread.
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({ version: 1, review: PASSING, sections: {} }),
		);

		const { text } = await merged();

		expect(merges, "nothing merged").toEqual([]);
		expect(text).toBe(
			`⊘ The package config at ${packageConfigPath()} holds "review" at its root, where nothing reads it: a section is read from under "sections". So whether ${KEY} names a merge gate can't be known, and nothing was merged; mend the file, then merge again.`,
		);
	});

	it("is one refused for a config that can't be read", async () => {
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(packageConfigPath(), "{ not json");

		const { text } = await merged();

		expect(merges, "nothing merged").toEqual([]);
		expect(text).toMatch(/^⊘ .*can't be known, and nothing was merged/u);
		expect(text).not.toContain("No merge gate");
	});
});
