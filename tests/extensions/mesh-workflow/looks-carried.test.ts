/**
 * A look of a session that was carried to another machine leaves the
 * list of the machine it left once the machine it runs on now says
 * that look, and not before: until then the look here is the only one
 * his pick could find.
 */

import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { askAboutLooks } from "../../../extensions/mesh-workflow/peer/looks.ts";
import {
	type Look,
	looksIn,
	pointAt,
	UNHEARD_CELL_MS,
} from "../../../lib/mesh/looks/looks.ts";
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

/**
 * The presence of `session` as another machine's node writes it here,
 * said a minute from now, after every look here was written, unless
 * `over` says when.
 */
function elsewhere(
	session: string,
	looks: readonly Look[],
	over: Partial<Presence> = {},
): Presence {
	const said = looksToSay(looks);
	return presence({
		session,
		machine: "penelope",
		at: new Date(Date.now() + 60_000).toISOString(),
		...(said === undefined ? {} : { looks: said }),
		...over,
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

	it("stays where its presence there says the session ended there", async () => {
		const look = pointed("S2");
		const ended = new Date(Date.now() + 30_000).toISOString();

		await turn([elsewhere("S2", [look], { ended })]);

		expect(states(), "it left there too, perhaps for here").toEqual({
			"Notes 1": "waiting",
		});
	});

	it("stays where its presence there was said before the look here was written", async () => {
		const look = pointed("S2");
		const at = new Date(Date.now() - 60_000).toISOString();

		await turn([elsewhere("S2", [look], { at })]);

		expect(
			states(),
			"a session carried back is not ended by what it said before it came",
		).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where its presence there says no time it was said", async () => {
		const look = pointed("S2");

		await turn([elsewhere("S2", [look], { at: "" })]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where the census can't say its session lives there", async () => {
		const look = pointed("S2");

		await turn([elsewhere("S2", [look])], [], []);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("leaves once its session ended on the machine it went to", async () => {
		pointed("S2");
		const ended = elsewhere("S2", [], { ended: new Date().toISOString() });

		await turn([ended], [], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("is never the asking session's own", async () => {
		const look = pointed("S1");
		pointed("S2", 2);

		await turn([elsewhere("S1", [look]), elsewhere("S2", [])]);

		expect(states()).toEqual({ "Notes 1": "waiting", "Notes 2": "waiting" });
	});
});

describe("a look kept under the id its session had before its log rolled over", () => {
	/** Long enough ago that a session never heard of counts as ended. */
	const long = () => new Date(Date.now() - UNHEARD_CELL_MS - 60_000);

	/**
	 * A look the session `S0` of the quest `Q2` pointed at long ago, its
	 * file last written then, or now where `written` says so; nothing is
	 * heard of `S0`, whose log rolled over into that of `S2`.
	 */
	function kept(written: "long ago" | "now" = "long ago"): Look {
		const look = pointAt(
			dir,
			{
				kind: "file",
				target: "/notes-1.md",
				title: "Notes 1",
				why: "The plan changed overnight.",
				ask: "Keep it or drop it.",
			},
			{ session: "S0", quest: "Q2", address: "AAA000" },
			long(),
		);
		if (written === "long ago") {
			utimesSync(join(dir, `${look.id}.json`), long(), long());
		}
		return look;
	}

	/** The session `S2` of its quest on another machine, saying `looks`. */
	const carried = (looks: readonly Look[], over: Partial<Presence> = {}) =>
		elsewhere("S2", looks, { quest: "Q2", ...over });

	it("leaves once the session of its quest that runs elsewhere says it", async () => {
		const look = kept();

		await turn([carried([look])]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("leaves though another session of its quest runs here", async () => {
		const look = kept();

		await turn([presence({ session: "S7", quest: "Q2" }), carried([look])]);

		expect(states(), "the one that says it answers it there").toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("stays while the session of its quest that says it runs here", async () => {
		const look = kept();
		const { machine: _, ...here } = carried([look]);

		await turn([here]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where the session of its quest elsewhere says none, or another", async () => {
		kept();
		const other = pointed("S2", 2, "Q2");

		await turn([carried([other])]);

		expect(states()["Notes 1"]).toBe("waiting");
	});

	it("stays where a session of another quest elsewhere says a look of that name", async () => {
		const look = kept();
		const sibling = presence({ session: "S7", quest: "Q2" });

		await turn([sibling, carried([look], { quest: "Q9" })]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where it has no quest, and a session of none elsewhere says a look of that name", async () => {
		const look = pointAt(
			dir,
			{
				kind: "file",
				target: "/notes-1.md",
				title: "Notes 1",
				why: "The plan changed overnight.",
				ask: "Keep it or drop it.",
			},
			{ session: "S0", address: "AAA000" },
			long(),
		);
		utimesSync(join(dir, `${look.id}.json`), long(), long());
		const signing = presence({ session: "S7", addresses: ["AAA000"] });

		await turn([signing, elsewhere("S9", [look])]);

		expect(states(), "the session that signs as it did answers it").toEqual({
			"Notes 1": "waiting",
		});
	});

	it("stays where the session that says it has ended there", async () => {
		const look = kept();
		const ended = new Date(Date.now() + 30_000).toISOString();

		await turn([carried([look], { ended })]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where that was said before its file here was last written", async () => {
		const look = kept();
		const at = new Date(long().getTime() - 60_000).toISOString();

		await turn([carried([look], { at })]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays ten minutes from its last writing here, whoever says it", async () => {
		const look = kept("now");

		await turn([carried([look])]);

		expect(states(), "its own session may be about to start").toEqual({
			"Notes 1": "waiting",
		});
	});

	it("stays where the census can't say that session lives there", async () => {
		const look = kept();
		const sibling = presence({ session: "S7", quest: "Q2" });

		await turn([sibling, carried([look])], [sibling], []);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});
});

describe("a look just written where its session arrives", () => {
	it("stays though the presence from the machine it left says its session ended", async () => {
		pointed("S2");
		const at = new Date(Date.now() - 60_000).toISOString();
		const left = elsewhere("S2", [], { at, ended: at });

		await turn([left], [], [left]);

		expect(states(), "it ended there before the look was written here").toEqual(
			{ "Notes 1": "waiting" },
		);
	});

	it("stays ten minutes from its writing here, with nothing heard of its session", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		pointAt(
			dir,
			{
				kind: "file",
				target: "/notes-1.md",
				title: "Notes 1",
				why: "The plan changed overnight.",
				ask: "Keep it or drop it.",
			},
			{ session: "S2", address: "AAA222" },
			long,
		);

		await turn([presence({ session: "S9" })]);

		expect(
			states(),
			"pointed long ago, and written here as it arrived",
		).toEqual({ "Notes 1": "waiting" });
	});
});
