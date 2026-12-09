/**
 * What mesh_wait says it is for.
 *
 * Joel, 8 December: a session laid a row on his list for a Slack
 * draft it had saved, as though sending it were a thing only he could
 * do that its work waited on. "stop blocking on me". A saved draft is
 * his to send when he likes: nothing waits on it, so it is no row.
 */

import { describe, expect, it } from "vitest";
import { startSession } from "./support/mesh.ts";

describe("mesh_wait", () => {
	it("says a message saved as a draft for the person to send is no row", async () => {
		const started = await startSession();

		expect(started.tools.get("mesh_wait")?.description).toMatch(
			/Not for a message saved as a draft for them to send \(a Slack draft, a mail draft or any other tool's; not a review's draft\): carry on, and say once, in the reply that ends the run, where it is and that nothing was sent\.$/,
		);
	});

	// The person, the same day, of a commit a session kept back and laid
	// a wait over: "you don't ever need my permission to push a branch."
	// Said before the draft's sentence, which the case above holds last.
	it("says a push of a branch is no row, but for one that replaces or goes to trunk", async () => {
		const started = await startSession();

		expect(started.tools.get("mesh_wait")?.description).toContain(
			" Not for a push of a branch to the remote its checkout fetches from, which needs nobody's word unless it replaces what the remote holds or goes to trunk: push it. Not for a message saved as a draft",
		);
	});

	// A council, 8 December: put after the first sentence, the words
	// made "It shows in the launcher's Needs You" read as the draft.
	it("keeps what it says of the item together", async () => {
		const started = await startSession();

		expect(started.tools.get("mesh_wait")?.description).toContain(
			"or that it no longer waits. It shows in the launcher's Needs You",
		);
	});
});
