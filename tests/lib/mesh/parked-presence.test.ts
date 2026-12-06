/**
 * A presence its host speaks for: how a conversation whose process ended
 * while its host held it stands parked, wakes on what reaches it, and
 * reads running again once woken.
 */

import { describe, expect, it } from "vitest";
import { census } from "../../../lib/mesh/liveness.ts";
import type { Message } from "../../../lib/mesh/message.ts";
import {
	parkedPresence,
	wakeParked,
	wokenPresence,
} from "../../../lib/mesh/parked.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";

const parked: Presence = {
	session: "s-parked",
	addresses: ["85PKB2", "8859FF67"],
	groups: ["#quest/wcjqsg"],
	worksOn: "The Harness, Part of the Machine",
	owns: ["agentic-harness.pi"],
	busy: false,
	state: "parked",
	at: "2026-11-06T16:00:00.000Z",
};

function message(over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id: "2-80ECO2-1-aaaa",
		at: "2026-11-06T16:05:00.000Z",
		from: "80ECO2",
		to: ["@85PKB2"],
		text: "by when can you land it?",
		intent: "question",
		pid: 7,
		...over,
	};
}

const nothing = () => undefined;

describe("a presence its host speaks for", () => {
	// What a child that crashed or was stopped leaves: busy, mid-step, its
	// dead process named. On 28 November 1DZYLJ sat so for four hours.
	const crashed: Presence = {
		...parked,
		session: "c-crashed",
		addresses: ["1DZYLJ"],
		busy: true,
		state: "busy",
		since: "2026-11-28T01:50:00.000Z",
		step: "bash",
		owner: { pid: 40, startedAt: 1000 },
		hosted: { host: "work-background", conversation: "c-crashed" },
	};
	const WAKE = "/run/pi-host/c-crashed/wake";
	const AT = new Date("2026-11-28T01:56:00.000Z");
	/** A machine on which nothing runs, as after the child ended. */
	const nobody = {
		alive: () => false,
		startedAt: async () => undefined,
	};
	/** A host that isn't bringing it back as it starts, since it runs. */
	const unheld = async () => false;

	it("stands parked in a census once rested, as an idle park does, where its end read gone", async () => {
		const rested = parkedPresence(crashed, WAKE, AT);

		expect(rested).toEqual({
			...parked,
			session: "c-crashed",
			addresses: ["1DZYLJ"],
			owner: { pid: 40, startedAt: 1000 },
			hosted: { host: "work-background", conversation: "c-crashed" },
			busy: false,
			state: "parked",
			wake: WAKE,
			at: AT.toISOString(),
			changed: AT.toISOString(),
		});
		const marked = () => true;
		const left = await census([crashed], nobody, undefined, marked, unheld);
		expect(
			left.gone.map((one) => one.session),
			"as it was left",
		).toEqual(["c-crashed"]);
		const standing = await census(
			[rested ?? crashed],
			nobody,
			undefined,
			marked,
			unheld,
		);
		expect(standing.present.map((one) => one.session)).toEqual(["c-crashed"]);
	});

	// A paused session is idle, so its host rests and wakes it like any
	// other, and nobody but who paused it lifts the pause.
	it("keeps a pause through a rest and the wake after it, with the cell that held it", () => {
		const { since: _since, step: _step, ...quiet } = crashed;
		const paused: Presence = {
			...quiet,
			busy: false,
			state: "paused",
			pausedBy: "WCJQSG",
		};

		const rested = parkedPresence(paused, WAKE, AT);
		const woken = wokenPresence(rested ?? paused, AT);
		const unpaused = wokenPresence(
			parkedPresence({ ...paused, state: "listening" }, WAKE, AT) ?? paused,
			AT,
		);

		expect(rested).toMatchObject({
			state: "parked",
			paused: true,
			pausedBy: "WCJQSG",
		});
		expect(woken).toMatchObject({ state: "paused", pausedBy: "WCJQSG" });
		expect(woken, "said only while parked").not.toHaveProperty("paused");
		expect(
			parkedPresence(rested ?? paused, "/run/other", AT),
			"rested again where it stood parked",
		).toMatchObject({ state: "parked", paused: true, pausedBy: "WCJQSG" });
		expect(unpaused?.state).toBe("listening");
		expect(unpaused).not.toHaveProperty("paused");
	});

	// A node tells a lane that moved between two looks by `changed`:
	// a run that ended with its pi must not read as one still going.
	it("says the run ended when it rests a child mid-run, and leaves an idle child's own time", () => {
		const began = "2026-11-28T01:50:00.000Z";
		const { since: _since, step: _step, ...quiet } = crashed;
		const idle: Presence = {
			...quiet,
			busy: false,
			state: "listening",
			changed: began,
		};

		const midRun = parkedPresence({ ...crashed, changed: began }, WAKE, AT);
		const rested = parkedPresence(idle, WAKE, AT);

		expect(midRun?.changed).toBe(AT.toISOString());
		expect(rested).toMatchObject({ state: "parked", changed: began });
	});

	it("wakes on a question sent to it once rested, where its end left it deaf", () => {
		const asked: [string, string][] = [];
		const ask = (session: string, id: string) => asked.push([session, id]);

		expect(
			wakeParked(
				message({ to: ["@1DZYLJ"] }),
				[crashed],
				nothing,
				() => true,
				ask,
			),
			"as it was left",
		).toEqual([]);
		const rested = parkedPresence(crashed, WAKE, AT) ?? crashed;
		expect(
			wakeParked(
				message({ to: ["@1DZYLJ"] }),
				[rested],
				nothing,
				() => true,
				ask,
			),
		).toEqual(["c-crashed"]);
		expect(asked).toEqual([["c-crashed", "2-80ECO2-1-aaaa"]]);
	});

	it("is rested once: one already parked through that wake is left as it is", () => {
		const rested = parkedPresence(crashed, WAKE, AT) ?? crashed;

		expect(parkedPresence(rested, WAKE, AT)).toBeUndefined();
		expect(
			parkedPresence(rested, "/run/pi-host/elsewhere/wake", AT)?.wake,
			"a wake of its own",
		).toBe("/run/pi-host/elsewhere/wake");
	});

	it("reads running at once as it wakes, and present before its pi names its process", async () => {
		const rested = parkedPresence(crashed, WAKE, AT) ?? crashed;
		const later = new Date("2026-11-28T06:00:00.000Z");

		const woken = wokenPresence(rested, later);

		expect(woken?.state).toBe("listening");
		expect(woken?.wake, "no wake to write to while it runs").toBeUndefined();
		expect(woken?.owner, "the child that ended is no holder").toBeUndefined();
		expect(woken?.at).toBe(later.toISOString());
		const { present } = await census(
			[woken ?? rested],
			nobody,
			undefined,
			() => false,
			unheld,
		);
		expect(present.map((one) => one.session)).toEqual(["c-crashed"]);
		expect(
			wokenPresence(
				{
					...rested,
					wants: {
						id: "question-2026-11-28T01:40:00.000Z",
						kind: "question",
						since: "2026-11-28T01:40:00.000Z",
						said: "a word on the plan",
					},
				},
				later,
			)?.state,
			"one waiting on its person still is",
		).toBe("waiting");
		expect(wokenPresence(crashed, later), "one not parked").toBeUndefined();
	});

	// A link stands an ownerless woken presence only in the boot it names,
	// so a reboot mid-wake ends it there as it ends a park (KP0L6A).
	it("names the boot its holder wakes it in, not the one its last owner ran in", () => {
		const booted: Presence = {
			...crashed,
			owner: { pid: 40, startedAt: 1000, bootId: "boot-a" },
		};
		const rested = parkedPresence(booted, WAKE, AT);
		const later = new Date("2026-11-28T06:00:00.000Z");
		if (rested === undefined) throw new Error("a busy presence parks");

		const woken = wokenPresence(rested, later, "boot-b");

		expect(woken, "a parked presence wakes").toBeDefined();
		expect(woken?.boot, "the boot it wakes in, after a reboot").toBe("boot-b");
		expect(woken?.owner, "said with no owner").toBeUndefined();
		expect(
			wokenPresence(rested, later),
			"a holder that can't read its boot names none",
		).not.toHaveProperty("boot");
	});

	it("names no boot once parked again, as a host restarted mid-wake parks it", () => {
		const woken = wokenPresence(
			{ ...crashed, state: "parked", wake: WAKE },
			AT,
			"boot-b",
		);
		if (woken === undefined) throw new Error("a parked presence wakes");

		const again = parkedPresence(woken, WAKE, AT);

		expect(again, "a woken presence parks").toMatchObject({ state: "parked" });
		expect(again).not.toHaveProperty("boot");
	});
});
