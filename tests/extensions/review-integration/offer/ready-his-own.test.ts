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
const unread = (repo: string, more: ExecAnswers = {}) => {
	const stub = activate({ ...more, ...answers(repo) });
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

/** The change's diff as its host answers it: one file edited at each path. */
const touching = (...paths: string[]): ExecAnswers => ({
	"pr diff 31": {
		stdout: paths
			.flatMap((path) => [
				`diff --git a/${path} b/${path}`,
				"index 1111111..2222222 100644",
				`--- a/${path}`,
				`+++ b/${path}`,
				"@@ -1 +1 @@",
				"-sinks",
				"+floats",
			])
			.concat("")
			.join("\n"),
	},
});

/** The person's own corner of a repository an organisation holds. */
const CORNER = [{ repo: "shopify/world", paths: ["home/their-corner/"] }];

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

describe("marking ready, unread, in a repository listed as their own under some paths", () => {
	it("goes ahead where every file the change touches lies under them", async () => {
		listing(CORNER);
		const { offer } = unread(
			"Shopify/world",
			touching("home/their-corner/a.nix", "home/their-corner/deep/b.nix"),
		);

		expect(await offer({ action: "ready" })).not.toContain(HELD);
	});

	it("waits where one file lies outside them, since that part asks other people", async () => {
		listing(CORNER);
		const { offer } = unread(
			"Shopify/world",
			touching("home/their-corner/a.nix", "areas/core/x.rb"),
		);

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits where a folder only begins with their corner's name", async () => {
		listing(CORNER);
		const { offer } = unread(
			"Shopify/world",
			touching("home/their-corner-too/a.nix"),
		);

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits where the change moves a file out from under them", async () => {
		listing(CORNER);
		const { offer } = unread("Shopify/world", {
			"pr diff 31": {
				stdout: [
					"diff --git a/home/their-corner/x.rb b/areas/core/x.rb",
					"similarity index 100%",
					"rename from home/their-corner/x.rb",
					"rename to areas/core/x.rb",
					"",
				].join("\n"),
			},
		});

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits where one file's path can't be read, since it may lie outside them", async () => {
		listing(CORNER);
		const { offer } = unread("Shopify/world", {
			"pr diff 31": {
				stdout: [
					touching("home/their-corner/a.nix")["pr diff 31"]?.stdout,
					// A name git quotes, in a change with no --- and +++ pair.
					'diff --git "a/areas/core/caf\\303\\251.bin" "b/areas/core/caf\\303\\251.bin"',
					"index 1111111..2222222 100644",
					'Binary files "a/areas/core/caf\\303\\251.bin" and "b/areas/core/caf\\303\\251.bin" differ',
					"",
				].join("\n"),
			},
		});

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits where the change moves a file in from outside them", async () => {
		listing(CORNER);
		const { offer } = unread("Shopify/world", {
			"pr diff 31": {
				stdout: [
					"diff --git a/areas/core/x.rb b/home/their-corner/x.rb",
					"similarity index 100%",
					"rename from areas/core/x.rb",
					"rename to home/their-corner/x.rb",
					"",
				].join("\n"),
			},
		});

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits for a lookalike folder where the corner is listed with no slash after it", async () => {
		listing([{ repo: "shopify/world", paths: ["home/their-corner"] }]);
		const { offer } = unread(
			"Shopify/world",
			touching("home/their-corner-too/a.nix"),
		);

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("waits where the change touches no file at all", async () => {
		listing(CORNER);
		const { offer } = unread("Shopify/world", { "pr diff 31": { stdout: "" } });

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("says, beside the wait, that the list didn't read, so nobody wonders why a listed corner waits", async () => {
		listing([...CORNER, { repo: "shopify/world" }]);
		const { offer } = unread(
			"Shopify/world",
			touching("home/their-corner/a.nix"),
		);

		const waits = await offer({ action: "ready" });

		expect(waits).toContain(HELD);
		expect(waits).toContain(
			"review.own should be a list of repositories, each a name or",
		);
		expect(waits).toContain("so nothing it lists is read as the person's own.");
	});

	it("says nothing of the list beside a wait where it read and another part of the config didn't", async () => {
		mkdirSync(dirname(packageConfigPath()), { recursive: true });
		writeFileSync(
			packageConfigPath(),
			JSON.stringify({
				sections: { review: { posting: "nobody", own: CORNER } },
			}),
		);
		const { offer } = unread("Shopify/world", touching("areas/core/x.rb"));

		const waits = await offer({ action: "ready" });

		expect(waits).toContain(HELD);
		expect(waits).not.toContain("Note:");
	});

	it("waits where the change's files can't be read, or it touches none", async () => {
		listing(CORNER);
		const { offer } = unread("Shopify/world", {
			"pr diff 31": { code: 1, stderr: "the diff is too big" },
		});

		expect(await offer({ action: "ready" })).toContain(HELD);
	});

	it("goes ahead for a file outside them where another entry lists the whole repository", async () => {
		listing([...CORNER, "Shopify/world"]);
		const { offer } = unread("Shopify/world", touching("areas/core/x.rb"));

		expect(await offer({ action: "ready" })).not.toContain(HELD);
	});
});
