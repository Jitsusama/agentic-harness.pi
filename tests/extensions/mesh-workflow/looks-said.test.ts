/**
 * A session's looks said in its presence the moment it lays one or
 * takes one back: its own and its quest's, as the folder keeps them.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sayLooks } from "../../../extensions/mesh-workflow/looks-clock.ts";
import {
	type Look,
	pointAt,
	withdrawLook,
} from "../../../lib/mesh/looks/looks.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-said-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const shows = {
	kind: "page" as const,
	target: "https://example.test/tour",
	title: "The tour",
	why: "The tour is up.",
	ask: "Nothing, just to see.",
};

/** A peer that keeps what it is told its looks are. */
function hearing() {
	const told: (readonly Look[])[] = [];
	return {
		told,
		peer: { setLooks: (looks: readonly Look[]) => told.push(looks) },
	};
}

describe("a session saying its looks", () => {
	it("says its own and its quest's, and no other session's", () => {
		const owner = { session: "S1", quest: "Q1" };
		pointAt(dir, shows, owner, new Date());
		pointAt(
			dir,
			{ ...shows, target: "https://example.test/diff", title: "Its quest's" },
			{ session: "S5", quest: "Q1" },
			new Date(),
		);
		pointAt(
			dir,
			{ ...shows, target: "https://example.test/other", title: "Another's" },
			{ session: "S2", quest: "Q2" },
			new Date(),
		);
		const { told, peer } = hearing();

		sayLooks(peer, dir, owner);

		expect(told.map((looks) => looks.map((look) => look.title).sort())).toEqual(
			[["Its quest's", "The tour"]],
		);
	});

	it("says one taken back as it then stands, so a presence drops it", () => {
		const owner = { session: "S1" };
		pointAt(dir, shows, owner, new Date());
		withdrawLook(dir, owner, shows.kind, shows.target);
		const { told, peer } = hearing();

		sayLooks(peer, dir, owner);

		expect(told[0]?.map((look) => look.state)).toEqual(["resolved"]);
	});

	it("says none where the folder holds none", () => {
		const { told, peer } = hearing();

		sayLooks(peer, join(dir, "none"), { session: "S1" });

		expect(told).toEqual([[]]);
	});
});
