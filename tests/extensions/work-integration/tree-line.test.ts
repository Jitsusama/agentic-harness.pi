/**
 * One held tree, as a line in the listing.
 *
 * A snapshot and a worktree are the two intents this layer has, and they want
 * different care: a snapshot is pinned to a commit and shared between readers, a
 * worktree is on a branch with somebody's work in it. The listing drew both with
 * the worktree mark, while the answer that cut a snapshot drew it with the snapshot
 * mark, so the same tree had two appearances depending on which verb spoke.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	GLYPH,
	treeLine,
} from "../../../extensions/work-integration/render.ts";
import { tellUnheld } from "../../../lib/internal/carry/arrival-holds.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { inboxOf, takeSteers } from "../../../lib/mesh/steer.ts";

/** A held tree, with only the fields a line is made of. */
function held(key: string, shareable: boolean) {
	return {
		identity: { key, shareable },
		path: "/somewhere/trees/one",
		providerId: "git-worktree",
	};
}

describe("a held tree as a line", () => {
	it("marks a snapshot as pinned rather than as a place", () => {
		const line = treeLine(held("snapshot-repo-abc123", true));

		expect(line.slice(0, GLYPH.snapshot.length)).toBe(GLYPH.snapshot);
	});

	it("marks a worktree as a place", () => {
		const line = treeLine(held("worktree-repo-topic", false));

		expect(line.slice(0, GLYPH.tree.length)).toBe(GLYPH.tree);
	});

	it("draws the two differently, which is the whole point", () => {
		// Asserted against each other as well as against the glyphs, so this still
		// fails if both marks are later changed to the same character.
		const snapshot = treeLine(held("snapshot-repo-abc123", true));
		const worktree = treeLine(held("worktree-repo-topic", false));

		expect(snapshot[0]).not.toBe(worktree[0]);
	});

	it("still says which trees this session did not cut", () => {
		// The other distinction on this line, and the reason the first one was worth
		// making: a tree from an earlier session is the one to read status on first.
		const line = treeLine(held("worktree-repo-topic", false), false);

		expect(line).toContain("from an earlier session");
	});

	it("draws that mark in the words an arrival's steer quotes", () => {
		// The steer sends a session to this listing to look for the mark, so
		// a reworded mark that left the steer behind would send it to look
		// for words nothing prints.
		const tree = held("worktree-repo-topic", false);
		const [first] = treeLine(tree, false).split("\n");
		const mark = first?.slice(`${GLYPH.tree} ${tree.identity.key} · `.length);
		const root = mkdtempSync(join(tmpdir(), "steer-mark-"));
		const session = "0193a5c0-0000-7000-8000-00000000a001";

		tellUnheld(root, session, [
			{
				kind: "tree",
				path: "/home/w/src/app",
				unheld: "It stood here before.",
			},
		]);
		const [steer] = takeSteers(
			inboxOf(root, sessionAddress(session)),
			"1",
		).steers;
		rmSync(root, { recursive: true, force: true });

		expect(mark).toBe("from an earlier session");
		expect(steer?.text).toContain(`«${mark}»`);
	});
});
