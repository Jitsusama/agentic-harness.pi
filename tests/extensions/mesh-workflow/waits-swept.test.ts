/**
 * The sweep of every quest's file of what waits on the person: what an
 * ended quest left, what the daemon found done, sessions gone, and what
 * waits later while no session runs on its quest.
 */
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	SWEEP_EVERY_MS,
	sweepWaits,
	UNHEARD_OWNER_MS,
	type WaitsSweep,
} from "../../../extensions/mesh-workflow/peer/waits-swept.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";
import {
	addWaiting,
	type WaitingItem,
	waitingOf,
} from "../../../lib/mesh/waiting.ts";
import { presence } from "../../lib/mesh/presence/support/presences.ts";

let folder: string;
beforeEach(() => {
	folder = join(mkdtempSync(join(tmpdir(), "waits-swept-")), "waiting");
});
afterEach(() => rmSync(join(folder, ".."), { recursive: true, force: true }));

const LIVE = "QEST-20261120-M6HZ8T";
const IDLE = "QEST-20261125-5WZ3HG";
const DONE = "QEST-20261102-EY17AD";
const NOW = Date.parse("2026-12-03T08:30:00.000Z");
const LONG_AGO = new Date(NOW - UNHEARD_OWNER_MS - 60_000).toISOString();

const item = (over: Partial<WaitingItem> = {}): WaitingItem => ({
	id: "approve",
	title: "Approve the proofs",
	why: "Only Joel can",
	minutes: 2,
	window: null,
	quest: LIVE,
	ready: true,
	doneWhen: { by: "person" },
	raisedAt: LONG_AGO,
	...over,
});

/** A sweep over `heard`, of which `gone` the census finds gone. */
const sweep = (
	heard: readonly Presence[],
	gone: readonly string[] = [],
	over: Partial<WaitsSweep> = {},
): WaitsSweep => ({
	folder,
	session: "ME",
	presences: { listed: async () => [...heard] },
	judge: async (listed) => ({
		present: listed.filter((one) => !gone.includes(one.session)),
		gone: listed.filter((one) => gone.includes(one.session)),
		resuming: [],
	}),
	ended: (quest) => quest === DONE,
	locked: (_quest, change) => change(),
	...over,
});

describe("a sweep of what waits on the person", () => {
	it("takes away an ended quest's items and what the daemon found done", async () => {
		addWaiting(folder, item({ quest: DONE }));
		addWaiting(folder, item({ quest: IDLE, id: "checked" }));
		mkdirSync(join(folder, "..", "verdicts"));
		writeFileSync(
			join(folder, "..", "verdicts", "verdicts.json"),
			JSON.stringify({
				v: 1,
				items: { [`${IDLE}:checked`]: { state: "done", at: "t" } },
			}),
		);

		expect(
			await sweepWaits(sweep([presence({ session: "ME", quest: LIVE })]), NOW),
		).toBe(2);
		expect(waitingOf(folder, DONE)).toEqual([]);
		expect(waitingOf(folder, IDLE)).toEqual([]);
	});

	it("says an item's session ended once the census finds it gone, or the mesh never heard it", async () => {
		const owner = (session: string) => ({ session, address: session });
		addWaiting(folder, item({ id: "gone", owner: owner("S1") }));
		addWaiting(folder, item({ id: "unheard", owner: owner("S2") }));
		addWaiting(
			folder,
			item({
				id: "just raised",
				owner: owner("S3"),
				raisedAt: new Date(NOW - 60_000).toISOString(),
			}),
		);
		addWaiting(folder, item({ id: "running", owner: owner("ME") }));
		const heard = [
			presence({ session: "S1", quest: LIVE }),
			presence({ session: "ME", quest: LIVE }),
		];

		await sweepWaits(sweep(heard, ["S1"]), NOW);

		expect(
			Object.fromEntries(
				waitingOf(folder, LIVE).map((one) => [one.id, one.owner?.state]),
			),
		).toEqual({
			gone: "ended",
			unheard: "ended",
			"just raised": undefined,
			running: undefined,
		});
	});

	it("puts off what only the person settles while no session runs on its quest, and readies it again once one does", async () => {
		addWaiting(folder, item({ quest: IDLE }));
		const elsewhere = [presence({ session: "ME", quest: LIVE })];

		await sweepWaits(sweep(elsewhere), NOW);
		expect(waitingOf(folder, IDLE)[0]).toMatchObject({
			ready: false,
			wasReady: true,
		});

		const back = [...elsewhere, presence({ session: "S7", quest: IDLE })];
		await sweepWaits(sweep(back), NOW + SWEEP_EVERY_MS);
		expect(waitingOf(folder, IDLE)[0]).toMatchObject({ ready: true });
		expect(waitingOf(folder, IDLE)[0]).not.toHaveProperty("wasReady");
	});

	it("sweeps once in a while across the machine, whichever session asks", async () => {
		addWaiting(folder, item({ quest: DONE }));
		const heard = [presence({ session: "ME", quest: LIVE })];
		await sweepWaits(sweep(heard), NOW);
		addWaiting(folder, item({ quest: DONE }));

		expect(
			await sweepWaits(sweep(heard, [], { session: "OTHER" }), NOW + 60_000),
			"another session's turn waits",
		).toBe(0);
		expect(waitingOf(folder, DONE)).toHaveLength(1);
		expect(
			await sweepWaits(
				sweep(heard, [], { session: "OTHER" }),
				NOW + SWEEP_EVERY_MS,
			),
		).toBe(1);
		expect(
			JSON.parse(readFileSync(join(folder, ".swept"), "utf8")),
		).toMatchObject({ session: "OTHER" });
	});

	it("judges no session gone when the mesh lists none, as a read that found nothing", async () => {
		addWaiting(folder, item({ owner: { session: "S1", address: "S1" } }));

		expect(await sweepWaits(sweep([]), NOW)).toBe(0);
		expect(waitingOf(folder, LIVE)[0]).toEqual(
			item({ owner: { session: "S1", address: "S1" } }),
		);
	});

	// Council 000016, D: one quest's lock failing stopped every quest after it.
	it("sweeps the other quests when one quest's lock fails", async () => {
		addWaiting(folder, item({ quest: IDLE }));
		addWaiting(folder, item({ quest: "QEST-20261126-OTHER1" }));
		const elsewhere = [presence({ session: "ME", quest: LIVE })];

		const changed = await sweepWaits(
			sweep(elsewhere, [], {
				locked: (quest, change) => {
					if (quest === IDLE) throw new Error("held");
					return change();
				},
			}),
			NOW,
		);

		expect(changed).toBe(1);
		expect(waitingOf(folder, IDLE)[0]?.ready, "left for the next").toBe(true);
		expect(waitingOf(folder, "QEST-20261126-OTHER1")[0]).toMatchObject({
			ready: false,
		});
		// 3 December: a quest whose lock always failed was never swept, and
		// nothing anywhere said so.
		expect(
			JSON.parse(readFileSync(join(folder, ".swept"), "utf8")),
			"named in the sweep's mark, with why",
		).toEqual({
			at: NOW,
			session: "ME",
			unswept: [{ quest: IDLE, why: "held" }],
		});

		// 1OGSE7's round on #2694, A: a sweep that hears nobody tries no
		// quest, so it says nothing of the one the last couldn't sweep.
		await sweepWaits(sweep([]), NOW + SWEEP_EVERY_MS);
		expect(
			JSON.parse(readFileSync(join(folder, ".swept"), "utf8")),
			"a sweep that tries nothing keeps the list",
		).toEqual({
			at: NOW + SWEEP_EVERY_MS,
			session: "ME",
			unswept: [{ quest: IDLE, why: "held" }],
		});

		await sweepWaits(sweep(elsewhere), NOW + 2 * SWEEP_EVERY_MS);
		expect(
			JSON.parse(readFileSync(join(folder, ".swept"), "utf8")),
			"a sweep that sweeps it names none",
		).toEqual({ at: NOW + 2 * SWEEP_EVERY_MS, session: "ME" });
		expect(waitingOf(folder, IDLE)[0]).toMatchObject({ ready: false });
	});

	// Council 000016, E: what is written under the lock is read under it,
	// so an item added since the unlocked read is kept.
	it("reads a quest's file again under its lock before writing it", async () => {
		addWaiting(folder, item({ quest: IDLE }));
		const elsewhere = [presence({ session: "ME", quest: LIVE })];

		await sweepWaits(
			sweep(elsewhere, [], {
				locked: (_quest, change) => {
					addWaiting(
						folder,
						item({ quest: IDLE, id: "meanwhile", doneWhen: { check: "true" } }),
					);
					return change();
				},
			}),
			NOW,
		);

		expect(waitingOf(folder, IDLE).map((one) => one.id)).toEqual([
			"approve",
			"meanwhile",
		]);
	});

	it("changes nothing, and takes no lock, where all stands", async () => {
		addWaiting(folder, item({ owner: { session: "ME", address: "ME" } }));
		const locked: string[] = [];

		expect(
			await sweepWaits(
				sweep([presence({ session: "ME", quest: LIVE })], [], {
					locked: (quest, change) => {
						locked.push(quest);
						return change();
					},
				}),
				NOW,
			),
		).toBe(0);
		expect(locked).toEqual([]);
	});
});
