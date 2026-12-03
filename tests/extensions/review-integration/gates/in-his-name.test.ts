/**
 * A review in the person's name carries none of our workings.
 *
 * One went out on a colleague's change naming a council round's id,
 * fix-afters with our dates and a section on our own open changes. The
 * gate refuses each mark by name, and asks at the gate whether changes
 * the description names were read when the review never mentions them.
 */

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	cellAddresses,
	dependenciesAsked,
	workingsComplaint,
} from "../../../../extensions/review-integration/in-his-name.ts";

/** A review shaped like the one that went out, its marks kept. */
const POSTED = [
	"Reviewed at aa64f3ec, with a full council round behind it (council-20261202T224628413-000076: 8 critical findings, 30 others). I read all 29 patches.",
	"### Overlap With Our Open Changes\n\n- **#2604683:** touches reader.nix.",
	"### Not Blocking\n\nFix-afters, Fri 4 Dec 18:00 UTC:\n- **Docs:** stale.",
].join("\n\n");

/** A quests folder holding the given quests' folders. */
function questsWith(...ids: string[]): string {
	const root = mkdtempSync(join(tmpdir(), "in-his-name-"));
	for (const id of ids) mkdirSync(join(root, id));
	return root;
}

describe("refusing our workings in a review in the person's name", () => {
	it("passes a review written as the person", () => {
		expect(
			workingsComplaint(
				[
					"The rollout is sound; one change to the reader's secret is still needed.",
				],
				new Set(["IKQ63G"]),
			),
		).toBeUndefined();
	});

	it("names each mark the posted review carried", () => {
		const said = workingsComplaint([POSTED], new Set()) ?? "";
		expect(said).toContain("a review round's id");
		expect(said).toContain("a fix-after");
		expect(said).toContain("our own open changes");
	});

	it("knows every pass's round, not only a council's", () => {
		for (const pass of ["judge", "critique", "audit", "stack"]) {
			expect(
				workingsComplaint(
					[`See ${pass}-20261202T224628413-000004.`],
					new Set(),
				),
				pass,
			).toContain("a review round's id");
		}
	});

	it("knows a fix-after however it is spelt, but not plain English", () => {
		for (const said of ["Fix afters, Friday:", "Two fixafters."]) {
			expect(workingsComplaint([said], new Set()), said).toContain(
				"a fix-after",
			);
		}
		expect(
			workingsComplaint(["We can fix after the deploy."], new Set()),
		).toBeUndefined();
	});

	it("knows our open changes in prose or a bold label, not only a heading", () => {
		for (const said of [
			"It overlaps with our open changes on the reader.",
			"It overlaps with our PRs on the reader.",
			"**Overlap with our PRs:** #2604683.",
			"- **Overlap with our change:** #2604683 touches it too.",
			"1. ## Our Changes Here",
			"It overlaps our PRs on the reader.",
			"It overlapped with our changes last week.",
			"Two of our other open PRs touch it.",
			"**Touching our changes:** #2604683.",
			"- __Beside our PRs__ it reads well.",
			// Round 000014 A to C on #2659: a label inside other marks, an
			// underscore's label opening on our words, and spaces GitHub
			// shows as one.
			"***Touching our changes:*** #2604683.",
			"_**Our PRs**_ touch it.",
			"> **Overlap with our PRs:** none.",
			"|**Our changes**| #2604683 |",
			'"**Our changes**" touch it.',
			"__Our open PRs:__ #2604683",
			"It overlaps  with our  PRs.",
			"It overlaps with our\u00a0PRs.",
			"It overlaps with our\nPRs on the reader.",
		]) {
			expect(workingsComplaint([said], new Set()), said).toContain(
				"our own open changes",
			);
		}
		expect(
			workingsComplaint(["This undoes our change to the reader."], new Set()),
			"the person's own plain words",
		).toBeUndefined();
	});

	// 1OGSE7's round 000007 A: plain words between two bold spans, or two
	// dunder names, are never one bold label.
	it("reads the words between two bold spans as plain", () => {
		for (const said of [
			"**Reader:** this undoes our change to it. **Writer:** fine.",
			"__init__ keeps our change as __main__ does.",
			"A snake__case name keeps our change x__y as it was.",
		]) {
			expect(workingsComplaint([said], new Set()), said).toBeUndefined();
		}
	});

	it("names only the sessions it knows, so other hex goes out", () => {
		const addresses = new Set(["5B95A0DA"]);
		expect(workingsComplaint(["5B95A0DA read it."], addresses)).toContain(
			"a cell's address: 5B95A0DA",
		);
		expect(
			workingsComplaint(["The key is 3F2A9C1E, as the docs say."], addresses),
			"hex no session of ours has",
		).toBeUndefined();
	});

	it("names a cell by its address, only as a whole word", () => {
		const addresses = new Set(["IKQ63G"]);
		expect(
			workingsComplaint(["As IKQ63G read it, this holds."], addresses),
		).toContain("a cell's address: IKQ63G");
		expect(
			workingsComplaint(["XIKQ63GX is a symbol here."], addresses),
		).toBeUndefined();
		expect(
			workingsComplaint(["ikq63g agreed."], addresses),
			"in small letters",
		).toContain("a cell's address: ikq63g");
	});

	it("finds a mark in an anchored remark, not only the body", () => {
		expect(
			workingsComplaint(["Looks right.", "A fix-after for Friday."], new Set()),
		).toContain("a fix-after");
	});
});

describe("knowing our cells' addresses", () => {
	it("reads each quest folder's last six letters", () => {
		const root = questsWith(
			"QEST-20261025-85PKB2",
			"QEST-20261007-WCJQSG",
			"QEST-20261007-123456",
			"notes",
		);
		expect([...cellAddresses(root)].sort()).toEqual(["85PKB2", "WCJQSG"]);
	});

	it("knows each session the mesh has a presence for", () => {
		const presence = mkdtempSync(join(tmpdir(), "in-his-name-presence-"));
		writeFileSync(
			join(presence, "01a23928-ed9b-756e-91d4-f5d85b95a0da.json"),
			"{}",
		);
		writeFileSync(join(presence, "notes.txt"), "");
		expect([...cellAddresses(questsWith(), presence)]).toEqual(["5B95A0DA"]);
	});

	// 1OGSE7's round 000007 B: an ended session leaves its presence, but
	// the quest workflow keeps its record.
	it("knows an ended session by the record the quest workflow keeps", () => {
		const none = join(tmpdir(), "no-such-presence-here");
		const records = mkdtempSync(join(tmpdir(), "in-his-name-records-"));
		writeFileSync(
			join(records, "01a1ecc0-0ce5-76e8-8e98-0c2d25243c75.json"),
			"{}",
		);
		expect([...cellAddresses(questsWith(), none, records)]).toEqual([
			"25243C75",
		]);
	});

	it("knows none when the folders are missing", () => {
		const none = join(tmpdir(), "no-such-quests-here");
		expect(cellAddresses(none, none, none).size).toBe(0);
	});
});

describe("asking whether named changes were read", () => {
	const description =
		"Depends on #2604683 and https://example.test/shop/world/pull/2605043.";

	it("asks of each named change the review never mentions", () => {
		const asked =
			dependenciesAsked(description, ["Reads well."], "shop/world#2605308") ??
			"";
		expect(asked).toContain("#2604683");
		expect(asked).toContain("#2605043");
	});

	it("asks nothing once the review mentions them", () => {
		expect(
			dependenciesAsked(
				description,
				["Read beside #2604683 and 2605043."],
				"shop/world#2605308",
			),
		).toBeUndefined();
	});

	it("never asks of the change's own number", () => {
		expect(
			dependenciesAsked("Supersedes #2605308.", [""], "shop/world#2605308"),
		).toBeUndefined();
	});
});
