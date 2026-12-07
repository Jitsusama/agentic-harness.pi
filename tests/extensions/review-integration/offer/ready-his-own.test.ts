/**
 * In a repository of the person's own a change is marked ready, or
 * proposed for review, with no council of ours started: the rule that
 * holds a change for one (Joel, 17 November: "we must run our own
 * reviews on everything before asking for reviews from others") is
 * about asking other people, and there nobody else is asked. The
 * writer merges once its checks pass and a council reads it after.
 * Naming reviewers asks other people wherever the change lives.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { witnessCouncilsWith } from "../../../../extensions/review-integration/reviewed-first.ts";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import {
	activate,
	type ExecAnswers,
	HEADLESS,
	toolNamed,
} from "../../support/review-extension.ts";

/** One open draft by joel in `repo`, read by joel. */
const answers = (repo: string): ExecAnswers => ({
	[`${repo}/pulls/31`]: {
		stdout: JSON.stringify({
			number: 31,
			title: "Teach the widget to swim",
			body: "It sinks today.",
			state: "open",
			draft: true,
			merged_at: null,
			user: { login: "joel" },
			base: { ref: "main" },
			head: { ref: "topic", sha: "abc1234" },
			html_url: `https://github.com/${repo}/pull/31`,
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	"api user": { stdout: JSON.stringify({ login: "joel", name: "Joel" }) },
});

/** Keep `own` as the repositories the person lists as their own. */
const listing = (own: unknown) => {
	mkdirSync(dirname(packageConfigPath()), { recursive: true });
	writeFileSync(
		packageConfigPath(),
		JSON.stringify({ sections: { review: { own } } }),
	);
};

afterEach(() => rmSync(packageConfigPath(), { force: true }));

/** review_offer over one change in `repo` that no council of ours has read. */
const unread = (repo: string) => {
	const stub = activate(answers(repo));
	witnessCouncilsWith(async () => false);
	const offer = async (params: object) => {
		const answer = (await toolNamed(stub, "review_offer").execute(
			"x",
			{ change: `https://github.com/${repo}/pull/31`, ...params },
			undefined,
			undefined,
			HEADLESS,
		)) as { content: { text: string }[] };
		return answer.content.map((part) => part.text).join("\n");
	};
	return { offer };
};

const HELD = "No council of ours has read";

describe("marking a change ready that no council of ours has read", () => {
	it("goes ahead in a repository the host says is the signed-in person's", async () => {
		const { offer } = unread("Joel/widgets");

		expect(await offer({ action: "ready" })).not.toContain(HELD);
	});

	it("waits for a council in a repository that is another's", async () => {
		const { offer } = unread("Shopify/world");

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("goes ahead in a repository the person lists as their own", async () => {
		listing(["shopify/world"]);
		const { offer } = unread("Shopify/world");

		expect(await offer({ action: "ready" })).not.toContain(HELD);
	});

	it("waits where the list names another repository, or part of this one's name", async () => {
		listing(["shopify/else", "world"]);
		const { offer } = unread("Shopify/world");

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("still waits to be put to reviewers, in their own repository too", async () => {
		const { offer } = unread("Joel/widgets");

		expect(
			await offer({ action: "reviewers", reviewers: ["robin"] }),
		).toContain(HELD);
	});
});
