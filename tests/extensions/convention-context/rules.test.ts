import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildBindingRules } from "../../../extensions/convention-context/rules.ts";
import {
	ISSUE_SECTIONS,
	PR_SECTIONS,
	PR_SHAPE,
} from "../../../lib/core/sections/index.ts";

function skill(relPath: string): string {
	return readFileSync(
		fileURLToPath(new URL(`../../../${relPath}`, import.meta.url)),
		"utf8",
	);
}

describe("buildBindingRules", () => {
	const rules = buildBindingRules();

	it("names every PR and issue section verbatim", () => {
		for (const heading of [...PR_SECTIONS, ...ISSUE_SECTIONS]) {
			expect(rules).toContain(heading);
		}
	});

	it("names each governing skill", () => {
		for (const skillName of [
			"prose-standard",
			"github-pr-format",
			"github-issue-format",
			"commit-format",
			"slack-guide",
			"review-guide",
		]) {
			expect(rules).toContain(skillName);
		}
	});

	it("says which tool opens a change", () => {
		// The one convention here that is about reaching for the right tool
		// rather than about what to write. It rides every prompt because a
		// skill description only helps somebody who goes looking, and the
		// failure it prevents is reaching for `gh pr create` without ever
		// wondering whether something else was meant.
		expect(rules).toContain("review_offer");
		expect(rules).toContain("gh pr create");
	});

	it("states the prose prohibitions the prose-standard skill defines", () => {
		const prose = skill("skills/prose-standard/SKILL.md");
		// The block claims these rules, and prose-standard must back
		// each claim, or the resident reminder has drifted from its
		// source.
		expect(rules.toLowerCase()).toContain("emdash");
		expect(prose.toLowerCase()).toContain("emdash");
		expect(rules.toLowerCase()).toContain("canadian");
		expect(prose).toContain("Canadian");
	});

	it("stays compact", () => {
		// A resident block rides every prompt, so it must not balloon
		// the default context. Cap it well under a screenful. The PR shape
		// line raised it from 1200: a model that knows the TL;DR has 40
		// words writes it once, and one that learns it from a refusal
		// writes it twice. The causes line raised it from 1400: it replaced a
		// classifier that refused 2,372 mesh messages in the week to 6
		// December and saved none.
		expect(rules.length).toBeLessThan(1550);
	});

	it("says causes up front, as the prose standard does", () => {
		expect(rules).toContain("your reading until a test settles it");
		expect(skill("skills/prose-standard/SKILL.md")).toContain(
			"#### Causes Told as Fact",
		);
	});

	it("states the PR limits the gate holds a body to", () => {
		for (const heading of PR_SECTIONS) {
			const words = PR_SHAPE.sections[heading]?.words;
			expect(rules).toContain(String(words));
		}
	});
});
