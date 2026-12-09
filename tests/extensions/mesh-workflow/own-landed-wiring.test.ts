/**
 * What starts an ask about a quest's own changes: the clock over the
 * person's looks, at each tick, and a landing of the session's own
 * heard on the bus, at once and out of turn.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onBus } from "../../../extensions/mesh-workflow/peer/bus.ts";
import type { Handing } from "../../../extensions/mesh-workflow/peer/handing.ts";
import { LOOKS_CHECK_MS } from "../../../extensions/mesh-workflow/peer/looks.ts";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { keepLooksClock } from "../../../extensions/mesh-workflow/peer/start-looks.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import { takeTurnToAsk } from "../../../lib/mesh/looks/github.ts";
import {
	keepProposed,
	ownChangesBeside,
} from "../../../lib/mesh/looks/own-changes.ts";
import { ownChanges } from "../../../lib/mesh/looks/own-landed.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";

const QUEST = "QEST-20261201-ABC123";
const PULL = "https://github.com/acme/widgets/pull/1";

let dir: string;
let looks: string;
let sessions: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "own-landed-wiring-"));
	looks = join(dir, "looks");
	sessions = join(dir, "sessions");
	mkdirSync(looks);
	mkdirSync(sessions);
	writeFileSync(join(sessions, "two.json"), JSON.stringify({ quest: QUEST }));
	keepProposed(ownChangesBeside(looks), QUEST, [PULL]);
});
afterEach(() => {
	vi.useRealTimers();
	rmSync(dir, { recursive: true, force: true });
});

/** The session whose mesh this is. */
const peer = {
	session: "two",
	signature: "TWO222",
	landings: [],
	keepsHome: false,
	landed: () => undefined,
} as unknown as Peer;

/** A mesh as far as these two read it, and what it asked GitHub. */
function mesh(state: "OPEN" | "MERGED") {
	const asked: string[] = [];
	const m = {
		pi: {
			events: createEventBus(),
			on: () => undefined,
			sendMessage: () => undefined,
			exec: async (command: string, args: readonly string[]) => {
				if (command !== "gh" || args[1] !== "graphql")
					return { code: 1, stdout: "", stderr: "", killed: false };
				asked.push(args.join(" "));
				return {
					code: 0,
					stdout: JSON.stringify({
						data: {
							p0: {
								defaultBranchRef: { name: "main" },
								pullRequest: {
									state,
									baseRefName: "main",
									headRefName: "someone/a-change",
									mergedAt: "2026-12-08T11:30:00Z",
								},
							},
						},
					}),
					stderr: "",
					killed: false,
				};
			},
		},
		paths: { looks, sessions, quests: join(dir, "quests") },
		peer,
		transport: { send: () => undefined },
		seen: new Set<string>(),
		presences: { listed: () => [] },
		ownAsks: new Map<string, { again: boolean }>(),
	} as unknown as MeshState;
	return { m, asked };
}

/** How the quest's one change stands, as kept. */
const kept = () => ownChanges(ownChangesBeside(looks), QUEST)[0]?.stands?.state;

describe("the clock over the person's looks", () => {
	it("asks how the quest's own changes stand at each tick", async () => {
		vi.useFakeTimers();
		const { m, asked } = mesh("OPEN");

		keepLooksClock(m, peer);
		await vi.advanceTimersByTimeAsync(LOOKS_CHECK_MS - 1);

		expect(asked, "not before its tick").toEqual([]);

		await vi.advanceTimersByTimeAsync(1);
		clearInterval(m.looksClock);
		vi.useRealTimers();

		await vi.waitFor(() => expect(kept()).toBe("open"));
		expect(asked.length).toBe(1);
	});
});

describe("a landing heard from the session's own tools", () => {
	it("asks at once, though another session took this turn", async () => {
		const { m, asked } = mesh("MERGED");
		takeTurnToAsk(ownChangesBeside(looks), "one", Date.now());
		onBus(m, {} as Handing);

		sayLanded(m.pi.events, {
			ref: "widgets#1",
			what: "A change of the quest's",
			url: PULL,
		});

		await vi.waitFor(() => expect(kept()).toBe("merged"));
		expect(asked.length).toBe(1);
	});

	it("asks nothing for a landing with no page, such as a plan's item", async () => {
		const { m, asked } = mesh("MERGED");
		onBus(m, {} as Handing);

		sayLanded(m.pi.events, { ref: "PLAN-20261201-ABC123#4", what: "An item" });
		await new Promise((done) => setImmediate(done));

		expect(asked).toEqual([]);
		expect(m.ownAsks.size).toBe(0);
	});
});
