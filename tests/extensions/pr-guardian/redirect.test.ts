/**
 * Sending `gh pr create` to the tool that can actually reach the repo.
 *
 * Skill descriptions and a resident reminder both help somebody who
 * wonders whether another tool exists. Neither helps the case that keeps
 * happening: reaching for `gh pr create` without wondering at all, in a
 * repo whose changes GitHub cannot see, and reading "Could not resolve to
 * a PullRequest" as a wrong number.
 *
 * So the guardian says it at the moment it matters. Block once, relent on
 * a repeat exactly as the title, section and prose gates do, so it cannot
 * loop and a person who means `gh` can still have it.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import type { PrCommand } from "../../../extensions/pr-guardian/parse.ts";
import { createPrGuardian } from "../../../extensions/pr-guardian/review.ts";
import {
	clearReviewProviders,
	registerReviewProvider,
} from "../../../lib/core/review/index.ts";
import { composePrBody } from "../../../lib/core/sections/index.ts";
import { stubProvider } from "../../support/stub-provider.ts";

const cleanBody = composePrBody({
	tldr: "The thing works again.",
	problem: "The thing was broken.",
	solution: "We fixed it, so it works.",
	validation: "A test proves it.",
});

function prCommand(action: "create" | "edit" = "create"): PrCommand {
	return {
		action,
		title: "A Descriptive Title",
		body: cleanBody,
		prNumber: action === "edit" ? "2001696" : null,
	};
}

/** The origin of a checkout whose changes GitHub cannot see. */
const ELSEWHERE = "git@longshore.harbour.test:quay/world.git";

/** The origin of a checkout GitHub hosts. */
const ON_GITHUB = "git@github.com:Jitsusama/agentic-harness.pi.git";

/**
 * A pi/ctx pair with no UI, in a checkout of the origin given,
 * remembering what signatures were stored.
 */
function context(
	stored: string[] = [],
	origin = ELSEWHERE,
): {
	pi: ExtensionAPI;
	ctx: ExtensionContext;
	stored: string[];
} {
	// exec sits on the extension API, which is what the guardian factory
	// captures, rather than on the per-call context.
	const pi = {
		appendEntry: (_type: string, data: string) => {
			stored.push(data);
		},
		exec: async () => ({
			code: 0,
			stdout: origin,
			stderr: "",
		}),
	} as unknown as ExtensionAPI;
	const ctx = {
		hasUI: false,
		cwd: "/src/world",
		sessionManager: {
			getEntries: () =>
				stored.map((data) => ({
					type: "custom",
					customType: "gate-block-signature",
					data,
				})),
		},
	} as unknown as ExtensionContext;
	return { pi, ctx, stored };
}

/** A provider that claims a checkout of its own host's and can open changes. */
function hostingProvider() {
	return stubProvider({
		id: "meteorite",
		priority: 50,
		claimRepo: (probe) =>
			probe.remoteUrls?.includes(ELSEWHERE)
				? { key: "meteorite:quay/world" }
				: null,
		capabilities: {
			authoring: {
				propose: true,
				proposeStack: true,
				reviewersAt: "creation",
				retarget: "stack",
				setDraft: false,
				close: true,
				reopen: false,
				merge: true,
				labels: true,
				assignees: true,
				identifies: "email",
				rerunChecks: false,
				refusesWhileEnqueued: true,
			},
		},
	});
}

afterEach(() => clearReviewProviders());

describe("redirecting gh pr create to the review tools", () => {
	it("blocks and names the tool when a provider serves the checkout", async () => {
		registerReviewProvider(hostingProvider());
		const { pi, ctx } = context();

		const result = await createPrGuardian(pi).review(prCommand(), ctx);

		expect(result).toHaveProperty("block");
		const reason = result && "reason" in result ? result.reason : "";
		expect(reason).toContain("review_offer");
		expect(reason).toContain("meteorite");
	});

	it("relents on a repeat, so it cannot loop", async () => {
		registerReviewProvider(hostingProvider());
		const stored: string[] = [];
		const first = context(stored);
		await createPrGuardian(first.pi).review(prCommand(), first.ctx);

		// Same command again, with the signature the first block stored.
		const second = context(stored);
		const result = await createPrGuardian(second.pi).review(
			prCommand(),
			second.ctx,
		);

		expect(result).toBeUndefined();
	});

	it("leaves gh alone where GitHub is the host, since gh reaches it", async () => {
		// The redirect exists for a change gh cannot see. Where GitHub hosts
		// the repo, gh is the right instrument, and blocking it here said
		// "this checkout is served by the github provider, not by GitHub",
		// which contradicts itself. Found by running into it: opening a PR on
		// a plain GitHub repo is exactly this case.
		registerReviewProvider(
			stubProvider({
				id: "github",
				priority: 10,
				claimRepo: (probe) =>
					probe.remoteUrls?.includes(ON_GITHUB)
						? { key: "github:Jitsusama/agentic-harness.pi" }
						: null,
				capabilities: {
					authoring: {
						propose: true,
						proposeStack: false,
						reviewersAt: "any-time",
						retarget: "change",
						setDraft: true,
						close: true,
						reopen: true,
						merge: true,
						labels: true,
						assignees: true,
						identifies: "login",
						rerunChecks: true,
						refusesWhileEnqueued: true,
					},
				},
			}),
		);
		const { pi, ctx } = context([], ON_GITHUB);

		const result = await createPrGuardian(pi).review(prCommand(), ctx);

		expect(result).toBeUndefined();
	});

	it("says nothing when no provider claims the checkout", async () => {
		// A plain GitHub repo, where `gh` is the right tool.
		const { pi, ctx } = context();

		const result = await createPrGuardian(pi).review(prCommand(), ctx);

		expect(result).toBeUndefined();
	});

	it("leaves an edit alone, since -R may name another repo", async () => {
		// Creating uses the branch in this checkout, so the checkout's
		// provider is the right question. An edit names a change that may
		// live anywhere, and the skills cover that case in words.
		registerReviewProvider(hostingProvider());
		const { pi, ctx } = context();

		const result = await createPrGuardian(pi).review(prCommand("edit"), ctx);

		expect(result).toBeUndefined();
	});
});
