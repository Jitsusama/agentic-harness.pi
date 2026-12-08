/**
 * What the away tool teaches of the line that says a reply needs the
 * person.
 *
 * Joel, 8 December: sessions that had saved a Slack draft ended their
 * replies "Needs you: send the draft from your Slack drafts" and laid
 * a row on his list for it. "i didn't ask, you need to"; "stop
 * blocking on me". A draft saved for him is his to send when he
 * likes, and nothing waits on it: the session says once where it is
 * and goes on.
 */

import { describe, expect, it } from "vitest";
import { AWAY_TOOL } from "../../../extensions/away-workflow/tool-words.ts";

describe("the line that says a reply needs the person", () => {
	it("is never for a draft saved for them to send", () => {
		const taught = AWAY_TOOL.promptGuidelines.find((line) =>
			line.includes("`Needs you:`"),
		);

		expect(taught).toContain(
			"A draft saved for them to send is no wait on them: say once where it is and carry on, never as a `Needs you:` line.",
		);
	});
});
