/**
 * Hearing what other machines' sessions took from the mesh's presences,
 * with a real presence folder and a ledger in memory.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	daysSaidElsewhere,
	elsewhereCut,
	hearElsewhere,
} from "../../../extensions/spend-workflow/elsewhere.ts";
import { formatElsewhere } from "../../../extensions/spend-workflow/report.ts";
import { openTurnStore } from "../../../lib/core/observability/index.ts";
import { createPresences, type Presence } from "../../../lib/mesh/presence.ts";
import { noUsage, type SessionUsage } from "../../../lib/mesh/usage.ts";

function usage(over: {
	day?: string;
	turns?: number;
	cost?: number;
	model?: string;
	lastAt?: string;
}): SessionUsage {
	return {
		...noUsage(over.day ?? "2026-12-03"),
		...(over.model ? { "gen_ai.response.model": over.model } : {}),
		turns: {
			today: over.turns ?? 7,
			...(over.lastAt ? { last: { at: over.lastAt, duration_ms: 1 } } : {}),
		},
		"pi.cost.usd": { today: over.cost ?? 2.5 },
	};
}

function presence(session: string, over: Partial<Presence> = {}): Presence {
	return {
		session,
		// Eight letters, as an address is: a presence read from a file
		// that names none of that shape is no peer.
		addresses: [session.toUpperCase().padEnd(8, "X")],
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: "2026-12-03T19:00:00.000Z",
		owner: { pid: 100, startedAt: 1 },
		...over,
	};
}

describe("the days sessions on other machines say", () => {
	it("are those of presences that name a machine", () => {
		const days = daysSaidElsewhere([
			presence("here", { usage: usage({}) }),
			presence("far", {
				machine: "room-a",
				quest: "QEST-1",
				usage: usage({
					model: "claude-fable-5-2",
					lastAt: "2026-12-03T13:55:00-05:00",
				}),
			}),
		]);

		expect(days).toEqual([
			{
				sessionId: "far",
				day: "2026-12-03",
				machine: "room-a",
				quest: "QEST-1",
				model: "claude-fable-5-2",
				turns: 7,
				cost: 2.5,
				lastAt: "2026-12-03T18:55:00.000Z",
			},
		]);
	});

	it("name no quest, model or last turn where the presence says none", () => {
		const [day] = daysSaidElsewhere([
			presence("far", { machine: "room-a", usage: usage({}) }),
		]);

		expect(day).toMatchObject({ quest: null, model: null, lastAt: null });
	});

	it("say no last turn where what the presence says isn't a time", () => {
		const [day] = daysSaidElsewhere([
			presence("far", { machine: "room-a", usage: usage({ lastAt: "soon" }) }),
		]);

		expect(day?.lastAt).toBeNull();
	});

	it("keep a machine's and a model's name on one line, as long as a name", () => {
		const [day] = daysSaidElsewhere([
			presence("far", {
				machine: `room-a\nOn other machines: $0${"x".repeat(200)}`,
				usage: usage({ model: "fable\r\n5" }),
			}),
		]);

		expect(day?.machine).toHaveLength(120);
		expect(day?.machine).not.toContain("\n");
		expect(day?.model).toBe("fable 5");
	});

	it("leave out a presence whose machine's name is only space", () => {
		const days = daysSaidElsewhere([
			presence("far", { machine: " \n ", usage: usage({}) }),
		]);

		expect(days).toEqual([]);
	});

	it("leave out a session that has made no turn or says no usage", () => {
		const days = daysSaidElsewhere([
			presence("idle", {
				machine: "room-a",
				usage: usage({ turns: 0, cost: 0 }),
			}),
			presence("silent", { machine: "room-a" }),
		]);

		expect(days).toEqual([]);
	});

	it.each([
		["a day that isn't one", usage({ day: "yesterday" })],
		["turns below nothing", usage({ turns: -1 })],
		["part of a turn", usage({ turns: 1.5 })],
		["a cost that isn't a number", usage({ cost: Number.NaN })],
		["a cost below nothing", usage({ cost: -3 })],
	])("leave out %s", (_what, said) => {
		expect(
			daysSaidElsewhere([presence("far", { machine: "room-a", usage: said })]),
		).toEqual([]);
	});
});

describe("a pass hearing other machines", () => {
	it("takes the presence folder's far sessions into the ledger", async () => {
		const dir = mkdtempSync(join(tmpdir(), "elsewhere-"));
		const presences = createPresences(dir);
		presences.publish(presence("here", { usage: usage({}) }));
		presences.publish(
			presence("far", {
				machine: "room-a",
				quest: "QEST-1",
				usage: usage({}),
			}),
		);
		const store = await openTurnStore(":memory:");

		const heard = await hearElsewhere(
			store,
			new Date("2026-12-03T19:00:00.000Z"),
			dir,
		);

		expect(heard).toEqual({ said: 1, fresh: 1, grown: 0 });
		expect(await store.elsewhereBy("quest")).toEqual([
			{ key: "QEST-1", cost: 2.5, turns: 7 },
		]);
		expect((await store.elsewhereTotal()).lastHeard).toBe(
			"2026-12-03T19:00:00.000Z",
		);
	});

	it("hears nothing where no presence folder is", async () => {
		const store = await openTurnStore(":memory:");

		const heard = await hearElsewhere(
			store,
			new Date(),
			join(tmpdir(), "elsewhere-none", "presence"),
		);

		expect(heard).toEqual({ said: 0, fresh: 0, grown: 0 });
	});
});

describe("the cut of spend elsewhere a report shows", () => {
	it.each(["quest", "day", "model", "session"] as const)(
		"is by %s when the report is",
		(by) => {
			expect(elsewhereCut(by)).toEqual({
				dimension: by,
				title: `Other machines by ${by}`,
			});
		},
	);

	it.each([undefined, "repo", "document", "kind", "thinking"] as const)(
		"is by machine when the report is by %s, which no presence says",
		(by) => {
			expect(elsewhereCut(by).dimension).toBe("machine");
		},
	);
});

describe("formatElsewhere", () => {
	const total = {
		cost: 1234.5,
		turns: 5678,
		sessions: 12,
		machines: 3,
		firstDay: "2026-11-28",
		lastHeard: "2026-12-03T19:00:00.000Z",
	};

	it("says nothing where no session elsewhere has been heard", () => {
		expect(
			formatElsewhere(
				{ ...total, cost: 0, turns: 0, sessions: 0, machines: 0 },
				"Other machines by machine",
				[],
			),
		).toBeUndefined();
	});

	it("says the sum, that it is apart from the ledger's and whose word it is", () => {
		const text = formatElsewhere(total, "Other machines by quest", [
			{ key: "QEST-1", cost: 1000, turns: 5000 },
			{ key: "", cost: 234.5, turns: 678 },
		]);

		expect(text).toContain(
			"On other machines: $1,235 over 5,678 turns, in 12 sessions on 3 machines since 2026-11-28",
		);
		expect(text).toContain("not in the figures above");
		expect(text).toContain("last heard 2026-12-03T19:00:00.000Z");
		expect(text).toContain(
			"Other machines by quest (1 named, $235 unattributed",
		);
		expect(text).toContain("QEST-1");
	});
});
