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

/** Merge 438 from `repo`, answering what the tool said and its details. */
async function merged(
	params: Record<string, unknown> = {},
): Promise<{ text: string; details: unknown }> {
	const tool = toolNamed(activate(), "review_offer");
	const answer = (await tool.execute(
		"1",
		{ action: "merge", change: "438", ...params },
		undefined,
		undefined,
		HEADLESS,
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
			gate: "none",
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
			gate: "none",
		});
	});
});

describe("a merge that says nothing of a gate", () => {
	it("is one its repo's gate passed", async () => {
		const root = mkdtempSync(join(tmpdir(), "ungated-"));
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);
		reviewIs({
			merge: {
				gates: {
					[KEY]: { command: `test ${AT} =`, minutes: 1, base: "queued" },
				},
			},
		});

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

	it("is one refused for a head it is not at, gate or none", async () => {
		const { provider, merges } = backend("merged");
		registerReviewProvider(provider);

		const { text } = await merged({
			expectedHead: "b8210c7409c9c25e5c62ac0cbe0d84d8c2ea0d33",
		});

		expect(merges, "nothing merged").toEqual([]);
		expect(text).toMatch(/^⊘ /u);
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
