/** Hosted away records and follow-up turns stay with their conversation. */
import { rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_MS } from "../../../extensions/away-workflow/carry-on.ts";
import awayWorkflow from "../../../extensions/away-workflow/index.ts";
import { keptWantsDir } from "../../../extensions/away-workflow/kept-wants.ts";
import { sessionEnv, withSession } from "../../../lib/core/session/index.ts";
import { typedDir } from "../../../lib/internal/away/evidence.ts";
import {
	type MachineWord,
	machineAwayPath,
	publishMachineWord,
	readMachineWord,
} from "../../../lib/internal/away/machine.ts";
import {
	decide,
	hold,
	onAwayChange,
	planProgress,
	setProgressSource,
	snapshot,
	stoppingFromOutside,
	takeStoppedFromOutside,
} from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import {
	forgetWants,
	onWants,
	type WantEvent,
} from "../../../lib/internal/session/wants.ts";
import { announceJobHost, type Job } from "../../../lib/jobs/index.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { installTestHost } from "../../support/session-host.ts";

const watches = vi.hoisted(
	() => new Set<(word: MachineWord | undefined) => void>(),
);
vi.mock("../../../lib/internal/away/machine.ts", async (original) => ({
	...(await original<typeof import("../../../lib/internal/away/machine.ts")>()),
	watchMachineWord: (listener: (word: MachineWord | undefined) => void) => {
		watches.add(listener);
		return () => watches.delete(listener);
	},
}));

let installed: ReturnType<typeof installTestHost>;
const cleanup: (() => unknown)[] = [];
beforeEach(() => {
	// A room's sessions start away; these sessions are at a desk.
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	installed = installTestHost();
	rmSync(machineAwayPath(), { force: true });
	rmSync(keptWantsDir(), { recursive: true, force: true });
	rmSync(typedDir(), { recursive: true, force: true });
});
afterEach(async () => {
	vi.unstubAllEnvs();
	for (const stop of cleanup.splice(0)) await stop();
	installed.dispose();
	watches.clear();
	vi.useRealTimers();
	rmSync(machineAwayPath(), { force: true });
});

function activate(id: string) {
	const pi = fakePi();
	const keys: ((data: string) => unknown)[] = [];
	const ctx = {
		cwd: `/${id}`,
		hasUI: false,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => id,
			getBranch: () =>
				pi.recorded.entries.map((entry) => ({ type: "custom", ...entry })),
		},
		ui: {
			notify: vi.fn(),
			onTerminalInput: (handler: (data: string) => unknown) => {
				keys.push(handler);
				return () => keys.splice(keys.indexOf(handler), 1);
			},
		},
	};
	const wants: WantEvent[] = [];
	cleanup.push(onWants(pi.events, (want) => wants.push(want)));
	const jobs: { summary?: string; withdrawn: boolean }[] = [];
	cleanup.push(
		announceJobHost(pi.events, {
			start: (): Job => {
				const job = {
					summary: undefined as string | undefined,
					withdrawn: false,
				};
				jobs.push(job);
				return {
					id: `j${jobs.length}`,
					signal: new AbortController().signal,
					finish: (outcome) => {
						job.summary = outcome.summary;
					},
					onDelivered: () => {},
					withdraw: () => {
						job.withdrawn = true;
						return true;
					},
				};
			},
		}),
	);
	withSession(id, () => awayWorkflow(pi));
	const fire = async (event: string, data: unknown = {}) => {
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			await withSession(id, () => handler(data, ctx));
		}
	};
	cleanup.push(() => fire("session_shutdown"));
	return {
		pi,
		ctx,
		wants,
		jobs,
		fire,
		/** A key pressed in its window, heard outside any conversation. */
		key: () => {
			for (const handler of [...keys]) handler("x");
		},
		/** Their words from the launcher, written now. */
		talk: () => pi.events.emit(PERSON_TALKED, { at: new Date().toISOString() }),
		async away(goal?: string) {
			const tool = pi.recorded.tools.find((tool) => tool.name === "away");
			if (!tool) throw new Error("away tool not registered");
			const params = goal === undefined ? { back: true } : { goal };
			await withSession(id, () =>
				tool.execute("t1", params, undefined, undefined, ctx as never),
			);
		},
		async runEnds(text: string) {
			await fire("agent_end", {
				messages: [
					{
						role: "assistant",
						stopReason: "stop",
						content: [
							{ type: "toolCall", id: "t1", name: "read", arguments: {} },
							{ type: "text", text },
						],
					},
				],
			});
			await fire("agent_settled");
		},
	};
}

/** Deliberately dispatch outside any conversation, as an external file event can. */
function followMachine() {
	for (const watch of watches) watch(readMachineWord());
}

describe("hosted away lifecycle", () => {
	it("shares standing without a viewer, never sharing goals, holds or decisions", async () => {
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");
		await a.away("A goal");
		expect(readMachineWord()?.away).toEqual({
			since: withSession("a", snapshot).since,
		});
		followMachine();
		expect(withSession("b", snapshot)).toEqual({
			since: withSession("a", snapshot).since,
			held: [],
			decided: [],
		});
		await b.away("B goal");
		followMachine();
		withSession("a", () => {
			hold({ guard: "guard", title: "A approval" });
			decide({ question: "A question", answer: "A answer", by: "model" });
		});
		expect(withSession("b", snapshot)).toMatchObject({
			goal: "B goal",
			held: [],
			decided: [],
		});
		expect(b.wants).toEqual([]);
		expect(a.wants.map((want) => want.said)).toEqual([
			"Holds a call for you: A approval",
		]);
		withSession("b", () => hold({ guard: "guard", title: "B approval" }));
		await a.fire("session_shutdown");
		await installed.host.close("a", "finished");
		expect(watches.size).toBe(1);
		withSession("b", () => hold({ guard: "guard", title: "B next approval" }));
		expect(withSession("b", snapshot).held.map((call) => call.title)).toEqual([
			"B approval",
			"B next approval",
		]);
		expect(b.pi.recorded.entries.at(-1)?.data).toMatchObject({
			goal: "B goal",
		});
	});

	it("keeps Done and send-back-to-work state local, and withdraws only A's jobs", async () => {
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");
		await a.away("A goal");
		followMachine();
		await b.away("B goal");
		await a.runEnds("Done: finished");
		await b.runEnds("More work remains");
		expect(a.jobs).toEqual([]);
		expect(b.jobs[0]?.summary).toContain("B goal");
		await a.runEnds("More A work");
		await a.fire("session_shutdown");
		await installed.host.close("a", "finished");
		expect(a.jobs[0]?.withdrawn, "A's shutdown withdraws A's nudge").toBe(true);
		expect(b.jobs[0]?.withdrawn, "A's shutdown leaves B's nudge pending").toBe(
			false,
		);
		await b.runEnds("Still working");
		expect(b.jobs).toHaveLength(2);
	});

	it("keeps a hosted typed return its own, publishes a hosted said return to every watcher, and accepts a plain pi return", async () => {
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");
		// Earlier than the typed return, matching a real absence.
		publishMachineWord({
			since: "2026-01-01T00:00:00.000Z",
			goal: "Plain pi goal",
		});
		followMachine();
		expect(withSession("a", snapshot).goal).toBeUndefined();
		await a.fire("input", { source: "interactive", text: "back" });
		expect(withSession("a", snapshot).since).toBeUndefined();
		expect(readMachineWord()?.away, "a typed line ends A alone").toBeDefined();
		followMachine();
		expect(
			withSession("a", snapshot).since,
			"A, back alone, stays back on hearing the same absence",
		).toBeUndefined();
		expect(withSession("b", snapshot).since).toBeDefined();
		await a.away();
		expect(readMachineWord()?.away).toBeUndefined();
		followMachine();
		expect(withSession("b", snapshot).since).toBeUndefined();
		publishMachineWord({ since: "2026-01-01T00:00:00.000Z" });
		followMachine();
		publishMachineWord(undefined);
		followMachine();
		expect(withSession("a", snapshot).since).toBeUndefined();
		expect(withSession("b", snapshot).since).toBeUndefined();
	});

	it("carries on without a viewer using only its own environment and question want", async () => {
		vi.useFakeTimers();
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");
		withSession("a", () => sessionEnv(a.ctx).set("PI_CARRY_ON", "off"));
		for (const id of ["a", "b"]) {
			withSession(id, () =>
				setProgressSource(() => ({ document: id, done: 0, total: 2 })),
			);
		}
		await a.runEnds("More work");
		await b.runEnds("Which option do you want?");
		expect(b.wants.map((want) => want.said)).toEqual([
			"Which option do you want?",
		]);
		expect(a.wants).toEqual([]);
		await vi.advanceTimersByTimeAsync(QUIET_MS);
		expect(a.jobs).toEqual([]);
		expect(b.jobs).toHaveLength(1);
		expect(b.jobs[0]?.summary).toContain("b");
	});

	it("marks a steer's stop on the conversation it names, with no ambient session", () => {
		const a = { sessionManager: { getSessionId: () => "a" } };
		// An inbox watch fires outside any withSession, as a host leaves it.
		stoppingFromOutside(a);
		expect(
			withSession("b", takeStoppedFromOutside),
			"a steer stopping A leaves B unmarked",
		).toBe(false);
		expect(
			withSession("a", takeStoppedFromOutside),
			"a steer stopping A marks A",
		).toBe(true);
	});

	it("isolates progress and outside-stop marks, including a captured listener disposer", async () => {
		const heardA = vi.fn();
		const heardB = vi.fn();
		const stopA = withSession("a", () => onAwayChange(heardA));
		withSession("b", () => {
			onAwayChange(heardB);
			setProgressSource(() => ({ document: "B plan", done: 1, total: 3 }));
		});
		withSession("a", () => {
			setProgressSource(() => ({ document: "A plan", done: 2, total: 4 }));
			stoppingFromOutside();
			hold({ guard: "g", title: "A hold" });
		});
		expect(heardA).toHaveBeenCalledOnce();
		expect(heardB).not.toHaveBeenCalled();
		expect(
			withSession("b", takeStoppedFromOutside),
			"A's outside stop does not mark B",
		).toBe(false);
		expect(
			withSession("a", takeStoppedFromOutside),
			"A takes its own outside stop",
		).toBe(true);
		stopA();
		await installed.host.close("a", "finished");
		expect(withSession("b", planProgress)?.document).toBe("B plan");
		withSession("b", () => hold({ guard: "g", title: "B hold" }));
		expect(heardB).toHaveBeenCalledOnce();
	});
});

describe("what a hosted reply needs its person for, when they aren't away", () => {
	const said = (wants: readonly WantEvent[]) =>
		wants.map((want) => [want.kind, want.said]);

	it("lists a reply marked as needing them and one that ends Blocked:", async () => {
		const a = activate("a");
		await a.fire("session_start");

		await a.runEnds("The plan is ready.\n\nNeeds you: say go to deploy.");
		await a.runEnds("Blocked: the token has to be yours");

		expect(said(a.wants)).toEqual([
			["question", "say go to deploy."],
			["blocked", "the token has to be yours"],
		]);
		expect(a.wants[0], "with the whole reply").toMatchObject({
			asked: "The plan is ready.\n\nNeeds you: say go to deploy.",
		});
	});

	it("takes both back at their words from the launcher", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Deploy tonight?");
		await a.runEnds("Blocked: the token has to be yours");

		a.talk();

		expect(said(a.wants).slice(2)).toEqual([
			["question", null],
			["blocked", null],
		]);
	});

	it("lists a reply that answered their line while no window showed it, until they look", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");

		await a.runEnds("The build is green.");
		expect(a.wants, "no line of theirs, so nothing to answer").toEqual([]);

		a.talk();
		await a.runEnds("Looked.\n\nThe build is green and the branch is pushed.");
		expect(said(a.wants)).toEqual([
			[
				"question",
				"Answered you: The build is green and the branch is pushed.",
			],
		]);
		await a.runEnds("And the checks pass.");
		expect(a.wants, "one reply answers a line").toHaveLength(1);

		a.key();
		expect(said(a.wants).at(-1), "read in its window").toEqual([
			"question",
			null,
		]);
	});

	it("lists nothing for an answer a window showed, or one that says nothing is left", async () => {
		installed.host.viewed = (id) => id === "a";
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");

		a.talk();
		await a.runEnds("The build is green.");
		b.talk();
		await b.runEnds("Done: the build is green.");

		expect(a.wants, "viewed").toEqual([]);
		expect(b.wants, "nothing left for them").toEqual([]);
	});

	it("leaves a real question standing when a key comes in its window", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Deploy tonight?");

		a.key();

		expect(said(a.wants)).toEqual([["question", "Deploy tonight?"]]);
	});

	it("says again, in the process a wake starts, what it asked before it parked", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Or should I save each as a draft for you to send?");
		expect(
			a.pi.recorded.entries,
			"nothing of it in the log, which a host shows as plain pi would",
		).toEqual([]);
		await a.fire("session_shutdown");
		// A fresh process holds none of the session's wants.
		withSession("a", () => forgetWants());

		const woken = activate("a");
		await woken.fire("session_start");

		expect(woken.wants).toEqual([
			expect.objectContaining({
				kind: "question",
				said: "Or should I save each as a draft for you to send?",
				since: (a.wants[0] as { since: string }).since,
			}),
		]);
		woken.talk();
		expect(said(woken.wants).at(-1), "answered since").toEqual([
			"question",
			null,
		]);
	});
});

// On 4 December the machine's word said Joel was away for 23 hours
// while he typed into session after session: each line brought back
// its own session and left the word standing.
describe("lines typed in two conversations while the machine says away", () => {
	it("end the absence on every session, the ones nobody typed in among them", async () => {
		const a = activate("a");
		const b = activate("b");
		const c = activate("c");
		for (const one of [a, b, c]) await one.fire("session_start");
		publishMachineWord({ since: "2026-01-01T00:00:00.000Z" });
		followMachine();

		await a.fire("input", { source: "interactive", text: "one answer" });
		await a.fire("input", { source: "interactive", text: "and another" });
		expect(
			readMachineWord()?.away,
			"one conversation's lines end it there alone",
		).toBeDefined();

		await b.fire("input", { source: "interactive", text: "morning" });

		expect(readMachineWord()?.away, "the machine's word").toBeUndefined();
		expect(readMachineWord()?.by).toContain(
			"typed in two sessions since leaving in session b",
		);
		expect(b.ctx.ui.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("ended on every session"),
			"info",
		);
		followMachine();
		expect(withSession("c", snapshot).since, "one nobody typed in").toBe(
			undefined,
		);
	});

	it("count no words from the launcher, which reach a session from anywhere", async () => {
		const a = activate("a");
		const b = activate("b");
		for (const one of [a, b]) await one.fire("session_start");
		publishMachineWord({ since: "2026-01-01T00:00:00.000Z" });
		followMachine();

		a.talk();
		await b.fire("input", { source: "interactive", text: "one answer" });

		expect(readMachineWord()?.away, "still away").toBeDefined();
		expect(withSession("a", snapshot).since, "a, never typed in").toBeDefined();
	});

	it("count nothing typed in an absence before this one", async () => {
		const a = activate("a");
		const b = activate("b");
		for (const one of [a, b]) await one.fire("session_start");
		publishMachineWord({ since: "2026-01-01T00:00:00.000Z" });
		followMachine();
		await a.fire("input", { source: "interactive", text: "one answer" });
		publishMachineWord({ since: "2026-01-02T00:00:00.000Z" });
		followMachine();

		await b.fire("input", { source: "interactive", text: "one answer" });

		expect(readMachineWord()?.away, "the new absence stands").toBeDefined();
	});
});
