/**
 * mesh_sense: a cell saying what it wants word of from outside, dropping
 * it, reading what the node's receptors sensed, and waiting for word.
 */
import { describe, expect, it } from "vitest";
import type { Local } from "../../../extensions/mesh-workflow/tools/local.ts";
import {
	carriedCell,
	type Sensing,
	sense,
	takeUpWait,
} from "../../../extensions/mesh-workflow/tools/sense.ts";
import {
	OUTSIDE_DATA,
	sensedFrom,
	type TrayAnswer,
} from "../../../lib/mesh/sensed.ts";
import { until } from "../../support/until.ts";
import {
	cell,
	FIRST,
	holding,
	record,
	taken,
	UNIT,
	useCells,
} from "./support/sense.ts";

useCells();

/** A wait's answer a test gives when it chooses. */
function later() {
	let change: (answer: TrayAnswer) => void = () => {};
	const wait = new Promise<TrayAnswer>((resolve) => {
		change = resolve;
	});
	return { wait, change };
}

/** Let what is already settled run on, as a wait's own callbacks. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe("saying and dropping what a cell wants word of", () => {
	it("says a sense in the cell's presence, and how word of it comes", async () => {
		const { peer, call } = cell();

		const said = await call({ action: "want", said: `${UNIT} on=checks` });

		expect(peer.senses.map((one) => one.said)).toEqual([`${UNIT} on=checks`]);
		expect(said).toContain(FIRST);
		expect(said).toMatch(/Action wait hands this session the word/);
	});

	it("says the node took it where its record already stands", async () => {
		const { peer, call, waited } = cell({ read: holding(taken(1)) }, {}, 45);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/The node took it\./);
		expect(peer.senses).toHaveLength(1);
		expect(waited(), "nothing to wait for").toEqual([]);
	});

	// J181AW, 5161fc90: a want with its host misspelt was told as said,
	// taken for taken, and refused a minute on as a wait's result.
	it("waits for the node's word and says a refusal at the want, lowering it", async () => {
		const why =
			"changes/delta.shopify.io/shop/world/12 isn't open on this machine to a cell that runs unfenced";
		const { peer, call, waited } = cell(
			{ waits: [holding(record({ state: "refused", told: [], why }))] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/^⊘ Not taken: the node refused /);
		expect(said).toContain(why);
		expect(said, "how a change's unit is spelt").toContain(
			"changes/delta/shop/world/NUMBER",
		);
		expect(peer.senses, "lowered again").toEqual([]);
		expect(waited()).toEqual([["wait", 45, 0]]);
	});

	it("says a refusal of a Slack want without a change's spelling", async () => {
		const { call } = cell(
			{
				read: holding(
					record({ state: "refused", told: [], why: "no such workspace" }),
				),
			},
			{},
			45,
		);

		const said = await call({
			action: "want",
			said: "slack/acme/channels/C0123ABCD",
		});

		expect(said).toMatch(/^⊘ Not taken: .*no such workspace/);
		expect(said).not.toContain("changes/");
	});

	it("asks past other wants' records, and says the node hasn't said where it says nothing in time", async () => {
		const other = (seq: number) =>
			holding(record({ want: "sense@another", seq, told: [] }));
		const { peer, call, waited } = cell(
			{ read: other(2), waits: [other(3), other(4)] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/hasn't yet said whether it takes it/);
		expect(said).not.toMatch(/look at nothing meanwhile/);
		expect(peer.senses, "still wanted").toHaveLength(1);
		expect(waited()).toEqual([
			["wait", 45, 2],
			["wait", 45, 3],
			["wait", 45, 4],
			["wait", 45, 4],
		]);
	});

	it("keeps to its seconds across its asks, by the cell's own clock", async () => {
		const { wait, change } = later();
		const { call, waited, pass } = cell({ waits: [wait] }, {}, 45);

		const said = call({ action: "want", said: UNIT });
		await settled();
		pass(30);
		change(holding(record({ want: "sense@another", seq: 3, told: [] })));

		expect(await said).toMatch(/hasn't yet said whether it takes it/);
		expect(waited().slice(0, 2)).toEqual([
			["wait", 45, 0],
			["wait", 15, 3],
		]);
	});

	it("waits no longer where the node can't be waited on", async () => {
		const { call, waited } = cell(
			{ waits: [{ unanswered: "this node waits on no tray", noTray: true }] },
			{},
			45,
		);

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/hasn't yet said whether it takes it/);
		expect(waited()).toHaveLength(1);
	});

	it("refuses a line the node wouldn't take, saying what is wrong with it", async () => {
		const { peer, call } = cell();

		const said = await call({ action: "want", said: "changes" });

		expect(said).toMatch(/^⊘ Not wanted: .*1 to 8 parts/);
		expect(peer.senses).toEqual([]);
	});

	// A cell told its want stands on a machine nothing senses for would
	// wait on word that never comes.
	it("says so when nothing here keeps a tray, and how to look meanwhile", async () => {
		const { peer, call } = cell({
			read: { unanswered: "no node here keeps a tray yet", noTray: true },
		});

		const said = await call({ action: "want", said: UNIT });

		expect(peer.senses).toHaveLength(1);
		expect(said).toMatch(/no node here keeps a tray yet/);
		expect(said).toMatch(/no word of it will come/);
	});

	// Council 000019: told "look at nothing meanwhile" whenever the tray
	// failed another way, a cell stopped looking at a change nothing
	// watched for it.
	it("promises no word where the tray couldn't be read, and says why", async () => {
		const { call } = cell({
			read: { unanswered: "the node doesn't hold 7M6JKG as a cell" },
		});

		const said = await call({ action: "want", said: UNIT });

		expect(said).toMatch(/the tray wasn't read: the node doesn't hold 7M6JKG/);
		expect(said).toMatch(/isn't known/);
		expect(said).not.toMatch(/look at nothing meanwhile/);
	});

	it("drops a sense by its id or by what it said, and names those held when none matches", async () => {
		const { peer, call } = cell();
		await call({ action: "want", said: UNIT });
		await call({ action: "want", said: "changes/git.example/jsama/tern/13" });

		expect(await call({ action: "drop", id: "sense@nothing" })).toMatch(
			/^⊘ .*sense@2026-12-04T23:40:00.000Z/,
		);
		await call({ action: "drop", id: FIRST });
		await call({ action: "drop", said: "changes/git.example/jsama/tern/13" });

		expect(peer.senses).toEqual([]);
	});

	// The node says no last word of a want its cell lowered (J181AW,
	// 5 December), so a wait left on nothing would run out its time and
	// take a turn to say so; ended at the drop, it is said in that run.
	it("ends the wait under way when the last sense is dropped, and leaves it when another stands", async () => {
		const { wait, change } = later();
		const { call, finished, signals, sensing } = cell({ waits: [wait] });
		await call({ action: "want", said: UNIT });
		await call({ action: "want", said: "changes/git.example/jsama/tern/13" });
		await call({ action: "wait" });
		await settled();

		const first = await call({ action: "drop", id: FIRST });
		expect(first).not.toMatch(/wait under way/);
		expect(sensing.state.waiting?.id, "another sense stands").toBe("j7");

		const last = await call({
			action: "drop",
			said: "changes/git.example/jsama/tern/13",
		});
		change(holding(record({ seq: 9 })));
		await settled();

		expect(last).toMatch(/The wait under way as j7 ends with it/);
		expect(signals[0]?.aborted, "its mycelium is stopped").toBe(true);
		expect(finished.map((one) => one.summary)).toEqual([
			"The wait ended: its cell lowered what it wanted.",
		]);
		expect(sensing.state.waiting).toBeUndefined();
	});
});

describe("reading the tray", () => {
	it("shows each want with what the node told of it, as outside data", async () => {
		const { call } = cell({ read: { ...holding(record()), passed: 2 } });
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "read" });

		expect(said.split("\n")[0]).toBe(OUTSIDE_DATA);
		expect(said).toContain(`${UNIT}: taken`);
		expect(said).toContain("checks=passing");
		expect(said).toMatch(
			/2 lines of the tray weren't readable by this harness/,
		);
	});

	it("says and shows a Slack thread as it does a change: its unit, and the ts and count told of it", async () => {
		const thread = "slack/acme/channels/C0123ABCD/1796425200.000200";
		// As the node writes it, read by the tray's own reader.
		const told = sensedFrom(
			JSON.stringify({
				cell: "7M6JKG",
				want: FIRST,
				said: `${thread} on=latest,replies`,
				state: "taken",
				seq: 7,
				told: [
					{
						unit: thread,
						at: "2026-12-04T23:50:00Z",
						changed: ["latest", "replies"],
						fields: { latest: "1796427000.000300", replies: "12" },
					},
				],
			}),
		);
		const { peer, call } = cell({ read: holding(told ?? record()) });

		const said = await call({
			action: "want",
			said: `${thread} on=latest,replies`,
		});
		const shown = await call({ action: "read" });

		expect(said).not.toMatch(/^⊘/);
		expect(peer.senses.map((one) => one.said)).toEqual([
			`${thread} on=latest,replies`,
		]);
		expect(shown.split("\n")[0]).toBe(OUTSIDE_DATA);
		expect(shown).toContain(
			`${thread} at 2026-12-04T23:50:00Z, changed latest,replies: latest=1796427000.000300 replies=12`,
		);
		expect(shown).not.toMatch(/left out/);
	});

	it("shows the wants held and why the tray wasn't read, when it wasn't", async () => {
		const { call } = cell({ read: { unanswered: "mycelium said: no" } });
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "read" });

		expect(said).toContain("no word of it from the node yet");
		expect(said).toContain("mycelium said: no");
	});
});

describe("waiting on the tray", () => {
	it("hands the wait to a job, and says the changed record as that job's result", async () => {
		const { wait, change } = later();
		const { call, waited, finished, labels } = cell({
			read: holding(taken(7)),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });

		const said = await call({ action: "wait", seconds: 120 });
		expect(said).toMatch(/j7/);
		expect(labels).toEqual(["word of 1 sense"]);
		expect(await call({ action: "wait" })).toMatch(/already under way as j7/);
		await settled();
		expect(finished, "nothing is said until the tray changes").toEqual([]);

		change(holding(record({ seq: 9 })));
		await until("the wait's word", () => finished.length > 0);

		expect(waited(), "past the highest record standing").toEqual([
			["wait", 120, 7],
		]);
		expect(finished).toHaveLength(1);
		expect(finished[0]?.summary.split("\n")[1]).toBe(OUTSIDE_DATA);
		expect(finished[0]?.summary).toContain(`${FIRST}: ${UNIT}: taken`);
		expect(finished[0]?.summary).toContain("checks=passing");
	});

	// Council 000019: a wait that asked for changes from then on never
	// said one written between the want and the wait, to a cell told to
	// look at nothing meanwhile.
	it("says at once a record that stands and was never read, asking the node to wait for nothing", async () => {
		const { call, waited, finished } = cell({ read: holding(record()) });
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain("checks=passing");
		expect(waited()).toEqual([]);
	});

	it("says a record once: read, it is waited past, and said again only when it changes", async () => {
		const { wait, change } = later();
		const { call, waited, finished } = cell({
			read: holding(record()),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "read" });

		await call({ action: "wait", seconds: 60 });
		await settled();
		expect(finished, "read already, it is no word").toEqual([]);
		change(
			holding(
				record({
					seq: 9,
					told: [
						{
							unit: UNIT,
							at: "2026-12-04T23:58:00Z",
							changed: ["state"],
							fields: { state: ["merged"] },
						},
					],
				}),
			),
		);
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toEqual([["wait", 60, 7]]);
		expect(finished[0]?.summary).toContain("state=merged");
	});

	it("waits on under one job past a record that says nothing yet", async () => {
		const { call, waited, finished } = cell({
			waits: [holding(taken(3)), holding(record({ seq: 5 }))],
		});
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(waited()).toEqual([
			["wait", 60, 0],
			["wait", 60, 3],
		]);
		expect(finished).toHaveLength(1);
	});

	// Council 000020: the cell's highest record goes when the cell lowers
	// that want, which read as the node's count beginning again and had
	// the next wait say every other record a second time.
	it("says nothing again when the want holding the highest record is dropped", async () => {
		const other = "sense@2026-12-04T23:40:00.001Z";
		const { call, waited, finished, sensing } = cell({
			read: holding(record({ seq: 4 })),
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "want", said: "changes/git.example/jsama/tern/13" });
		sensing.state.seen = { [other]: "9/taken/1/0/2026-12-04T23:55:00Z" };
		await call({ action: "read" });
		await call({ action: "drop", id: other });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(waited()).toEqual([["wait", 60, 4]]);
		expect(finished[0]?.summary).toMatch(/^No word in 60 seconds/);
	});

	// The node's count begins again only where it lost what it held
	// (J181AW, 5 December). Kept as one number, the old one hid every
	// record after it; kept as how each record stood, a record numbered
	// below what was read before is simply one not read.
	it("says a record numbered below those read before, as a node that began its count again writes", async () => {
		const { call, waited, finished } = cell(
			{ read: holding(record({ seq: 2 })) },
			{ seen: { [FIRST]: "90/taken/1/0/2026-12-04T23:50:00Z" } },
		);
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => finished.length > 0);

		expect(finished[0]?.summary).toContain("checks=passing");
		expect(waited()).toEqual([]);
	});

	// A line from a newer node that isn't read here as a record still
	// carries its number; left behind, every wait returned for it at once.
	it("asks past a line it couldn't read as a record, says so, and ends on one it was already past", async () => {
		const passed = cell({ waits: [{ records: [], last: 4, passed: 1 }] });
		await passed.call({ action: "want", said: UNIT });
		await passed.call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => passed.finished.length > 0);

		const stuck = cell({
			waits: [
				{ records: [], last: 4, passed: 1 },
				{ records: [], last: 4, passed: 1 },
			],
		});
		await stuck.call({ action: "want", said: UNIT });
		await stuck.call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => stuck.finished.length > 0);

		expect(passed.waited()).toEqual([
			["wait", 60, 0],
			["wait", 60, 4],
		]);
		expect(passed.finished[0]?.summary).toMatch(
			/^No word in 60 seconds.* 1 line of the tray wasn't readable/,
		);
		expect(stuck.finished[0]).toMatchObject({ failed: true });
		expect(stuck.finished[0]?.summary).toMatch(/already been asked past \(4\)/);
	});

	it("counts a want the node refused or ended as word, and waits on none that can't change", async () => {
		const refusal = cell({
			waits: [
				holding(
					record({ seq: 3, state: "refused", why: "no such host", told: [] }),
				),
			],
		});
		await refusal.call({ action: "want", said: UNIT });
		await refusal.call({ action: "wait", seconds: 60 });
		await until("the wait's word", () => refusal.finished.length > 0);

		const over = cell({ read: holding(record({ state: "ended" })) });
		await over.call({ action: "want", said: UNIT });
		await over.call({ action: "read" });
		await over.call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => over.finished.length > 0);

		expect(refusal.finished[0]?.summary).toContain("refused: no such host");
		expect(over.finished[0]?.summary).toMatch(
			/^Nothing this cell wants word of can change any more/,
		);
		expect(over.finished[0]?.summary).toContain(": ended");
		expect(over.waited()).toEqual([]);
	});

	it("keeps to the time it was given across its asks, and asks no more once it passed", async () => {
		const first = later();
		const second = later();
		const { call, waited, finished, pass } = cell({
			waits: [first.wait, second.wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "wait", seconds: 100 });
		await settled();

		pass(70);
		first.change(holding(taken(3)));
		await until("the second ask", () => waited().length > 1);
		pass(40);
		second.change(holding(taken(5)));
		await until("the wait's end", () => finished.length > 0);

		expect(waited()).toEqual([
			["wait", 100, 0],
			["wait", 30, 3],
		]);
		expect(finished[0]?.summary).toMatch(/^No word in 100 seconds/);
	});

	it("says that no word came when the time passes, and waits again under a new job when asked", async () => {
		const { call, finished, waited } = cell();
		await call({ action: "want", said: UNIT });

		await call({ action: "wait", seconds: 60 });
		await until("the wait's end", () => finished.length > 0);

		expect(finished[0]?.summary).toMatch(
			/^No word in 60 seconds of what this cell wants\. Its senses still stand/,
		);
		expect(await call({ action: "wait", seconds: 30 })).toMatch(/as j8/);
		await until("the second wait's end", () => finished.length > 1);
		expect(waited()).toHaveLength(2);
	});

	// A node restarting answers nothing for a moment (exit 69), which is
	// no reason to tell a cell its machine keeps no tray.
	it("asks again a minute on when the node stops answering mid-wait, and says so only when it stays away", async () => {
		const away: TrayAnswer = { unanswered: "no node answers", noTray: true };
		// The reads before the wait answer; none after it was asked does.
		const back = cell({
			gone: away,
			waits: [away, holding(record({ seq: 3 }))],
		});
		await back.call({ action: "want", said: UNIT });
		await back.call({ action: "wait", seconds: 600 });
		await until("the wait's word", () => back.finished.length > 0);

		const gone = cell({
			gone: away,
			waits: Array.from({ length: 9 }, () => away),
		});
		await gone.call({ action: "want", said: UNIT });
		await gone.call({ action: "wait", seconds: 3600 });
		await until("the wait's end", () => gone.finished.length > 0);

		expect(back.paused).toEqual([60_000]);
		expect(back.waited()).toEqual([
			["wait", 600, 0],
			["wait", 540, 0],
		]);
		expect(back.finished[0]?.summary).toContain("checks=passing");
		expect(gone.paused).toHaveLength(5);
		expect(gone.finished[0]).toMatchObject({ failed: true });
		expect(gone.finished[0]?.summary).toMatch(/no word of it will come/);
	});

	it("says why a wait ended unread, and that none will come where no tray is kept", async () => {
		const failed = cell({
			waits: [{ unanswered: "mycelium didn't end its wait" }],
		});
		await failed.call({ action: "want", said: UNIT });
		await failed.call({ action: "wait" });
		await until("the wait's end", () => failed.finished.length > 0);

		const none = cell({
			read: { unanswered: "no node here keeps a tray yet", noTray: true },
		});
		await none.call({ action: "want", said: UNIT });
		await none.call({ action: "wait" });
		await until("the wait's end", () => none.finished.length > 0);

		expect(failed.finished[0]).toMatchObject({ failed: true });
		expect(failed.finished[0]?.summary).toMatch(
			/ended unread: mycelium didn't end its wait\. Its senses still stand/,
		);
		expect(none.finished[0]?.summary).toMatch(/no word of it will come/);
		expect(none.waited(), "nothing is waited on where no tray is").toEqual([]);
	});

	it("stops its mycelium and says nothing when its job is stopped, and lets the next begin", async () => {
		const { wait, change } = later();
		const { call, finished, stop, signals } = cell({ waits: [wait] });
		await call({ action: "want", said: UNIT });
		await call({ action: "wait" });
		await settled();

		stop("j7");
		expect(signals[0]?.aborted, "the command is stopped with the job").toBe(
			true,
		);
		expect(await call({ action: "wait" }), "a stopped wait holds none").toMatch(
			/as j8/,
		);
		await until("the second wait's end", () => finished.length > 0);
		change(holding(record({ seq: 9 })));
		await settled();

		expect(
			finished.map((one) => one.summary),
			"only the second wait, which found its time passed, speaks",
		).toEqual([expect.stringMatching(/^No word/)]);
	});
});

describe("a wait a move carries", () => {
	it("is carried as when it ends, its cell and what was read, and says nothing where it was", async () => {
		const { wait, change } = later();
		const { call, carries, finished, sensing, signals, peer } = cell({
			read: holding(taken(7)),
			waits: [wait],
		});
		await call({ action: "want", said: UNIT });
		await call({ action: "wait", seconds: 120 });
		await settled();

		const work = carries[0]?.what();
		carries[0]?.handed();
		change(holding(record({ seq: 9 })));
		await settled();

		expect(work).toEqual({
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:42:00.000Z"),
			cell: peer.signature,
			seen: { [FIRST]: "7/taken/0/0/" },
			own: [FIRST],
		});
		expect(signals[0]?.aborted, "its mycelium is stopped here").toBe(true);
		expect(sensing.state.waiting).toBeUndefined();
		expect(finished, "handed on, it says nothing here").toEqual([]);
		expect(carries[0]?.what(), "nothing is left to carry").toBeUndefined();
	});

	it("waits on where a move carried it to, for the time it had left, from what it had read", async () => {
		const { waited, finished, sensing, start } = cell(
			{ read: holding(taken(7)), waits: [holding(record({ seq: 9 }))] },
			{ seen: { [FIRST]: "another session's" } },
		);
		const work = {
			kind: "mesh-sense-wait",
			until: Date.parse("2026-12-04T23:41:30.000Z"),
			cell: "7M6JKG",
			seen: { [FIRST]: "7/taken/0/0/", "not a want": "x" },
		};

		const taking = takeUpWait(work, sensing);
		taking?.start(start());
		await until("the carried wait's word", () => finished.length > 0);

		expect(carriedCell(work)).toBe("7M6JKG");
		expect(waited(), "the record it had read is waited past").toEqual([
			["wait", 90, 7],
		]);
		expect(finished[0]?.summary).toContain("checks=passing");
		expect(
			takeUpWait({ kind: "review-checks" }, sensing),
			"another kind of work is not its to take up",
		).toBeUndefined();
	});

	// A time written by a clock ahead of this one, or a bad record, asked
	// mycelium for more than it allows, which reads as no tray at all.
	it("takes a carried wait up for no longer than a wait may last, and for a second where its time passed", async () => {
		const far = cell();
		takeUpWait(
			{
				kind: "mesh-sense-wait",
				until: Date.parse("2027-01-01T00:00:00Z"),
				cell: "7M6JKG",
			},
			far.sensing,
		)?.start(far.start());
		await until("the far wait's end", () => far.finished.length > 0);

		const past = cell();
		takeUpWait(
			{
				kind: "mesh-sense-wait",
				until: Date.parse("2026-12-04T23:00:00Z"),
				cell: "7M6JKG",
			},
			past.sensing,
		)?.start(past.start());
		await until("the past wait's end", () => past.finished.length > 0);

		expect(far.waited()).toEqual([["wait", 3600, 0]]);
		expect(past.waited()).toEqual([["wait", 1, 0]]);
		expect(
			takeUpWait(
				{ kind: "mesh-sense-wait", until: Number.NaN, cell: "7M6JKG" },
				past.sensing,
			),
			"a time that is no number is not taken up",
		).toBeUndefined();
		expect(
			takeUpWait({ kind: "mesh-sense-wait", until: 1 }, past.sensing),
			"nor one that names no cell",
		).toBeUndefined();
	});
});

describe("what can't be waited on", () => {
	it("waits on nothing where the cell wants nothing, past an hour, or with no job host", async () => {
		const { call, sensing, peer } = cell();

		expect(await call({ action: "wait" })).toMatch(
			/wants word of nothing.*didn't come with it/,
		);
		await call({ action: "want", said: UNIT });
		expect(await call({ action: "wait", seconds: 4000 })).toMatch(/^⊘ .*3600/);
		expect(await call({ action: "wait", seconds: 0 })).toMatch(/^⊘ .*3600/);
		const bare: Sensing = { tray: sensing.tray, state: {} };
		const answered = await sense(
			{ peer } as unknown as Local,
			{ action: "wait" },
			bare,
		);
		expect(answered.content[0]?.text).toMatch(/no job host/);
	});
});
