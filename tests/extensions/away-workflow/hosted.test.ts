/**
 * Hosted away records and follow-up turns stay with their conversation.
 *
 * Long because every case here drives one stand-in host through the
 * same `activate` helper, wants, jobs and keys together, and a split
 * would copy that helper into each file it made.
 */
import {
	chmodSync,
	mkdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_MS } from "../../../extensions/away-workflow/carry-on.ts";
import awayWorkflow from "../../../extensions/away-workflow/index.ts";
import { WANTS_CARRY } from "../../../extensions/away-workflow/kept-wants.ts";
import { sessionEnv, withSession } from "../../../lib/core/session/index.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import {
	AT_DESK_FOR_MS,
	deskMark,
	PARTING_MS,
	typedDir,
} from "../../../lib/internal/away/evidence.ts";
import {
	type MachineWord,
	machineAwayPath,
	publishMachineWord,
	readMachineWord,
} from "../../../lib/internal/away/machine.ts";
import {
	decide,
	hereAloneFrom,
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
	KEPT_FOR_MS,
	keptWantsDir,
	readKept,
	writeKept,
} from "../../../lib/internal/session/kept-wants.ts";
import {
	type Carry,
	ROLLOVER_CARRY,
	ROLLOVER_RECORD,
} from "../../../lib/internal/session/rollover.ts";
import {
	forgetWants,
	onWants,
	type WantEvent,
} from "../../../lib/internal/session/wants.ts";
import { announceJobHost, type Job } from "../../../lib/jobs/index.ts";
import { FOCUS_IN, FOCUS_OUT } from "../../../lib/ui/terminal-reports.ts";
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

function activate(id: string, log: readonly unknown[] = []) {
	const pi = fakePi();
	const keys: ((data: string) => unknown)[] = [];
	const written = () => [
		...log,
		...pi.recorded.entries.map((entry) => ({ type: "custom", ...entry })),
	];
	const ctx = {
		cwd: `/${id}`,
		hasUI: false,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => id,
			getBranch: written,
			getEntries: written,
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
		/** How many listeners its window has for keys. */
		hearing: () => keys.length,
		/** A key pressed in its window, heard outside any conversation. */
		key: (data = "x") => {
			for (const handler of [...keys]) handler(data);
		},
		/** Their words from the launcher, written now or at `at`. */
		talk: (at = new Date()) =>
			pi.events.emit(PERSON_TALKED, { at: at.toISOString() }),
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

	it("tells each conversation of its own absence, whoever starts its run", async () => {
		// A host may begin a run outside any conversation's dispatch, so
		// whether they are away is read by the context the start is given.
		const gone = activate("gone");
		const here = activate("here");
		await gone.fire("session_start");
		await here.fire("session_start");
		await gone.away("A goal");
		const prompted = async (one: ReturnType<typeof activate>) => {
			const sections: Record<string, string> = {};
			const event = { messageType: "user", systemPromptOptions: { sections } };
			for (const handler of one.pi.recorded.handlers.get(
				"before_agent_start",
			) ?? []) {
				await handler(event, one.ctx);
			}
			return sections;
		};

		expect(await prompted(gone)).toEqual({
			"away-stands": expect.stringContaining("The user is away"),
		});
		expect(await prompted(here)).toEqual({});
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
		expect(said(a.wants).at(-1), "a later one stands in its place").toEqual([
			"question",
			"Answered you: And the checks pass.",
		]);
		expect(
			(a.wants.at(-1) as { since: string }).since,
			"listed since the first",
		).toBe((a.wants[0] as { since: string }).since);

		a.key();
		expect(said(a.wants).at(-1), "read in its window").toEqual([
			"question",
			null,
		]);
	});

	// A reply to a peer's line, closing on the mark, never saw their
	// line: the answer nobody read stays listed as it was.
	it("keeps an answer nobody saw through a later reply that ends Needs you: nothing", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		a.talk();
		await a.runEnds("The build is green.");

		await a.runEnds("Told the peer.\n\nNeeds you: nothing");

		expect(said(a.wants)).toEqual([
			["question", "Answered you: The build is green."],
		]);
		expect(readKept("a")?.map((kept) => kept.said)).toEqual([
			"Answered you: The build is green.",
		]);
	});

	it("lists an answer that closes on Needs you: nothing by the line above the mark", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");

		a.talk();
		await a.runEnds("Looked.\n\nThe build is green.\n\nNeeds you: nothing");

		expect(said(a.wants)).toEqual([
			["question", "Answered you: The build is green."],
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

	it("takes an answer as read by a key or focus arriving, not by focus leaving, and by none once it shut", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		a.talk();
		await a.runEnds("The build is green.");

		a.key(FOCUS_OUT);
		expect(a.wants, "focus leaving its window").toHaveLength(1);
		a.key("\x1b[<35;10;10M");
		expect(a.wants, "the pointer passing over it").toHaveLength(1);
		a.key(FOCUS_IN);
		expect(said(a.wants).at(-1), "focus arriving").toEqual(["question", null]);

		a.talk();
		await a.runEnds("And the checks pass.");
		await a.fire("session_shutdown");
		expect(a.hearing(), "no key is heard once it shut").toBe(0);
		expect(readKept("a"), "and it stands in its file").toMatchObject([
			{ kind: "question", answered: true },
		]);
	});

	it("ends an answer nobody saw once a window shows a later reply, or one says nothing is left", async () => {
		const seen = { a: false };
		installed.host.viewed = (id) => id === "a" && seen.a;
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");
		a.talk();
		await a.runEnds("The build is green.");
		b.talk();
		await b.runEnds("The build is green.");

		seen.a = true;
		await a.runEnds("And the checks pass.");
		await b.runEnds("Done: all of it is merged.");

		expect(said(a.wants).at(-1), "shown in a window").toEqual([
			"question",
			null,
		]);
		expect(said(b.wants).at(-1), "nothing left").toEqual(["question", null]);
	});

	it("lists nothing for a reply with no words, and says what a bare Blocked: can", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");

		a.talk();
		await a.runEnds("");
		await a.runEnds("Blocked:");

		expect(said(a.wants)).toEqual([
			["blocked", "Blocked, and it didn't say on what"],
		]);
	});

	it("keeps an answer nobody saw through a run that ends with no words, which answers no line", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");

		a.talk();
		await a.runEnds("");
		await a.runEnds("The build is green.");
		expect(said(a.wants), "the line waited for a reply with words").toEqual([
			["question", "Answered you: The build is green."],
		]);

		await a.runEnds("");
		expect(a.wants, "a wordless run after it").toHaveLength(1);
	});

	it("ends an answer nobody saw when the reply after it is blocked", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		a.talk();
		await a.runEnds("The build is green.");

		await a.runEnds("Blocked: the token has to be yours");

		expect(said(a.wants).slice(1)).toEqual([
			["question", null],
			["blocked", "the token has to be yours"],
		]);
	});

	it("leaves a question of its own standing when the reply after it answers words written before it", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		const before = new Date(Date.now() - 60_000);
		await a.runEnds("Deploy tonight?");

		a.talk(before);
		await a.runEnds("Looked at the logs, nothing new.");
		a.key();

		expect(said(a.wants)).toEqual([["question", "Deploy tonight?"]]);
		expect(readKept("a")).toMatchObject([{ said: "Deploy tonight?" }]);
		expect(readKept("a")?.[0]?.answered, "no answer in its place").toBe(
			undefined,
		);
	});

	// A host hands the words its launcher opened it with as rpc input.
	it("counts the words a host was opened with as their line, and no words a program wrote", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		const b = activate("b");
		await a.fire("session_start");
		await b.fire("session_start");

		await a.fire("input", { source: "rpc", text: "where are we at?" });
		await a.runEnds("Step 3 of 5, tests green.");
		await b.fire("input", {
			source: "rpc",
			text: automatedText("a quest spawned this session", "take the brief"),
		});
		await b.runEnds("Taken.");

		expect(said(a.wants)).toEqual([
			["question", "Answered you: Step 3 of 5, tests green."],
		]);
		expect(b.wants, "a program's words").toEqual([]);
	});

	it("takes a Blocked: back when a later reply ends otherwise, and keeps it when it is blocked still", async () => {
		const a = activate("a");
		await a.fire("session_start");

		await a.runEnds("Blocked: the token has to be yours");
		await a.runEnds("Blocked: the token has to be yours, still");
		await a.runEnds("Noted, and told the peer that asked.");
		expect(said(a.wants), "never ended by a reply that says no ending").toEqual(
			[
				["blocked", "the token has to be yours"],
				["blocked", "the token has to be yours, still"],
			],
		);
		await a.runEnds("Done: deployed, with the token a peer lent.");

		expect(said(a.wants).at(-1)).toEqual(["blocked", null]);
		expect(readKept("a"), "and in its file").toEqual([]);
	});

	it("takes a run they stopped as the answer to their line", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");

		a.talk();
		await a.fire("agent_settled", { aborted: true });
		await a.runEnds("The build is green.");

		expect(a.wants, "a later reply answers no line of theirs").toEqual([]);
	});

	it("removes, as a session starts, the file of one that last wrote thirty days ago", async () => {
		writeKept("long-gone", [
			{ kind: "question", said: "Deploy?", since: "2026-10-01T00:00:00.000Z" },
		]);
		const then = (Date.now() - KEPT_FOR_MS) / 1000;
		utimesSync(join(keptWantsDir(), "long-gone.json"), then, then);
		const a = activate("a");

		await a.fire("session_start");

		expect(readKept("long-gone")).toBeUndefined();
	});

	it("leaves standing what their words were written before", async () => {
		const a = activate("a");
		await a.fire("session_start");
		const before = new Date(Date.now() - 60_000);
		await a.runEnds("Deploy tonight?");

		a.talk(before);
		expect(a.wants, "words from before it asked").toHaveLength(1);

		a.talk(new Date(Date.now() + 1_000));
		expect(said(a.wants).at(-1)).toEqual(["question", null]);

		await a.runEnds("Blocked: the token has to be yours");
		const blocked = a.wants.length;
		a.talk(before);
		expect(a.wants, "nor a Blocked: said after them").toHaveLength(blocked);
		a.talk(new Date(Date.now() + 1_000));
		expect(said(a.wants).at(-1)).toEqual(["blocked", null]);
	});

	it("takes a run their absence judges as the answer to their line", async () => {
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		a.talk();
		await a.away("overnight");
		await a.runEnds("Waiting: the build, about ten minutes.");
		publishMachineWord(undefined, new Date(Date.now() + 1_000));
		followMachine();
		expect(withSession("a", snapshot).since, "back").toBeUndefined();
		const heard = a.wants.length;

		await a.runEnds("The build is green.");

		expect(
			a.wants.slice(heard),
			"a later reply answers no line of theirs",
		).toEqual([]);
	});

	it("keeps a Blocked: through a reload, in the copy it loads", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Blocked: the token has to be yours");
		const kept = readKept("a");

		await a.fire("session_shutdown", { reason: "reload" });
		const again = activate("a");
		await again.fire("session_start", { reason: "reload" });

		expect(
			said([...a.wants, ...again.wants]).every(([, line]) => line !== null),
			"a reload never ends it",
		).toBe(true);
		expect(
			new Set(
				[...a.wants, ...again.wants].map(
					(want) => (want as { since?: string }).since,
				),
			).size,
			"nor dates it anew",
		).toBe(1);
		expect(readKept("a"), "and its file is as it was").toEqual(kept);
	});

	it("says again, in the process a wake starts, a Blocked: it rested on", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Blocked: the token has to be yours");
		await a.fire("session_shutdown");
		withSession("a", () => forgetWants());

		const woken = activate("a");
		await woken.fire("session_start");

		expect(said(woken.wants)).toEqual([
			["blocked", "the token has to be yours"],
		]);
	});

	it("hands a roll what stands, and says it again in the session that starts on the fresh log", async () => {
		const a = activate("a");
		await a.fire("session_start");
		await a.runEnds("Deploy tonight?");
		const carry: Carry = { carried: {} };
		a.pi.events.emit(ROLLOVER_CARRY, carry);
		expect(carry.carried[WANTS_CARRY]).toMatchObject([
			{ kind: "question", said: "Deploy tonight?" },
		]);

		const fresh = activate("fresh", [
			{
				type: "custom",
				customType: ROLLOVER_RECORD,
				data: {
					parentSession: "/no/such/log.jsonl",
					parentLeaf: "leaf",
					dropped: 0,
					carried: carry.carried,
				},
			},
		]);
		await fresh.fire("session_start");

		expect(said(fresh.wants)).toEqual([["question", "Deploy tonight?"]]);
		expect(readKept("fresh"), "kept under its new name").toMatchObject([
			{ kind: "question" },
		]);
	});

	it("tells a carry-on of no question when all that stands is an answer nobody saw", async () => {
		vi.useFakeTimers();
		installed.host.viewed = () => false;
		const a = activate("a");
		await a.fire("session_start");
		withSession("a", () =>
			setProgressSource(() => ({ document: "a", done: 0, total: 2 })),
		);
		a.talk();

		await a.runEnds("Took item 3; two are left.");
		await vi.advanceTimersByTimeAsync(QUIET_MS);

		expect(said(a.wants)).toEqual([
			["question", "Answered you: Took item 3; two are left."],
		]);
		expect(a.jobs[0]?.summary, "the plain carry-on").not.toContain(
			"Your question stands",
		);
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
	const SINCE = "2026-01-01T00:00:00.000Z";
	/** Move the clock on from now; it stands still between moves. */
	const later = (ms: number) => {
		const now = Date.now();
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(now + ms);
	};
	/** Mark someone at the desk, as the desktop does on a key or touch. */
	const atTheDesk = () => {
		const mark = deskMark() ?? "";
		mkdirSync(join(mark, ".."), { recursive: true });
		writeFileSync(mark, "");
		utimesSync(mark, Date.now() / 1000, Date.now() / 1000);
	};
	/** Four conversations, their person gone long enough to have left. */
	const left = async () => {
		const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => activate(id));
		if (!a || !b || !c || !d) throw new Error("four were asked for");
		for (const one of [a, b, c, d]) await one.fire("session_start");
		publishMachineWord({ since: SINCE });
		followMachine();
		later(PARTING_MS);
		return { a, b, c, d };
	};
	const type = (one: ReturnType<typeof activate>, text: string) =>
		one.fire("input", { source: "interactive", text });
	afterEach(() => {
		rmSync(deskMark() ?? "", { force: true });
		chmodSync(join(typedDir(), ".."), 0o755);
	});

	it("end the absence on every session once they span ten minutes at the desk", async () => {
		const { a, b, c } = await left();
		atTheDesk();
		await type(a, "one answer");
		await type(b, "and one to another");
		expect(
			readMachineWord()?.away,
			"two answers in a minute are no sitting",
		).toBeDefined();

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(c, "morning");

		expect(readMachineWord()?.away, "the machine's word").toBeUndefined();
		expect(readMachineWord()?.by).toContain(
			"typed at the desk over ten minutes in session c",
		);
		expect(withSession("c", snapshot).since, "the one typed in").toBe(
			undefined,
		);
		expect(c.ctx.ui.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("ended on every session"),
			"info",
		);
		followMachine();
		expect(withSession("d", snapshot).since, "one nobody typed in").toBe(
			undefined,
		);
	});

	it("end it nowhere else with nobody at the desk, however many they are typed in", async () => {
		const { a, b } = await left();
		await type(a, "an answer from bed");

		later(AT_DESK_FOR_MS);
		await type(b, "and one to another");

		expect(readMachineWord()?.away, "still away").toBeDefined();
		expect(withSession("b", snapshot).since, "b, typed in").toBeUndefined();
	});

	it("count no words from the launcher, which reach a session from anywhere", async () => {
		const { a, b } = await left();
		atTheDesk();
		a.talk();

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(b, "one answer");

		expect(readMachineWord()?.away, "still away").toBeDefined();
		expect(withSession("a", snapshot).since, "a, never typed in").toBeDefined();
	});

	it("count nothing typed in an absence before this one", async () => {
		const { a, b } = await left();
		atTheDesk();
		await type(a, "one answer");
		publishMachineWord({ since: "2026-01-02T00:00:00.000Z" });
		followMachine();

		later(PARTING_MS);
		atTheDesk();
		await type(b, "one answer");

		expect(readMachineWord()?.away, "the new absence stands").toBeDefined();
	});

	// Marked back alone, or the word still standing sends it away again
	// the next time it is read.
	// Root writes into a folder whatever its mode says.
	it.skipIf(process.getuid?.() === 0)(
		"bring back the one typed in alone where the others can't be told",
		async () => {
			const { a, b } = await left();
			atTheDesk();
			await type(a, "one answer");
			later(AT_DESK_FOR_MS);
			atTheDesk();
			chmodSync(join(typedDir(), ".."), 0o555);

			await type(b, "morning");

			expect(readMachineWord()?.away, "the word nothing could write").toEqual({
				since: SINCE,
			});
			expect(withSession("b", hereAloneFrom), "b is marked back alone").toBe(
				SINCE,
			);
			expect(b.pi.recorded.sent.at(-1)?.content).toContain(
				"away mode has ended here",
			);
			expect(b.ctx.ui.notify).toHaveBeenLastCalledWith(
				expect.stringContaining("ended in this session"),
				"info",
			);
			followMachine();
			expect(
				withSession("b", snapshot).since,
				"and the standing word leaves it back",
			).toBeUndefined();
		},
	);
});
