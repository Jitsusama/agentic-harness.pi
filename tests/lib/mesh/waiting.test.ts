/**
 * Waiting: what a quest has waiting on its person, in the file the
 * launcher reads.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	addWaiting,
	applyVerdicts,
	claimEnded,
	clearWaiting,
	everyWaitingOff,
	isKnowing,
	markOwner,
	type SweepJudge,
	settleWaiting,
	sweepWaiting,
	sweptItems,
	type Verdict,
	verdictsFile,
	verdictsIn,
	verdictsOff,
	type WaitingItem,
	waitingFile,
	waitingFolder,
	waitingOf,
	waitingOff,
	withVerdicts,
} from "../../../lib/mesh/waiting.ts";

let folder: string;
const QUEST = "QEST-20261025-QCXZEB";
const at = new Date("2026-10-26T03:00:00.000Z");

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "waiting-"));
});
afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const item = (over: Partial<WaitingItem> = {}): WaitingItem => ({
	id: "eero-login",
	title: "Log in to eero",
	why: "Only Joel has the account",
	minutes: 2,
	when: "now",
	window: null,
	quest: QUEST,
	ready: false,
	doneWhen: { check: "test -e /run/eero-joined" },
	...over,
});

describe("what waits on the person", () => {
	it("is kept per quest under its address, in the shape the launcher reads", () => {
		addWaiting(folder, item(), at);

		expect(waitingFile(folder, QUEST)).toBe(join(folder, "QCXZEB.json"));
		expect(
			JSON.parse(readFileSync(join(folder, "QCXZEB.json"), "utf8")),
		).toEqual({
			v: 2,
			updated: "2026-10-26T03:00:00.000Z",
			quest: QUEST,
			items: [item()],
		});
		expect(readdirSync(folder)).toEqual(["QCXZEB.json"]);
	});

	it("replaces an item said again under its id, so ready can be said later", () => {
		addWaiting(folder, item(), at);
		addWaiting(folder, item({ id: "look", title: "Look at the sheet" }), at);

		const items = addWaiting(folder, item({ ready: true }), at);

		expect(items.map((one) => [one.id, one.ready])).toEqual([
			["eero-login", true],
			["look", false],
		]);
	});

	it("removes the file when the last item is settled", () => {
		addWaiting(folder, item(), at);
		addWaiting(folder, item({ id: "look" }), at);

		expect(settleWaiting(folder, QUEST, "eero-login", at)).toHaveLength(1);
		expect(settleWaiting(folder, QUEST, "look", at)).toEqual([]);
		const file = join(folder, "QCXZEB.json");
		expect(existsSync(file), `${file} is gone`).toBe(false);
	});

	it("is nothing for a quest with no file", () => {
		expect(waitingOf(folder, QUEST)).toEqual([]);
	});

	// A host's settle clock reads this each minute for every conversation
	// that raised something, so it reads off the host's one thread.
	it("reads off the thread as it reads on it", async () => {
		expect(await waitingOff(folder, QUEST), "no file is nothing").toEqual([]);
		const { doneWhen: _, ...before } = item({ id: "old" });
		writeFileSync(
			waitingFile(folder, QUEST),
			JSON.stringify({ updated: "x", quest: QUEST, items: [item(), before] }),
		);

		expect(await waitingOff(folder, QUEST)).toEqual(waitingOf(folder, QUEST));
		// Only no file means nothing waits; a clock told otherwise would
		// tell its session the person had settled it all.
		writeFileSync(waitingFile(folder, QUEST), "{");
		await expect(
			waitingOff(folder, QUEST),
			"a torn file is unread",
		).rejects.toThrow();
	});

	it("reads an item written before items said how as the person's to settle", () => {
		const { doneWhen: _, ...before } = item();
		writeFileSync(
			waitingFile(folder, QUEST),
			JSON.stringify({ updated: "x", quest: QUEST, items: [before] }),
		);

		expect(waitingOf(folder, QUEST)).toEqual([
			item({ doneWhen: { by: "person" } }),
		]);
	});

	// Joel, 8 November: a to-do sent him into a session "so far past what
	// i'm being asked that i don't know if it is still relevant".
	it("says when the session that raised an item has ended, and not once it runs again", () => {
		const owner = { session: "S1", address: "85PKB2" };
		addWaiting(folder, item({ owner }), at);
		addWaiting(
			folder,
			item({ id: "other", owner: { session: "S2", address: "X" } }),
			at,
		);

		expect(markOwner(folder, QUEST, "S1", true, at), "ending marks it").toBe(
			true,
		);
		expect(waitingOf(folder, QUEST).map((one) => one.owner?.state)).toEqual([
			"ended",
			undefined,
		]);
		expect(
			markOwner(folder, QUEST, "S1", true, at),
			"ending again changes nothing",
		).toBe(false);
		expect(
			markOwner(folder, QUEST, "S1", false, at),
			"starting again unmarks it",
		).toBe(true);
		expect(waitingOf(folder, QUEST)[0]?.owner).toEqual(owner);
	});

	// 2RCBOJ, 11 November: four asks read "session ended" on For You
	// after a new session had taken their quest up.
	it("passes an ended session's items, and unowned ones, to the session taking its quest up", () => {
		const gone = { session: "S1", address: "WJATIN", state: "ended" as const };
		const running = { session: "S2", address: "X" };
		const taker = {
			session: "S3",
			address: "85PKB2",
			sandbox: "none" as const,
		};
		addWaiting(folder, item({ id: "gone", owner: gone }), at);
		addWaiting(folder, item({ id: "running", owner: running }), at);
		addWaiting(folder, item({ id: "unowned" }), at);

		expect(claimEnded(folder, QUEST, taker, at), "it takes some up").toBe(true);
		expect(
			Object.fromEntries(
				waitingOf(folder, QUEST).map((one) => [one.id, one.owner]),
			),
			"a running session's item stays its own",
		).toEqual({ gone: taker, running, unowned: taker });
		expect(
			claimEnded(folder, QUEST, taker, at),
			"taking them up again changes nothing",
		).toBe(false);
	});

	// Council 000016, A: the daemon runs an unfenced owner's check as the
	// person, so a check written inside the fence must stay fenced.
	it("keeps an item fenced that a fenced session raised, whoever takes it up", () => {
		const taker = {
			session: "S3",
			address: "85PKB2",
			sandbox: "none" as const,
		};
		addWaiting(
			folder,
			item({
				owner: {
					session: "S1",
					address: "X",
					sandbox: "strict",
					state: "ended",
				},
			}),
			at,
		);

		claimEnded(folder, QUEST, taker, at);
		expect(waitingOf(folder, QUEST)[0]?.owner).toEqual({
			...taker,
			sandbox: "strict",
		});
	});

	it("makes ready again what a sweep put off, for the session taking its quest up", () => {
		const taker = { session: "S3", address: "85PKB2" };
		addWaiting(
			folder,
			item({
				ready: false,
				wasReady: true,
				doneWhen: { by: "person" },
				owner: { session: "S1", address: "X", state: "ended" },
			}),
			at,
		);

		expect(
			claimEnded(folder, QUEST, taker, at),
			"the ended session's item was claimed",
		).toBe(true);
		const [taken] = waitingOf(folder, QUEST);
		expect(taken?.ready, "ready again").toBe(true);
		expect(taken && "wasReady" in taken, "no longer put off").toBe(false);
	});

	it("goes with its quest", () => {
		addWaiting(folder, item(), at);
		clearWaiting(folder, QUEST);
		const file = waitingFile(folder, QUEST);
		expect(existsSync(file), `${file} is gone`).toBe(false);
	});

	it("is kept under the state home, or its default when that is empty", () => {
		expect(waitingFolder({ XDG_STATE_HOME: "/s" }, "/h")).toBe(
			"/s/mission/waiting",
		);
		expect(waitingFolder({ XDG_STATE_HOME: "" }, "/h")).toBe(
			"/h/.local/state/mission/waiting",
		);
	});
});

describe("how an item is known done or ready", () => {
	it("is one check, one signal the desktop knows, or the person", () => {
		for (const said of [
			{ check: "test -e /x" },
			{ signal: "boot" },
			{ signal: "switch" },
			{ signal: "switch:da1523f9" },
			{ signal: "signin:google" },
			{ signal: "device:dock" },
			{ signal: "file:/run/user/1000/done" },
			{ by: "person" },
		]) {
			expect(isKnowing(said), JSON.stringify(said)).toBe(true);
		}
		for (const said of [
			undefined,
			{},
			{ check: " " },
			{ signal: "tomorrow" },
			{ signal: "file:relative" },
			{ by: "agent" },
			{ check: "x", signal: "boot" },
		]) {
			expect(isKnowing(said), JSON.stringify(said)).toBe(false);
		}
	});
});

describe("the desktop's verdicts", () => {
	const verdicts = (items: Record<string, unknown>) => {
		const path = verdictsFile(join(folder, "waiting"));
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, JSON.stringify({ v: 1, updated: "x", items }));
		return verdictsIn(path);
	};

	it("settle what it found done and mark ready what it found ready", () => {
		addWaiting(folder, item(), at);
		addWaiting(folder, item({ id: "look" }), at);
		addWaiting(folder, item({ id: "sign" }), at);

		const { items, changed } = applyVerdicts(
			folder,
			QUEST,
			verdicts({
				[`${QUEST}:eero-login`]: {
					state: "done",
					at: "t",
					how: { check: true },
				},
				[`${QUEST}:look`]: { state: "ready", at: "t", how: { signal: "boot" } },
				"QEST-20261025-OTHERS:sign": { state: "done", at: "t" },
			}),
			at,
		);

		expect(changed, "applying the verdicts says it changed the items").toBe(
			true,
		);
		expect(items.map((one) => [one.id, one.ready])).toEqual([
			["look", true],
			["sign", false],
		]);
		expect(waitingOf(folder, QUEST)).toEqual(items);
	});

	it("say when an item was last found still true", () => {
		addWaiting(
			folder,
			item({ ready: true, checkedAt: "2026-10-26T03:00:00.000Z" }),
			at,
		);
		const found = { state: "ready", at: "2026-10-26T04:00:00.000Z" };

		applyVerdicts(
			folder,
			QUEST,
			verdicts({ [`${QUEST}:eero-login`]: found }),
			at,
		);

		expect(waitingOf(folder, QUEST)[0]?.checkedAt).toBe(
			"2026-10-26T04:00:00.000Z",
		);
	});

	it("are read off the thread as on it", async () => {
		const path = verdictsFile(join(folder, "waiting"));
		expect((await verdictsOff(path)).size, "no file is no verdicts").toBe(0);
		const on = verdicts({
			[`${QUEST}:eero-login`]: { state: "done", at: "t" },
			[`${QUEST}:look`]: { state: "later", at: "t" },
		});

		expect(await verdictsOff(path)).toEqual(on);
	});

	// What a tick writes only when a verdict changes something, so a tick
	// that finds nothing new touches no file under the quest's lock.
	it("say, without writing, whether they change anything", () => {
		const held = [item(), item({ id: "look", ready: true, checkedAt: "t1" })];
		const found = (state: Verdict["state"], when = "t1") =>
			new Map<string, Verdict>([[`${QUEST}:look`, { state, at: when }]]);

		expect(
			withVerdicts(QUEST, held, found("ready")).changed,
			"ready again, found no later",
		).toBe(false);
		expect(
			withVerdicts(QUEST, held, found("done")),
			"done takes the item away",
		).toEqual({ items: [item()], changed: true });
	});

	it("are none while the daemon has written none", () => {
		expect(verdictsIn(join(folder, "verdicts.json")).size).toBe(0);
		addWaiting(folder, item(), at);
		expect(applyVerdicts(folder, QUEST, new Map(), at)).toMatchObject({
			changed: false,
		});
	});

	// The file beside the folder is replaced whole at each write, so no
	// fence can close it; the daemon's own folder a fence binds read-only.
	it("are read from the daemon's own folder alone, whatever the file beside the quests' files says", async () => {
		const waiting = join(folder, "mission", "waiting");
		const beside = join(folder, "mission", "verdicts.json");
		const own = join(folder, "mission", "verdicts", "verdicts.json");
		const done = { state: "done", at: "2026-12-06T04:00:00.000Z" };
		const forged = JSON.stringify({ items: { [`${QUEST}:x`]: done } });
		mkdirSync(waiting, { recursive: true });
		writeFileSync(beside, forged);

		expect(verdictsFile(waiting)).toBe(own);
		expect(verdictsIn(own).size, "a daemon that keeps none").toBe(0);
		mkdirSync(dirname(own));
		expect(verdictsIn(own).size, "its folder made and empty").toBe(0);
		expect((await verdictsOff(own)).size, "off the thread").toBe(0);
		writeFileSync(own, JSON.stringify({ items: { [`${QUEST}:y`]: done } }));

		expect([...verdictsIn(own).keys()]).toEqual([`${QUEST}:y`]);
		expect([...(await verdictsOff(own)).keys()]).toEqual([`${QUEST}:y`]);
	});

	// A link was put there by something else, and leads where it may write.
	it("are not read through a link, whether the file is one or the folder", async () => {
		const waiting = join(folder, "mission", "waiting");
		const own = verdictsFile(waiting);
		const elsewhere = join(folder, "elsewhere");
		const done = { state: "done", at: "2026-12-06T04:00:00.000Z" };
		const forged = JSON.stringify({ items: { [`${QUEST}:x`]: done } });
		mkdirSync(elsewhere, { recursive: true });
		mkdirSync(waiting, { recursive: true });
		writeFileSync(join(elsewhere, "verdicts.json"), forged);

		symlinkSync(elsewhere, dirname(own));
		expect(verdictsIn(own).size, "a linked folder").toBe(0);
		expect((await verdictsOff(own)).size, "a linked folder, off").toBe(0);
		rmSync(dirname(own));
		mkdirSync(dirname(own));
		symlinkSync(join(elsewhere, "verdicts.json"), own);
		expect(verdictsIn(own).size, "a linked file").toBe(0);
		expect((await verdictsOff(own)).size, "a linked file, off").toBe(0);
	});
});

describe("a sweep of what waits", () => {
	const none = new Map<string, Verdict>();
	const judge = (over: Partial<SweepJudge> = {}): SweepJudge => ({
		ended: false,
		gone: () => false,
		carried: true,
		...over,
	});
	const asked = item({ id: "ask", ready: true, doneWhen: { by: "person" } });

	it("takes away all an ended quest left", () => {
		addWaiting(folder, item(), at);

		expect(
			sweepWaiting(folder, QUEST, none, judge({ ended: true }), at),
			"the sweep changed the ended quest's file",
		).toBe(true);
		expect(
			existsSync(waitingFile(folder, QUEST)),
			"the ended quest's file is gone",
		).toBe(false);
	});

	it("applies the daemon's verdicts to a quest no session runs on", () => {
		addWaiting(folder, item(), at);
		const done = new Map<string, Verdict>([
			[`${QUEST}:eero-login`, { state: "done", at: "t" }],
		]);

		expect(
			sweepWaiting(folder, QUEST, done, judge({ carried: false }), at),
			"the sweep applied the daemon's verdicts",
		).toBe(true);
		expect(waitingOf(folder, QUEST)).toEqual([]);
	});

	it("says an item's session ended once it is gone", () => {
		const owner = { session: "S1", address: "X" };
		const seen: string[] = [];
		const found = sweptItems(
			QUEST,
			[item({ owner, raisedAt: "r" })],
			none,
			judge({
				gone: (one, raisedAt) => {
					seen.push(`${one.session} ${raisedAt}`);
					return true;
				},
			}),
		);

		expect(found).toMatchObject({ changed: true });
		expect(found.items[0]?.owner).toEqual({ ...owner, state: "ended" });
		expect(seen, "asked with the item's own raising").toEqual(["S1 r"]);
	});

	it("puts off what only the person settles while no session runs on its quest", () => {
		const checked = item({ id: "checked", ready: true });
		const found = sweptItems(
			QUEST,
			[asked, checked],
			none,
			judge({ carried: false }),
		);

		expect(found.items[0]).toMatchObject({ ready: false, wasReady: true });
		expect(
			found.items[1],
			"one the daemon settles stays, since his doing it is heard",
		).toEqual(checked);
		expect(
			sweptItems(QUEST, found.items, none, judge({ carried: false })).changed,
			"swept again, nothing changes",
		).toBe(false);
	});

	// Council 000016, B: a verdict readied it, the sweep put it off again
	// as stored, and the file was written every sweep.
	it("changes nothing where a verdict readies what the sweep puts off again", () => {
		const putOff = {
			...asked,
			ready: false,
			wasReady: true,
			checkedAt: "2026-12-03T08:00:00.000Z",
		} as const;
		const ready = new Map<string, Verdict>([
			[`${QUEST}:ask`, { state: "ready", at: "2026-12-03T08:00:00.000Z" }],
		]);

		expect(
			sweptItems(QUEST, [putOff], ready, judge({ carried: false })),
		).toEqual({ items: [putOff], changed: false });
	});

	it("makes it ready again once a session runs on its quest", () => {
		const putOff = { ...asked, ready: false, wasReady: true } as const;

		const found = sweptItems(QUEST, [putOff], none, judge());
		expect(found.items).toEqual([asked]);
		expect(found).toMatchObject({ changed: true });
	});

	it("changes nothing, and writes nothing, where all stands", () => {
		addWaiting(folder, asked, at);
		const before = readFileSync(waitingFile(folder, QUEST), "utf8");

		expect(
			sweepWaiting(folder, QUEST, none, judge(), at),
			"the sweep changed nothing",
		).toBe(false);
		expect(readFileSync(waitingFile(folder, QUEST), "utf8")).toBe(before);
	});

	it("reads every quest's file, passing over a writer's own and a torn one", async () => {
		addWaiting(folder, item(), at);
		const other = "QEST-20261102-EY17AD";
		addWaiting(folder, item({ quest: other }), at);
		writeFileSync(join(folder, ".swept"), "{}");
		writeFileSync(join(folder, ".QCXZEB.1.2.tmp"), "{");
		writeFileSync(join(folder, "TORN00.json"), "{");

		const every = await everyWaitingOff(folder);
		expect(every.map((one) => one.quest).sort()).toEqual([QUEST, other].sort());
		expect(
			every.every((one) => one.items.length === 1),
			"every quest's file holds its one item",
		).toBe(true);
	});

	it("reads no file at all where there is no folder", async () => {
		expect(await everyWaitingOff(join(folder, "none"))).toEqual([]);
	});
});
