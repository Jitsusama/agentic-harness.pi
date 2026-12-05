/**
 * Waiting on CI is held as a background job, so a model does not poll a
 * turn at a time or sleep in a shell for as long as CI takes.
 */

import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	MAX_FAILED_LOOKS,
	watchChecks,
} from "../../../extensions/review-integration/checks-job.ts";
import type { ChecksRollup } from "../../../lib/core/review/index.ts";
import {
	announceJobHost,
	type Job,
	type JobOutcome,
	jobStopReason,
} from "../../../lib/jobs/index.ts";
import {
	announceSenseWatcher,
	type Heard,
} from "../../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../../lib/mesh/sensed.ts";
import { installTestHost } from "../../support/session-host.ts";
import { quietFor, until } from "../../support/until.ts";

/** How often each watch here looks. */
const POLL_MS = 5;

/**
 * How long a watch gets to end. Short of the test's own timeout, so a
 * watch that never ends fails naming what it was waited on for.
 */
const ENDS_WITHIN_MS = 2_000;

const controllers: AbortController[] = [];
const disposers: (() => void)[] = [];

afterEach(() => {
	for (const controller of controllers.splice(0))
		controller.abort(jobStopReason("session"));
	for (const dispose of disposers.splice(0)) dispose();
});

function recordingHost() {
	const bus = createEventBus();
	const outcomes: JobOutcome[] = [];
	disposers.push(
		announceJobHost(bus, {
			start(): Job {
				const controller = new AbortController();
				controllers.push(controller);
				return {
					id: `j${controllers.length}`,
					signal: controller.signal,
					finish: (outcome) => outcomes.push(outcome),
					onDelivered: () => {},
					withdraw: () => false,
				};
			},
		}),
	);
	return { bus, outcomes };
}

const rollup = (state: ChecksRollup["state"]): ChecksRollup => ({
	state,
	checks: [],
});

function watch(
	bus: ReturnType<typeof createEventBus>,
	read: () => Promise<ChecksRollup | null>,
	key = "gh:shop/app#7",
) {
	return watchChecks({
		bus,
		key,
		label: "shop/app#7",
		read,
		render: (r) => `state ${r.state}`,
		pollMs: POLL_MS,
	});
}

describe("watching checks", () => {
	it("says the settled result once CI is done", async () => {
		const { bus, outcomes } = recordingHost();
		let state: ChecksRollup["state"] = "pending";
		watch(bus, async () => rollup(state));

		await quietFor(POLL_MS, 6);
		expect(outcomes).toHaveLength(0);
		state = "failing";
		await until(
			"the watch to say CI failed",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("have settled: failing");
		expect(outcomes[0]?.summary).toContain("state failing");
	});

	it("refuses a second watch on the same change until the first ends", async () => {
		const { bus, outcomes } = recordingHost();
		let state: ChecksRollup["state"] = "pending";
		const read = async () => rollup(state);
		watch(bus, read);

		expect(watch(bus, read)).toBe("already-watching");
		state = "passing";
		await until(
			"the first watch to end",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);
		expect(typeof watch(bus, async () => rollup("pending"))).toBe("object");
	});

	it("lets two hosted conversations each watch the same change", () => {
		const testHost = installTestHost();
		disposers.push(() => testHost.dispose());
		const read = async () => rollup("pending");
		const watchIn = (session: string) => {
			const { bus } = recordingHost();
			return watchChecks({
				bus,
				session,
				key: "gh:shop/app#7",
				label: "shop/app#7",
				read,
				render: (r) => `state ${r.state}`,
				pollMs: POLL_MS,
			});
		};

		expect(typeof watchIn("a")).toBe("object");
		expect(typeof watchIn("b")).toBe("object");
		expect(watchIn("a")).toBe("already-watching");
	});

	it("says so when there is no host to hold it", () => {
		expect(
			watch(createEventBus(), async () => rollup("pending"), "other"),
		).toBe("no-host");
	});

	it("rides out a failed look, but gives up on a run of them", async () => {
		const { bus, outcomes } = recordingHost();
		let looks = 0;
		watch(bus, async () => {
			looks += 1;
			throw new Error("rate limited");
		});

		await until(
			"the watch to give up on its failed looks",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(looks).toBe(MAX_FAILED_LOOKS);
		expect(outcomes[0]).toMatchObject({ failed: true });
		expect(outcomes[0]?.summary).toContain("rate limited");
	});

	it("says when checks were still pending at the end of the watch", async () => {
		const { bus, outcomes } = recordingHost();
		let clock = 0;
		watchChecks({
			bus,
			key: "gh:slow",
			label: "slow",
			read: async () => {
				clock += 1000;
				return rollup("pending");
			},
			render: () => "",
			pollMs: POLL_MS,
			watchMs: 3000,
			now: () => clock,
		});

		await until(
			"the watch to run out of time",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("still pending");
	});
});

/** What a node's receptors name the change these watches are of. */
const UNIT = "changes/github.com/shop/app/7";

/** A watch of a unit a stand-in watcher was asked for. */
interface Asked {
	readonly said: string;
	readonly heard: Heard;
	stopped: boolean;
}

/**
 * A session whose cell answers for a sense watcher: each watch asked
 * of it is kept for the case to tell, or refused with `refusal`.
 */
function sensing(bus: ReturnType<typeof createEventBus>, refusal?: string) {
	const asked: Asked[] = [];
	disposers.push(
		announceSenseWatcher(bus, () => ({
			watch(said, heard) {
				if (refusal !== undefined) return refusal;
				const one: Asked = { said, heard, stopped: false };
				asked.push(one);
				return () => {
					one.stopped = true;
				};
			},
			reads: () => false,
		})),
	);
	return asked;
}

/** A tray record telling of the change with `fields`. */
function told(fields: Record<string, readonly string[]>): Sensed {
	return {
		want: "sense@2026-12-05T14:00:00.000Z",
		state: "taken",
		seq: 3,
		told: [
			{
				unit: UNIT,
				at: "2026-12-05T14:01:00Z",
				changed: Object.keys(fields),
				fields,
			},
		],
		unread: 0,
	};
}

/** A clock no look here waits out: the fail-safe's and the half minute's. */
const NEVER_MS = 60 * 60_000;

describe("watching checks where the node senses the change", () => {
	/** Watch the change by its unit, counting the looks at its forge. */
	function sensed(
		bus: ReturnType<typeof createEventBus>,
		over: Partial<Parameters<typeof watchChecks>[0]> = {},
	) {
		const seen = { looks: 0, state: "pending" as ChecksRollup["state"] };
		const job = watchChecks({
			bus,
			key: "gh:shop/app#7",
			label: "shop/app#7",
			unit: UNIT,
			read: async () => {
				seen.looks += 1;
				return rollup(seen.state);
			},
			render: (r) => `state ${r.state}`,
			pollMs: POLL_MS,
			sensedMs: NEVER_MS,
			...over,
		});
		return { seen, job };
	}

	it("asks for word of the change and looks when the node has it, not on the half minute", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);

		expect(asked.map((one) => one.said)).toEqual([
			`${UNIT} on=checks,state,queue`,
		]);
		await quietFor(POLL_MS, 6);
		expect(seen.looks).toBe(0);
		seen.state = "failing";
		asked[0]?.heard.word(told({ checks: ["failing"], state: ["open"] }));
		await until(
			"the watch to say CI failed",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("have settled: failing");
		expect(seen.looks).toBe(1);
		expect(asked[0]?.stopped, "its sense is let go").toBe(true);
	});

	it("reads nothing of its forge for word that the checks still run", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);

		asked[0]?.heard.word(told({ checks: ["pending"], state: ["open"] }));
		await quietFor(POLL_MS, 4);

		expect([seen.looks, outcomes.length]).toEqual([0, 0]);
	});

	it.each([
		["the change merged", { checks: ["pending"], state: ["merged"] }],
		["its state wasn't told", { checks: ["pending"] }],
		[
			"its checks hold two words",
			{ checks: ["pending", "x"], state: ["open"] },
		],
		["its checks have none", { checks: ["none"], state: ["open"] }],
	])("looks at its forge for word that %s", async (_, fields) => {
		const { bus } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);

		asked[0]?.heard.word(told(fields));

		await until("the forge to be looked at", () => seen.looks === 1);
	});

	it("looks at its forge for word of a unit that isn't the change's, or was cut", async () => {
		const { bus } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);
		const running = told({ checks: ["pending"], state: ["open"] });
		const [one] = running.told;
		if (one === undefined) throw new Error("a record that tells nothing");

		asked[0]?.heard.word({ ...running, told: [{ ...one, unit: `${UNIT}0` }] });
		await until("the forge to be looked at", () => seen.looks === 1);
		asked[0]?.heard.word({ ...running, told: [{ ...one, cut: true }] });
		await until("the forge to be looked at again", () => seen.looks === 2);
	});

	it("looks once more where word came while a look was out", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const answers: ((state: ChecksRollup["state"]) => void)[] = [];
		sensed(bus, {
			read: () =>
				new Promise((answer) => {
					answers.push((state) => answer(rollup(state)));
				}),
		});
		const word = told({ checks: ["failing"], state: ["open"] });

		asked[0]?.heard.word(word);
		await until("the first look to be out", () => answers.length === 1);
		asked[0]?.heard.word(word);
		asked[0]?.heard.word(word);
		answers[0]?.("pending");
		await until("a second look to be out", () => answers.length === 2);
		answers[1]?.("passing");
		await until("the watch to settle", () => outcomes.length > 0);

		expect(outcomes[0]?.summary).toContain("have settled: passing");
		expect(answers).toHaveLength(2);
	});

	// The node tells a change's checks once as they settle. A read of
	// the forge that failed then, or ran a moment behind the node, waited
	// out the slow clock where it waited half a minute before.
	it("looks again on the half minute after word, where the look it began failed", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		let looks = 0;
		sensed(bus, {
			read: async () => {
				looks += 1;
				if (looks === 1) throw new Error("the forge answered nothing");
				return rollup(looks === 2 ? "pending" : "passing");
			},
		});

		asked[0]?.heard.word(told({ checks: ["passing"], state: ["open"] }));
		await until(
			"the watch to settle",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("have settled: passing");
		expect(looks).toBe(3);
	});

	it("goes back to its slow clock on word that the checks run again", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);

		asked[0]?.heard.word(told({ checks: ["failing"], state: ["open"] }));
		await until("the forge to be looked at", () => seen.looks >= 1);
		asked[0]?.heard.word(told({ checks: ["pending"], state: ["open"] }));
		const then = seen.looks;
		await quietFor(POLL_MS, 6);

		expect([seen.looks - then, outcomes.length]).toEqual([0, 0]);
	});

	it("still looks on a clock of its own, for word that never comes", async () => {
		const { bus, outcomes } = recordingHost();
		sensing(bus);
		const { seen } = sensed(bus, { sensedMs: POLL_MS, pollMs: NEVER_MS });

		seen.state = "passing";
		await until(
			"the watch to settle",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("have settled: passing");
	});

	it("goes back to the half minute once nothing tells of the change", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);

		asked[0]?.heard.lost("no node answers here");
		await until(
			"the forge to be looked at again and again",
			() => seen.looks >= 3,
		);
		seen.state = "passing";
		await until(
			"the watch to settle",
			() => outcomes.length > 0,
			ENDS_WITHIN_MS,
		);

		expect(outcomes[0]?.summary).toContain("have settled: passing");
		expect(asked[0]?.stopped, "a sense already lost is not let go again").toBe(
			false,
		);
	});

	it("looks every half minute where its sense is refused", async () => {
		const { bus } = recordingHost();
		sensing(bus, "a cell holds at most 16 senses");
		const { seen } = sensed(bus);

		await until(
			"the forge to be looked at again and again",
			() => seen.looks >= 3,
		);
	});

	it("asks for no word of a change its backend names no unit for", async () => {
		const { bus } = recordingHost();
		const asked = sensing(bus);
		const seen = { looks: 0 };
		watchChecks({
			bus,
			key: "gh:shop/app#7",
			label: "shop/app#7",
			read: async () => {
				seen.looks += 1;
				return rollup("pending");
			},
			render: () => "",
			pollMs: POLL_MS,
		});

		await until(
			"the forge to be looked at again and again",
			() => seen.looks >= 3,
		);
		expect(asked).toEqual([]);
	});

	it("lets its sense go when the watch is stopped", () => {
		const { bus } = recordingHost();
		const asked = sensing(bus);
		sensed(bus);

		controllers.at(-1)?.abort(jobStopReason("session"));

		expect(asked[0]?.stopped, "its sense is let go").toBe(true);
	});

	it("looks no more for word that comes once the watch has ended", async () => {
		const { bus, outcomes } = recordingHost();
		const asked = sensing(bus);
		const { seen } = sensed(bus);
		seen.state = "passing";
		const word = told({ checks: ["passing"], state: ["open"] });

		asked[0]?.heard.word(word);
		await until("the watch to settle", () => outcomes.length > 0);
		asked[0]?.heard.word(word);
		asked[0]?.heard.lost("the node tells no more of it");
		await quietFor(POLL_MS, 4);

		expect([seen.looks, outcomes.length]).toEqual([1, 1]);
	});
});
