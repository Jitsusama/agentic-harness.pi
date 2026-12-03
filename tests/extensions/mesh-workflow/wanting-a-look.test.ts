/**
 * A room's look raised as a want is said as the look it is, where the
 * mesh's tools and person_needs name what a cell waits on, rather than
 * as a gate held open (WCJQSG, 2 December).
 */

import { describe, expect, it } from "vitest";
import { LOOK_SAID } from "../../../extensions/mesh-workflow/look-want.ts";
import { needLine } from "../../../extensions/mesh-workflow/tools/person.ts";
import { wantingOf } from "../../../extensions/mesh-workflow/tools/said.ts";
import type { Want } from "../../../lib/mesh/want.ts";

const since = "2026-12-02T20:00:00.000Z";

/** An approval want, carrying a look when `look` is given. */
function approval(look?: Want["ask"]): Want {
	return {
		id: `approval@${since}`,
		kind: "approval",
		since,
		said: "Look: The room's page",
		...(look === undefined ? {} : { ask: look }),
	};
}

describe("what a cell waits on, said where a look stands for it", () => {
	it("names a look's want a look, and a gate's an approval", () => {
		const look = {
			choices: [{ value: "seen", label: "Seen" }],
			look: {
				kind: "page",
				target: "https://x.test",
				title: "The room's page",
			},
		};

		expect(wantingOf(approval(look)), "a look read as a gate").toBe(
			"showing the person a look",
		);
		expect(wantingOf(approval()), "a gate read as a look").toBe(
			"held at an approval",
		);
	});

	it("says a cell's look want as a look in person_needs", () => {
		const now = Date.parse(since) + 5 * 60_000;
		const need = { name: "C8FA57E1", title: "Probe", since };

		expect(
			needLine({ ...need, asks: `${LOOK_SAID}The room's page` }, now),
		).toBe(
			"C8FA57E1, waiting 5 min: shows you a look, The room's page (Probe)",
		);
		expect(needLine({ ...need, asks: "Push to main?" }, now)).toBe(
			"C8FA57E1, waiting 5 min: Push to main? (Probe)",
		);
	});
});
