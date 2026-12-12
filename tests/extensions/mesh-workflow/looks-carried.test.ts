/**
 * A look of a session that was carried to another machine leaves the
 * list of the machine it left once the machine it runs on now says
 * that look, and not before: until then the look here is the only one
 * his pick could find.
 */

import {
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askAboutLooks } from "../../../extensions/mesh-workflow/peer/looks.ts";
import { arrivalRecordOf } from "../../../lib/internal/carry/arrival-record.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionFolderOf } from "../../../lib/internal/quest/reopening/carried.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import {
	type Look,
	looksIn,
	pointAt,
	UNHEARD_CELL_MS,
} from "../../../lib/mesh/looks/looks.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import { looksToSay } from "../../../lib/mesh/presence-looks.ts";
import { presence } from "../../lib/mesh/presence/support/presences.ts";

/** The folder whose next listing fails, where a case names one. */
const failing = vi.hoisted(() => ({
	listing: undefined as string | undefined,
}));

// One folder's listing made to fail once, as a disk may for a moment.
vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return {
		...real,
		readdirSync: new Proxy(real.readdirSync, {
			apply(listing, self, args) {
				if (args[0] === failing.listing) {
					failing.listing = undefined;
					throw Object.assign(new Error("EIO: made up"), { code: "EIO" });
				}
				return Reflect.apply(listing, self, args);
			},
		}),
	};
});

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-carried-"));
});
afterEach(() => {
	failing.listing = undefined;
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true, force: true });
});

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

describe("a look of a session a carry closed here", () => {
	/** The quest the carries here are for. */
	const QUEST = "QEST-20261107-CARRY4";

	/** Where every quest's scratch lies, for this turn of the clock. */
	let workspaces: string;
	/** When the carry left, two minutes ago, in epoch milliseconds. */
	let left: number;
	/** Where pi keeps its sessions' logs, for this turn of the clock. */
	let sessions: string;
	beforeEach(() => {
		workspaces = join(dir, "workspaces");
		sessions = join(dir, "sessions");
		left = Date.now() - 120_000;
		vi.stubEnv("PI_QUEST_WORKSPACES", workspaces);
		vi.stubEnv("PI_CODING_AGENT_SESSION_DIR", sessions);
		vi.stubEnv("XDG_STATE_HOME", join(dir, "state"));
	});

	/** A file of this machine's handover for the quest, named `name`. */
	const inHandover = (name: string) =>
		join(workspaces, QUEST, "handover", thisMachine(), name);

	/** `said` written to `file` as JSON, at `at` in epoch milliseconds. */
	function written(file: string, said: object, at: number): string {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify(said));
		utimesSync(file, at / 1000, at / 1000);
		return file;
	}

	/** The stamp a file written at `at` holds of that. */
	const stamped = (at: number) => new Date(at).toISOString();

	/** The done file a carry of `session` from here wrote as it left. */
	const carried = (session: string) =>
		written(
			inHandover(`${session}.done.json`),
			{ session, quest: QUEST, cwd: "~", trees: [], at: stamped(left) },
			left,
		);

	/** The word this machine's node left that that carry failed at its push. */
	const failed = (session: string) =>
		written(
			inHandover(`${session}.carry-failed.json`),
			{
				session,
				carry: `${session}:carry`,
				to: "kestrel",
				step: "push",
				done: stamped(left),
				at: stamped(left + 60_000),
			},
			left + 60_000,
		);

	/** The record an arrival of `session` here left at `at`, coming whole. */
	const arrived = (session: string, at: number) =>
		written(
			arrivalRecordOf(join(workspaces, QUEST), session),
			{ whole: true },
			at,
		);

	/** The presence `session` left here as its pi closed, a minute ago. */
	const closed = (session: string, over: Partial<Presence> = {}) =>
		presence({ session, ended: stamped(left + 60_000), ...over });

	/**
	 * The log `session` has here, holding a message stamped at each of
	 * `at`, in the folder pi keeps for the one its record here names.
	 */
	function logged(session: string, ...at: number[]): void {
		const cwd = join(dir, "ran");
		written(
			join(sessionRegistryDir(), `${session}.json`),
			{
				sessionId: session,
				instanceId: "I2",
				cwd,
				openedAt: stamped(left - 600_000),
			},
			left,
		);
		const log = join(
			sessionFolderOf(sessions, cwd),
			`2026-12-07T07-00-00-000Z_${session}.jsonl`,
		);
		const lines = at.map((one) =>
			JSON.stringify({
				type: "message",
				timestamp: stamped(one),
				message: { role: "user" },
			}),
		);
		mkdirSync(dirname(log), { recursive: true });
		writeFileSync(log, lines.map((line) => `${line}\n`).join(""));
	}

	// A carry closes its session here, which the census then finds
	// gone: it went, and its look is for the machine it runs on to say.
	it("stays though the census finds its session gone here", async () => {
		pointed("S2");
		carried("S2");
		const left = closed("S2");

		await turn([left], [], [left]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	// A carry that failed started nothing anywhere: its session is
	// opened here again, and his pick here is all that could reach it.
	it("stays where its node says that carry failed", async () => {
		pointed("S2");
		carried("S2");
		failed("S2");
		const left = closed("S2");

		await turn([left], [], [left]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays though nothing is heard of its session, ten minutes on", async () => {
		const long = new Date(Date.now() - UNHEARD_CELL_MS - 60_000);
		const look = pointAt(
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
		utimesSync(join(dir, `${look.id}.json`), long, long);
		carried("S2");

		await turn([presence({ session: "S9" })]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("leaves once the machine it went to says its session ended there", async () => {
		pointed("S2");
		carried("S2");
		const left = closed("S2");
		const there = elsewhere("S2", [], { ended: new Date().toISOString() });

		await turn([left, there], [], [left, there]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("stays beside the look of a session that ended here, which goes", async () => {
		pointed("S2", 1);
		pointed("S3", 2);
		carried("S2");
		const left = [closed("S2"), closed("S3")];

		await turn(left, [], left);

		expect(states()).toEqual({
			"Notes 1": "waiting",
			"Notes 2": "resolved, its session ended",
		});
	});

	it("leaves once the machine it went to says that look as its own", async () => {
		const look = pointed("S2");
		carried("S2");
		const left = closed("S2");
		const there = elsewhere("S2", [look]);

		await turn([left, there], [there], [left]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	// A start let in on the word that its carry failed sets the done
	// file aside: from then the session runs here, and ends here.
	it("leaves where its session started here again since, and ended", async () => {
		pointed("S2");
		const done = carried("S2");
		failed("S2");
		renameSync(done, inHandover("S2.carry-dropped.json"));
		const left = closed("S2");

		await turn([left], [], [left]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("leaves where another session's carry stands, and its own ended", async () => {
		pointed("S2");
		carried("S3");
		const left = closed("S2");

		await turn([left], [], [left]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	// A round trip leaves here what this machine last heard of the
	// session, its closing as it first left, until it says anything
	// here again: an arrival since says that word is of an earlier stay.
	it("stays where its session arrived here again since it was heard to end", async () => {
		pointed("S2");
		carried("S2");
		arrived("S2", left + 90_000);
		const stale = closed("S2");

		await turn([stale], [], [stale]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where it arrived here again, though the machine it left says that look still", async () => {
		const look = pointed("S2");
		carried("S2");
		arrived("S2", left + 90_000);
		const stale = closed("S2");
		const there = elsewhere("S2", [look]);

		await turn([stale, there], [there], [stale]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("leaves where its session ended here after it arrived again", async () => {
		pointed("S2");
		carried("S2");
		arrived("S2", left + 30_000);
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	// The person's variable opens a carried session here over a carry
	// that stands: its done file stays, and only its log says it ran
	// here since.
	it("leaves where its log says it ran here since the carry, and it ended", async () => {
		pointed("S2");
		carried("S2");
		logged("S2", left - 30_000, left + 30_000);
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	// A start let in on the word that its carry failed may fail to set
	// the done file aside: the session ran here all the same.
	it("leaves where it ran here since a carry that failed, whose done file stands", async () => {
		pointed("S2");
		carried("S2");
		failed("S2");
		logged("S2", left + 30_000);
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("stays where its log here holds no message since the carry left", async () => {
		pointed("S2");
		carried("S2");
		// A second before, since a file's time reads back a hair off the
		// millisecond it was set to.
		logged("S2", left - 30_000, left - 1000);
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	// An arrival that couldn't write its record starts pi all the same,
	// on a log that holds what the session said where it went.
	it("stays where its log holds a message later than it was heard to end", async () => {
		pointed("S2");
		carried("S2");
		logged("S2", left + 90_000);
		const stale = closed("S2");

		await turn([stale], [], [stale]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	// A look of a session only carried goes on that word; one of a
	// session its log says is back does not.
	it("stays where its log says it is back, though the machine it left says that look still", async () => {
		const look = pointed("S2");
		carried("S2");
		logged("S2", left + 90_000);
		const stale = closed("S2");
		const there = elsewhere("S2", [look]);

		await turn([stale, there], [there], [stale]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("leaves where no quest has any scratch here, and its session ended", async () => {
		pointed("S2");
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	// Records that can't be read say nothing either way, so the look
	// waits for a turn that can read them. A link to itself can't be
	// followed, by any user.
	it("stays for a turn where the carry's records can't be read", async () => {
		pointed("S2");
		symlinkSync(workspaces, workspaces);
		const ended = closed("S2");

		await turn([ended], [], [ended]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	// Read as an empty folder, a listing that failed for a moment would
	// say the session was never carried, and its ending would count.
	it("stays for a turn where the folder of every quest's scratch fails to list", async () => {
		pointed("S2");
		carried("S2");
		const ended = closed("S2");
		failing.listing = workspaces;

		await turn([ended], [], [ended]);

		expect(failing.listing, "its listing failed").toBeUndefined();
		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	it("stays where they can't be read, though another machine says that look", async () => {
		const look = pointed("S2");
		symlinkSync(workspaces, workspaces);
		const ended = closed("S2");
		const there = elsewhere("S2", [look]);

		await turn([ended, there], [there], [ended]);

		expect(states()).toEqual({ "Notes 1": "waiting" });
	});

	// An ending the records don't gainsay and another machine saying
	// the look agree: it is theirs, whoever carries on its quest here.
	it("leaves on another machine's word where its session ended here with no carry", async () => {
		const look = pointed("S2", 1, "Q2");
		const sibling = presence({ session: "S7", quest: "Q2" });
		const ended = closed("S2");
		const there = elsewhere("S2", [look]);

		await turn([sibling, ended, there], [sibling, there], [ended]);

		expect(states()).toEqual({
			"Notes 1": "resolved, its session ended",
		});
	});

	it("stays where it arrived here again and the ending heard here says no time", async () => {
		pointed("S2");
		carried("S2");
		arrived("S2", left + 90_000);
		const stale = closed("S2", { ended: "no time" });

		await turn([stale], [], [stale]);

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
