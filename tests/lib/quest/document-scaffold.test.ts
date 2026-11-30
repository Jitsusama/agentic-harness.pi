import { describe, expect, it } from "vitest";
import { scaffoldDocument } from "../../../lib/internal/quest/creation/scaffold.ts";
import type { DocumentKind } from "../../../lib/quest/index.ts";

/** The `##` headings a freshly drafted document of `kind` has, in order. */
function headingsOf(kind: DocumentKind): string[] {
	const body = scaffoldDocument({
		frontMatter: {
			id: "RSCH-20261130-AAAAAA",
			kind,
			quest: "QEST-20261130-BBBBBB",
			stage: "draft",
			updated: "2026-11-30",
		},
		title: "A Question",
	});
	return body
		.split("\n")
		.filter((line) => line.startsWith("## "))
		.map((line) => line.slice("## ".length));
}

describe("scaffoldDocument", () => {
	it.each(["research", "brief", "report"] as const)(
		"opens a %s with a section for its reader",
		(kind) => {
			expect(headingsOf(kind)[0]).toBe("For the Reader");
		},
	);

	it("asks the reader's section for each thing a reader needs, in order", () => {
		const body = scaffoldDocument({
			frontMatter: {
				id: "RSCH-20261130-AAAAAA",
				kind: "research",
				quest: "QEST-20261130-BBBBBB",
				stage: "draft",
				updated: "2026-11-30",
			},
			title: "A Question",
		});
		const reader = body.split("## For the Reader")[1]?.split("\n## ")[0] ?? "";
		const asks = [...reader.matchAll(/\*\*([^*]+):\*\*/g)].map((m) => m[1]);
		expect(asks).toEqual([
			"Asked",
			"Answer",
			"Why",
			"Shown",
			"Not shown",
			"Can't do",
			"Next",
			"Needed from you",
		]);
	});

	it("keeps the detail below the reader's section", () => {
		expect(headingsOf("research")).toEqual([
			"For the Reader",
			"Question",
			"Method",
			"Findings",
			"Verdict",
		]);
	});

	it("opens a plan with its Spirit, since a plan is worked rather than read once", () => {
		expect(headingsOf("plan")[0]).toBe("Spirit");
		expect(headingsOf("plan")).not.toContain("For the Reader");
	});
});
