/**
 * What the sweep's log says of a take, word for word: each sentence
 * says what its rule read and nothing more, so a rewording that claims
 * more fails here rather than passing against its own constant.
 */

import { describe, expect, it } from "vitest";
import { CLONE_GONE } from "../../../lib/core/work/sweep-orphan.ts";
import {
	ENDED_AT_HELD_COMMIT,
	ENDED_AT_PIN,
	ENDED_ON_BRANCH,
	endedByProvider,
	stoppedRemoval,
} from "../../../lib/core/work/sweep-why.ts";

const READ =
	"every session its record named had ended; git's status showed no uncommitted change or untracked file, and files git ignores went with it";

describe("why the sweep took a tree", () => {
	it("says of a tree on a branch only that the commit it stood at stays", () => {
		expect(ENDED_ON_BRANCH).toBe(
			`${READ}; the commit it stood at stays on its branch in its checkout, or on origin's trunk where the branch went too`,
		);
	});

	it("says of a snapshot which kind of commit it stood at", () => {
		expect(ENDED_AT_HELD_COMMIT).toBe(
			`${READ}; trunk, a branch or a tag holds the commit it stood at`,
		);
		expect(ENDED_AT_PIN).toBe(
			`${READ}; it stood at the commit it was cut at, which no branch or tag holds`,
		);
	});

	it("names the provider that judged a tree the sweep didn't read", () => {
		expect(endedByProvider("world-dev-tree")).toBe(
			"every session its record named had ended; it stood still for a day, and world-dev-tree, which cut it, found nothing in it that would be lost",
		);
	});

	it("says a finished removal was judged by nobody this run", () => {
		expect(stoppedRemoval("world-dev-tree")).toBe(
			"a removal of it through world-dev-tree had stopped part way and no session took it up since, so it was finished without being judged again",
		);
	});

	it("says of a tree with no git folder what was read, not that its clone went", () => {
		expect(CLONE_GONE).toBe(
			"the git folder it was cut under is gone, which lay with work that had finished, and every session its record named had ended, so its folder went as it stood, unread by git",
		);
	});
});
