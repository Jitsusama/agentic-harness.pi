/**
 * Which looks are refused for what a change's host says of who wrote
 * it: every agent proposes under the person's own account, so a change
 * that account wrote never goes on his list. Each refusal ends on the
 * calls that work from where the session stands.
 */

import { describe, expect, it } from "vitest";
import {
	authoredRefusal,
	OWN_CHANGE_REFUSED,
} from "../../../../lib/mesh/looks/own-changes.ts";

const PR = "https://github.com/jitsusama/agentic-harness.pi/pull/2188";

/** The calls that review a session's own change, as a refusal ends on them. */
const REVIEW_IT =
	"call review_ask with action council and the change, fix what holds, then call review_offer with action ready, and again with action reviewers and who should read it.";

/** What a session sure the change is its own is told to do instead. */
const OWN =
	"The person reviews no change his sessions put up (Joel, 24 November: review it yourself, take it out of draft and ask for review when you are comfortable with it). What only he can decide goes to him in words, never as the change on his look list: call mesh_send with intent question, to person, saying what to decide. For the change itself, " +
	REVIEW_IT;

/** What a session that can't be sure whose change it is is told. */
const UNSURE = `If someone else wrote it, call mesh_send with intent question, to person, giving its link, what it is and why he should look. If one of his sessions wrote it, review it yourself: ${REVIEW_IT}`;

describe("refusing a look for who wrote its change", () => {
	it("refuses a change the signed-in account wrote, the rule first and its name after", () => {
		expect(authoredRefusal({ by: "signed-in", author: "Jitsusama" }, PR)).toBe(
			`The account every one of the person's sessions proposes under wrote that change (Jitsusama). ${OWN}`,
		);
	});

	it("refuses a change this session or its quest proposed", () => {
		expect(OWN_CHANGE_REFUSED).toBe(
			`This session or its quest proposed that change. ${OWN}`,
		);
	});

	it("refuses one its host couldn't say the author of, saying why", () => {
		expect(
			authoredRefusal({ by: "unknown", why: "gh is signed out" }, PR),
		).toBe(
			`Its host couldn't say who wrote that change (gh is signed out), and a change his own account wrote never goes on his look list. ${UNSURE}`,
		);
	});

	it.each([
		PR,
		`${PR}/files`,
		`${PR}.diff`,
		"https://delta.shopify.io/shop/world/pull/12",
	])(
		"refuses %s when nothing answered, whatever kind the look is",
		(target) => {
			expect(authoredRefusal({ by: "unanswered" }, target)).toBe(
				`Nothing could say in time who wrote that change, and a change his own account wrote never goes on his look list. ${UNSURE}`,
			);
		},
	);

	it("lets up a page nothing answered for that names no change", () => {
		expect(
			authoredRefusal({ by: "unanswered" }, "https://example.com/docs/a"),
		).toBeUndefined();
	});

	it("lets up someone else's change, and a page no host claims", () => {
		expect(
			authoredRefusal({ by: "other", author: "someone" }, PR),
		).toBeUndefined();
		expect(authoredRefusal({ by: "no-change" }, PR)).toBeUndefined();
	});

	it.each([
		["this session's own", OWN_CHANGE_REFUSED],
		["signed-in", authoredRefusal({ by: "signed-in", author: "me" }, PR)],
		["unknown", authoredRefusal({ by: "unknown", why: "no viewer" }, PR)],
		["unanswered", authoredRefusal({ by: "unanswered" }, PR)],
	])("ends on the calls that work, in plain letters: %s", (_, refused) => {
		expect(refused?.endsWith(REVIEW_IT), refused).toBe(true);
		expect(refused).toContain("call mesh_send with intent question, to person");
		expect(refused, "a call is said in words, not as code").not.toContain("`");
	});

	it.each([
		{ by: "unknown", why: "no viewer" } as const,
		{ by: "unanswered" } as const,
	])("names a way to reach him about a colleague's change when $by", (said) => {
		const refused = authoredRefusal(said, PR) ?? "";
		expect(refused).toContain("If someone else wrote it");
		expect(refused).not.toContain("The person reviews no change");
	});
});
