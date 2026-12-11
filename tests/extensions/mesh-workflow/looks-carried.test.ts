/**
 * A look of a session that was carried to another machine leaves the
 * list of the machine it left once the machine it runs on now says
 * that look, and not before: until then the look here is the only one
 * his pick could find.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { askAboutLooks } from "../../../extensions/mesh-workflow/peer/looks.ts";
import { type Look, looksIn, pointAt } from "../../../lib/mesh/looks/looks.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import { looksToSay } from "../../../lib/mesh/presence-looks.ts";
import { presence } from "../../lib/mesh/presence/support/presences.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-carried-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const pi: Pick<ExtensionAPI, "exec"> = {
	exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
};

/** A look the session `session` points at its notes numbered `at`. */
const pointed = (session: string, at = 1, quest?: string): Look =>
	pointAt(
		dir,
		{
			kind: "file",
			target: `/notes-${at}.md`,
			title: `Notes ${at}`,
			why: "The plan changed overnight.",
			ask: "Keep it or drop it.",
			choices: ["Keep It", "Drop It"],
		},
		{ session, ...(quest === undefined ? {} : { quest }) },
	);

/** The presence of `session` as another machine's node writes it here. */
function elsewhere(session: string, looks: readonly Look[]): Presence {
	const said = looksToSay(looks);
	return presence({
		session,
		machine: "penelope",
		...(said === undefined ? {} : { looks: said }),
	});
}

/**
 * One turn of the clock of the session `S1`, the mesh holding `heard`,
 * of whom the census finds `present` there and `gone` gone.
 */
const turn = (
	heard: readonly Presence[],
	present: readonly Presence[] = heard,
	gone: readonly Presence[] = [],
) =>
	askAboutLooks(
		pi,
		dir,
		"S1",
		{ listed: async () => [...heard] },
		undefined,
		async () => ({ present: [...present], gone: [...gone], resuming: [] }),
	);

/** Each look in the folder, by its title, as its state and how it resolved. */
const states = (): Record<string, string> =>
	Object.fromEntries(
		looksIn(dir).map((look) => [
			look.title,
			look.how === undefined ? look.state : `${look.state}, ${look.how}`,
		]),
	);

describe("a look of a session carried to another machine", () => {
	it("leaves the list here once its session's presence there says it", async () => {
		const look = pointed("S2");

		await turn([elsewhere("S2", [look])]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("stays while its session's presence there says none, or only another", async () => {
		pointed("S2", 1);
		const other = pointed("S2", 2);
		pointed("S3", 3);

		await turn([elsewhere("S2", [other]), elsewhere("S3", [])]);

		expect(states(), "a pick here is all that could reach each").toEqual({
			"Notes 1": "waiting",
			"Notes 2": "resolved, its session ended",
			"Notes 3": "waiting",
		});
	});

	it("stays while its session runs here, whatever a presence elsewhere says", async () => {
		const look = pointed("S2");
		const { machine: _, ...here } = elsewhere("S2", [look]);

		await turn([here, elsewhere("S2", [look])], [here]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where only another session elsewhere says a look of that name", async () => {
		const look = pointed("S2");

		await turn([elsewhere("S9", [look])]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("leaves though a session here carries on its quest, since its own holds it there", async () => {
		const look = pointed("S2", 1, "Q2");
		const sibling = presence({ session: "S7", quest: "Q2" });

		await turn([sibling, elsewhere("S2", [look])]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("is never the asking session's own", async () => {
		const look = pointed("S1");

		await turn([elsewhere("S1", [look])]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});
});
