import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import type { PrCommand } from "../../../extensions/pr-guardian/parse.ts";
import { createPrGuardian } from "../../../extensions/pr-guardian/review.ts";
import { composePrBody } from "../../../lib/core/sections/index.ts";

/** A fake pi/ctx pair with no UI and an empty signature store. */
function noUiContext(): { pi: ExtensionAPI; ctx: ExtensionContext } {
	const pi = { appendEntry: () => {} } as unknown as ExtensionAPI;
	const ctx = {
		hasUI: false,
		sessionManager: { getEntries: () => [] },
	} as unknown as ExtensionContext;
	return { pi, ctx };
}

function prCommand(body: string, title = "A Descriptive Title"): PrCommand {
	// The command's textual parts (prefix, prPart, extraFlags, suffix,
	// openerRest) left this type when splicing moved to the command
	// model; a review only ever reads what is being said, not how the
	// line was written.
	return { action: "create", title, body, prNumber: null };
}

const cleanBody = composePrBody({
	tldr: "The thing works again.",
	problem: "The thing was broken.",
	solution: "We fixed it, so it works.",
	validation: "A test proves it.",
});

describe("createPrGuardian parse", () => {
	it("reads a body the command names by path, so the gates see it", () => {
		const { pi } = noUiContext();
		const cwd = mkdtempSync(join(tmpdir(), "pr-body-"));
		writeFileSync(join(cwd, "body.md"), cleanBody);

		const parsed = createPrGuardian(pi).parse(
			'gh pr create --title "A Descriptive Title" --body-file body.md',
			{
				cwd,
				sessionManager: { getSessionId: () => "a-session" },
			} as unknown as ExtensionContext,
		);

		expect(parsed?.body).toBe(cleanBody.trimEnd());
	});
});

describe("createPrGuardian review without a UI", () => {
	it("blocks a body with an invented section even with no UI", async () => {
		const { pi, ctx } = noUiContext();
		const result = await createPrGuardian(pi).review(
			prCommand(`${cleanBody}\n\n### Notes\nextra`),
			ctx,
		);
		expect(result).toHaveProperty("block");
	});

	it("allows a clean body without invoking the panel", async () => {
		const { pi, ctx } = noUiContext();
		const result = await createPrGuardian(pi).review(prCommand(cleanBody), ctx);
		expect(result).toBeUndefined();
	});

	it("blocks a conventional-commit title even with a clean body", async () => {
		const { pi, ctx } = noUiContext();
		const result = await createPrGuardian(pi).review(
			prCommand(cleanBody, "chore(monitoring): define the policies as code"),
			ctx,
		);
		expect(result).toHaveProperty("block");
		if (result && "block" in result) {
			expect(result.reason).toMatch(/conventional commit/i);
		}
	});

	it("blocks a sentence-case title on a title-only edit with no body", async () => {
		const { pi, ctx } = noUiContext();
		const titleOnlyEdit: PrCommand = {
			action: "edit",
			title: "attribute replica memory to git subprocesses",
			body: null,
			prNumber: "42",
		};
		const result = await createPrGuardian(pi).review(titleOnlyEdit, ctx);
		expect(result).toHaveProperty("block");
		if (result && "block" in result) {
			expect(result.reason).toMatch(/Title Case/i);
		}
	});

	it("blocks a title over 72 characters even with a clean body", async () => {
		const { pi, ctx } = noUiContext();
		const tooLong =
			"Add a Very Long Descriptive Title That Goes Well Past the Seventy Two Character Limit";
		const result = await createPrGuardian(pi).review(
			prCommand(cleanBody, tooLong),
			ctx,
		);
		expect(result).toHaveProperty("block");
		if (result && "block" in result) {
			expect(result.reason).toContain("72");
		}
	});
});
