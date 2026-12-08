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

describe("what the away tool teaches of a message saved as a draft", () => {
	const taught = AWAY_TOOL.promptGuidelines.filter((line) =>
		line.includes("saved as a draft"),
	);

	it("says in one line of its own that it is the person's to send when they like", () => {
		expect(taught).toHaveLength(1);
		expect(taught[0]).toMatch(
			/^A message saved as a draft for the user to send \(a Slack draft, say\) is theirs to send when they like, away or not: say once where it is and carry on by a road of your own\./,
		);
	});

	// A council, 8 December: taught beside `Needs you:` alone, an away run
	// could still end `Blocked:` on it, or on a question about it, and
	// each of those lists the session as needing him.
	it("names every ending that would list the session as needing them", () => {
		expect(taught[0]).toMatch(
			/never a `Needs you:` line, a `Blocked:` line or a closing question\.$/,
		);
	});

	// The same council: "a draft" is also a draft pull request and a
	// review's draft, and a review's draft does wait on his word.
	it("speaks of a message, not of every draft", () => {
		const others = AWAY_TOOL.promptGuidelines.filter(
			(line) => /\bdraft\b/.test(line) && !line.includes("message saved"),
		);

		expect(others).toEqual([]);
	});
});
