/**
 * What the quests have waiting on the person, as person_needs reads it:
 * what Needs You shows once swept, ready first.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askLine,
	asksRead,
	whatWaitsText,
	whollyRead,
} from "../../../extensions/mesh-workflow/tools/person.ts";
import { addWaiting, type WaitingItem } from "../../../lib/mesh/waiting.ts";

let root: string;
let folder: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "person-asks-"));
	folder = join(root, "waiting");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const LIVE = "QEST-20261120-M6HZ8T";
const DONE = "QEST-20261102-EY17AD";

const item = (over: Partial<WaitingItem> = {}): WaitingItem => ({
	id: "approve",
	title: "Approve the proofs",
	why: "Only Joel can",
	minutes: 2,
	window: null,
	quest: LIVE,
	ready: false,
	doneWhen: { by: "person" },
	raisedAt: "2026-12-01T00:00:00.000Z",
	...over,
});

const read = { ok: true, needs: [] } as const;

describe("what the quests have waiting on the person", () => {
	it("reads what Needs You shows: no ended quest's, nothing found done, ready first", async () => {
		addWaiting(folder, item({ id: "later" }));
		addWaiting(
			folder,
			item({ id: "now", ready: true, raisedAt: "2026-12-02T00:00:00.000Z" }),
		);
		addWaiting(folder, item({ id: "found done" }));
		addWaiting(folder, item({ quest: DONE, id: "of an ended quest" }));
		mkdirSync(join(root, "verdicts"));
		writeFileSync(
			join(root, "verdicts", "verdicts.json"),
			JSON.stringify({
				v: 1,
				items: { [`${LIVE}:found done`]: { state: "done", at: "t" } },
			}),
		);

		const asks = await asksRead({ folder, ended: (quest) => quest === DONE });

		expect(asks.ok && asks.asks.map((one) => one.id)).toEqual(["now", "later"]);
	});

	it("says each with its quest, when, and a session that ended", () => {
		const text = whatWaitsText(
			{
				needs: read,
				looks: { ok: true, looks: [] },
				said: { ok: true, said: [] },
				asks: {
					ok: true,
					asks: [
						item({ ready: true }),
						item({
							id: "b",
							title: "Restart the session",
							when: "after 09:00",
							owner: { session: "S1", address: "S1", state: "ended" },
						}),
					],
				},
			},
			0,
		);

		expect(text).toContain("- Approve the proofs for M6HZ8T (now, 2 min)");
		expect(text).toContain(
			"- Restart the session for M6HZ8T (after 09:00, 2 min, its session ended)",
		);
	});

	// Council 000016, C: one not ready still read "now" where its author
	// wrote so, and one put off never said why.
	it("says one not ready as later, and one put off as for want of a session", () => {
		expect(askLine(item({ when: "now" }))).toBe(
			"Approve the proofs for M6HZ8T (later, 2 min)",
		);
		expect(askLine(item({ when: "now", wasReady: true }))).toBe(
			"Approve the proofs for M6HZ8T (later, as no session runs on its quest, 2 min)",
		);
	});

	it("says why they couldn't be read, and counts that as not wholly read", () => {
		const waits = {
			needs: read,
			looks: { ok: true, looks: [] },
			said: { ok: true, said: [] },
			asks: { ok: false, reason: "EACCES" },
		} as const;

		expect(whatWaitsText(waits, 0)).toContain(
			"What the quests have waiting couldn't be read: EACCES.",
		);
		expect(whollyRead(waits), "an unread ask leaves it not wholly read").toBe(
			false,
		);
		expect(
			whollyRead({ ...waits, asks: undefined }),
			"wholly read with no asks to read",
		).toBe(true);
	});
});
