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
	it("says a draft saved for the person to send is not something that waits on them", async () => {
		const started = await startSession();

		expect(started.tools.get("mesh_wait")?.description).toContain(
			"Not for a draft saved for them to send, which waits on nothing: say once in the reply where it is.",
		);
	});
});
