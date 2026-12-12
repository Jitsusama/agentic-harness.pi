/**
 * What is asked of a session's carries goes by the listing of the
 * scratch root its asker hands down (lib/internal/carry/went.ts's
 * `AwayAsked.listed`), and by the carries its asker walked already.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carriedAway,
	carriesHere,
	carryFailedHere,
} from "../../../../lib/internal/carry/went.ts";
import {
	asked,
	done,
	failed,
	LEFT,
	OTHER,
	QUEST,
} from "./support/failed-carry.ts";

let workspaces: string;
beforeEach(() => {
	workspaces = mkdtempSync(join(tmpdir(), "went-listed-"));
});
afterEach(() => rmSync(workspaces, { recursive: true, force: true }));

/** What is asked, with `names` as the root's own, listed already. */
const listed = (names: readonly string[]) => ({
	...asked(workspaces),
	listed: names,
});

describe("a session's carries, asked with the root's names listed", () => {
	it("are those of the quests listed, and no other's", () => {
		done(workspaces, LEFT);
		done(workspaces, LEFT + 1_000, OTHER);

		const carries = carriesHere(listed([OTHER]));

		expect(carries.map((carry) => carry.quest)).toEqual([OTHER]);
	});

	it("say it away by a carry in a quest listed, and by no other", () => {
		done(workspaces, LEFT);

		expect(carriedAway(listed([QUEST]))?.at).toBe(LEFT);
		expect(carriedAway(listed([]))).toBeUndefined();
	});

	it("say a carry failed in a quest listed, and in no other", () => {
		done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(carryFailedHere(listed([QUEST]))).toBe("push");
		expect(carryFailedHere(listed([]))).toBeUndefined();
	});
});

describe("a session's carries, walked by its asker already", () => {
	it("say it away with no done file read again", () => {
		const file = done(workspaces, LEFT);
		const carries = carriesHere(asked(workspaces));
		rmSync(file);

		expect(carriedAway(asked(workspaces), carries)?.at).toBe(LEFT);
		expect(carriedAway(asked(workspaces))).toBeUndefined();
	});
});
