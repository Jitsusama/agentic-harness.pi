import { describe, expect, it, vi } from "vitest";
import {
	agentCommand,
	folderFor,
	heldWords,
	isThisMachine,
	joinLine,
	machineFor,
	type PlaceOnNode,
	type ShareQuest,
	type StartOnNode,
	shareThrough,
	spawnHeld,
	startNames,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import { STAGE_VARIABLE } from "../../../../lib/internal/fence/fence-stage.ts";
import type { NodeStart } from "../../../../lib/mesh/node.ts";
import type { Need } from "../../../../lib/mesh/placement.ts";
import { fakeDriver } from "../../../lib/terminal/fakes.ts";

// This machine is never equilibrius, the machine each spawn is sent to,
// even on the work Mac, whose name it is.
vi.mock("node:os", async (actual) => ({
	...(await actual<typeof import("node:os")>()),
	hostname: () => "optimus",
}));

// The configured path points at a binary that exists on any POSIX
// machine, and the test process's own ancestry would contradict the
// fake's variables.
const opening = {
	platform: "linux",
	ancestry: false,
	settings: { drivers: { kitty: { path: "/bin/sh" } } },
	env: { KITTY_PANE: "1" },
} as const;

/** Sharing that always works, so no test reaches mycelium. */
const shares: ShareQuest = async () => ({ ok: true });

/** A node that answers each start with `answer`, keeping what it was asked. */
function node(answer: Awaited<ReturnType<StartOnNode>>) {
	const asked: NodeStart[] = [];
	const start: StartOnNode = async (one) => {
		asked.push(one);
		return answer;
	};
	return { asked, start };
}

const equilibrius = {
	ok: true,
	started: {
		machine: "equilibrius",
		held: "c97b4852",
		folder: "/Users/joel/src/core.nix",
		attach: [
			"ssh",
			"-t",
			"--",
			"equilibrius",
			"mycelium",
			"attach",
			"c97b4852",
		],
	},
} as const;

function asked(kitty: ReturnType<typeof fakeDriver>, dryRun = false) {
	return {
		machine: "equilibrius",
		needs: [],
		command: "pi",
		cwd: "/home/joel/src/core.nix",
		home: "/home/joel",
		questId: "QEST-20261013-4UHC5Q",
		layout: "tab",
		options: { ...opening, drivers: [kitty], dryRun },
	} as const;
}

describe("the folder a start names", () => {
	it("names a folder under home by its place within home on another machine", () => {
		expect(folderFor("/home/joel/src/core.nix", "/home/joel", false)).toBe(
			"src/core.nix",
		);
	});

	it("names nothing for a folder outside home, or home itself, on another machine", () => {
		expect(folderFor("/tmp/scratch", "/home/joel", false)).toBeUndefined();
		expect(folderFor("/home/joel", "/home/joel", false)).toBeUndefined();
		expect(folderFor("/home/joelle", "/home/joel", false)).toBeUndefined();
	});

	it("names this machine's own folder as it is", () => {
		expect(folderFor("/tmp/scratch", "/home/joel", true)).toBe("/tmp/scratch");
	});
});

describe("the command a spawn starts", () => {
	const agents = async () => new Map([["optimus", "pi-claude"]]);

	it("is the agent a machine's realm declares, fresh or resuming", async () => {
		// Joel's personal realm on optimus starts pi-claude, off the work mesh.
		expect(await agentCommand("pi", "optimus", agents)).toBe("pi-claude");
		expect(await agentCommand("pi --session s1", "optimus", agents)).toBe(
			"pi-claude --session s1",
		);
	});

	it("stays pi where nothing is declared, or no node answers", async () => {
		expect(await agentCommand("pi", "penelope", agents)).toBe("pi");
		expect(await agentCommand("pi", "optimus", async () => undefined)).toBe(
			"pi",
		);
		const plain = async () => new Map([["optimus", "pi"]]);
		expect(await agentCommand("pi", "optimus", plain)).toBe("pi");
	});

	it("leaves a command the call named alone", async () => {
		expect(await agentCommand("nvim", "optimus", agents)).toBe("nvim");
		expect(await agentCommand("pip install", "optimus", agents)).toBe(
			"pip install",
		);
	});
});

describe("the words a held spawn uses", () => {
	it("runs the command through sh with the quest to load in its environment", () => {
		expect(heldWords("pi --session 019a", "QEST-1")).toEqual([
			"env",
			"QUEST_WORKFLOW_AUTOLOAD_ID=QEST-1",
			"sh",
			"-c",
			"pi --session 019a",
		]);
	});

	it("names the sandbox a declared fence runs its commands in, and none otherwise", () => {
		expect(
			heldWords("pi", "QEST-1", undefined, undefined, "fence"),
			"a declared fence sets PI_SANDBOX and the mark that keeps it",
		).toEqual([
			"env",
			"QUEST_WORKFLOW_AUTOLOAD_ID=QEST-1",
			"PI_SANDBOX=fence",
			"PI_FENCE_DECLARED=1",
			"sh",
			"-c",
			"pi",
		]);
		expect(
			heldWords("pi", "QEST-1").join(" "),
			"no sandbox sets nothing",
		).not.toContain("PI_SANDBOX");
	});

	// Council 000144, D: a start held here is the stage's to fence.
	it("names the stage's token for a spawn it listed, and none otherwise", () => {
		expect(
			heldWords("pi", "QEST-1", undefined, undefined, undefined, "tok"),
		).toContain(`${STAGE_VARIABLE}=tok`);
		expect(heldWords("pi", "QEST-1").join(" ")).not.toContain(STAGE_VARIABLE);
	});

	it("quotes each attach word so the shell runs them as given", () => {
		expect(joinLine(["ssh", "-t", "it's here"])).toBe(
			"'ssh' '-t' 'it'\\''s here'",
		);
	});

	it("knows this machine by its short name, as its node names it", () => {
		expect(
			isThisMachine("optimus", "optimus.local"),
			"a node named by its short name is this machine",
		).toBe(true);
		expect(
			isThisMachine("equilibrius", "optimus"),
			"another machine's name is not this one",
		).toBe(false);
	});
});

describe("spawning on a machine", () => {
	it("starts the session held there and opens no window here", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = node(equilibrius);
		const outcome = await spawnHeld(asked(kitty), start, shares);
		expect(starts).toEqual([
			{
				machine: "equilibrius",
				needs: [],
				folder: "src/core.nix",
				command: heldWords("pi", "QEST-20261013-4UHC5Q"),
				once: expect.stringMatching(/^\S{1,64}$/),
			},
		]);
		expect(kitty.calls.spawned, "no window opened").toEqual([]);
		expect(kitty.calls.typed).toEqual([]);
		expect(outcome.ok && outcome.message).toContain(
			"Started a held session on equilibrius (equilibrius holds it as c97b4852, begun in /Users/joel/src/core.nix)",
		);
		expect(outcome.ok && outcome.details).toMatchObject({
			machine: "equilibrius",
			held: "c97b4852",
		});
	});

	// Council 000053, E: it runs, so a window that fails is no refusal,
	// which would invite a second spawn of it.
	it("answers a start held here as started when its window fails to open", async () => {
		const kitty = fakeDriver("kitty", { failSpawn: true });
		const { start } = node({
			ok: true,
			started: { ...equilibrius.started, machine: "optimus" },
		});
		const outcome = await spawnHeld(
			{ ...asked(kitty), machine: "optimus" },
			start,
			shares,
		);
		expect(outcome.ok, "it started, window or not").toBe(true);
		expect(outcome.ok && outcome.message).toContain("its window didn't open");
		expect(outcome.ok && outcome.details).toMatchObject({
			windowOpened: false,
			held: "c97b4852",
		});
	});

	it("hands the stage's token to a start held here, and never to another machine's", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = node({
			ok: true,
			started: { ...equilibrius.started, machine: "optimus" },
		});
		await spawnHeld(
			{ ...asked(kitty), machine: "optimus", stage: "tok" },
			start,
			shares,
		);
		await spawnHeld({ ...asked(kitty), stage: "tok" }, start, shares);
		expect(starts[0]?.command, "held here").toContain(`${STAGE_VARIABLE}=tok`);
		expect(starts[1]?.command.join(" "), "held elsewhere").not.toContain(
			STAGE_VARIABLE,
		);
	});

	it("tells the node the fence it declares, and starts it in that sandbox", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = node(equilibrius);
		const fence = { kind: "fence", from: "quest" } as const;
		const outcome = await spawnHeld(
			{ ...asked(kitty), fence, sandbox: "fence" },
			start,
			shares,
		);
		expect(starts[0]?.fence, "the start declares the fence").toEqual(fence);
		expect(starts[0]?.command, "its commands run fenced").toContain(
			"PI_SANDBOX=fence",
		);
		expect(
			outcome.ok && outcome.details,
			"the details say the fence",
		).toMatchObject({ fence });
	});

	it("asks the node nothing and opens nothing on a dry run, saying what it would do", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = node(equilibrius);
		const outcome = await spawnHeld(asked(kitty, true), start, shares);
		expect(starts).toEqual([]);
		expect(kitty.calls.spawned).toEqual([]);
		expect(outcome).toMatchObject({ ok: true, planned: true });
		expect(outcome.ok && outcome.message).toContain(
			"ask equilibrius's mycelium node to start a held session in src/core.nix, running: pi",
		);
	});

	it("says the node's reason and opens nothing when nothing starts", async () => {
		const kitty = fakeDriver("kitty");
		const { start } = node({
			ok: false,
			reason: "no link reaches equilibrius now",
			nothingStarted: true,
		});
		const outcome = await spawnHeld(asked(kitty), start, shares);
		expect(outcome, "the node's ruling, which no window overrules").toEqual({
			ok: false,
			refusal:
				"Nothing was started on equilibrius: no link reaches equilibrius now.",
		});
		expect(kitty.calls.spawned).toEqual([]);
	});

	it("names what the node chose the machine for, and starts with those needs", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = node(equilibrius);
		const home: Need = { kind: "reach", value: "home" };
		const outcome = await spawnHeld(
			{ ...asked(kitty), needs: [home] },
			start,
			shares,
		);
		expect(starts[0]?.needs).toEqual([home]);
		expect(outcome.ok && outcome.message).toContain(
			"The node chose equilibrius for reach=home. Started a held session",
		);
	});
});

// KP0L6A (19 Nov): a start the node answered after 45 s still landed, and
// the agent's retry started a second session.
describe("a start asked again after the node answered nothing", () => {
	const silent = {
		ok: false,
		reason: "the node took the ask and answered nothing within 120 s",
		mayLand: true,
	} as const;

	/** A node answering each start in turn with `answers`, keeping each. */
	function answering(...answers: Awaited<ReturnType<StartOnNode>>[]) {
		const asked: NodeStart[] = [];
		const start: StartOnNode = async (one) => {
			asked.push(one);
			return answers.shift() ?? equilibrius;
		};
		return { asked, start };
	}

	it("asks again under the name of the start that may still land, and says so", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const { asked: starts, start } = answering(silent, equilibrius);
		const first = await spawnHeld(
			{ ...asked(kitty), firstWords: "01JFIRST" },
			start,
			shares,
			names,
		);
		expect(first.ok || first.refusal).toContain(
			"It may still start there, so look for it there before spawning it again.",
		);
		expect(first, "so no other way round is offered").toMatchObject({
			mayStillStart: true,
		});
		const again = await spawnHeld(
			{ ...asked(kitty), firstWords: "01JAGAIN" },
			start,
			shares,
			names,
		);
		expect(again.ok, "asked again, it is the start that landed").toBe(true);
		expect(starts[0]?.once).toMatch(/^\S{1,64}$/);
		expect(starts[1]?.once).toBe(starts[0]?.once);
	});

	// Council 000052, A: an id minted on each ask made each start unlike the
	// last, so a re-ask went under a new name and could start a second pi.
	// Council 000123, A, and 000157, A and B: asked again, a start naming
	// its session would put a second pi on its log through an older node,
	// named or not, so it isn't asked again while it may land.
	it("never asks again a start naming its session while it may still land", async () => {
		const kitty = fakeDriver("kitty");
		let clock = 0;
		const names = startNames(() => clock);
		const { asked: starts, start } = answering(silent, equilibrius);
		const naming = {
			namesSession: (id: string) => `pi --session-id ${id}`,
		};
		const first = await spawnHeld(
			{ ...asked(kitty), ...naming },
			start,
			shares,
			names,
		);
		const once = starts[0]?.once ?? "";
		expect(first.ok || first.refusal).toContain(`as session ${once}`);
		clock += 60_000;
		const again = await spawnHeld(
			{ ...asked(kitty), ...naming },
			start,
			shares,
			names,
		);
		expect(starts, "the node isn't asked again").toHaveLength(1);
		expect(again.ok || again.refusal).toContain("isn't asked again");
		expect(again.ok ? undefined : again.mayStillStart).toBe(true);

		// Within its ten minutes it stays refused, and a refusal neither
		// drops the name nor restarts its time.
		clock = 5 * 60_000;
		const still = await spawnHeld(
			{ ...asked(kitty), ...naming },
			start,
			shares,
			names,
		);
		expect(starts, "the node isn't asked a third time").toHaveLength(1);
		expect(still.ok || still.refusal).toContain(`as session ${once}`);

		clock = 10 * 60_000;
		const afresh = await spawnHeld(
			{ ...asked(kitty), ...naming },
			start,
			shares,
			names,
		);
		const fresh = starts[1]?.once ?? "";
		expect(fresh, "past its time, under a name of its own").not.toBe(once);
		expect(starts[1]?.command.at(-1)).toBe(`pi --session-id ${fresh}`);
		expect(afresh).toMatchObject({
			ok: true,
			named: { sessionId: fresh, command: `pi --session-id ${fresh}` },
		});
	});

	it("never asks again a caller's own resume while it may still land", async () => {
		const kitty = fakeDriver("kitty");
		let clock = 0;
		const names = startNames(() => clock);
		const { asked: starts, start } = answering(silent, equilibrius);
		const resuming = { command: "pi --session ours", resumes: "ours" };
		const first = await spawnHeld(
			{ ...asked(kitty), ...resuming },
			start,
			shares,
			names,
		);
		expect(first.ok || first.refusal).toContain("as session ours");
		clock += 60_000;
		const again = await spawnHeld(
			{ ...asked(kitty), ...resuming },
			start,
			shares,
			names,
		);
		expect(starts, "the node isn't asked again").toHaveLength(1);
		expect(again.ok || again.refusal).toContain(
			"as session ours, so it isn't asked again",
		);
	});

	it("names no session for a command that keeps its own", async () => {
		const kitty = fakeDriver("kitty");
		const { asked: starts, start } = answering(equilibrius);

		const done = await spawnHeld(
			{ ...asked(kitty), namesSession: () => "pi" },
			start,
			shares,
			startNames(),
		);

		expect(starts[0]?.command.at(-1)).toBe("pi");
		expect(done.ok && done.named, "no session claimed").toBeUndefined();
	});

	// A newer node may have started it and said so in words this harness
	// can't read, so it may land as a silent start may.
	it("asks again under the name of a start answered in words it can't read", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const { asked: starts, start } = answering(
			{ ok: false, reason: "the node answered what this harness can't read" },
			equilibrius,
		);
		const first = await spawnHeld(asked(kitty), start, shares, names);
		expect(first.ok || first.refusal).toContain(
			"No answer this harness can read came from equilibrius's start",
		);
		await spawnHeld(asked(kitty), start, shares, names);
		expect(starts[1]?.once).toBe(starts[0]?.once);
	});

	// Council 000017, A: a node that knows no start names may refuse the
	// re-ask without knowing the earlier start, which may still land.
	it("keeps the name of a start that may still land past a node's refusal of the re-ask", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const refused = {
			ok: false,
			reason: "no seat is free",
			nothingStarted: true,
		} as const;
		const { asked: starts, start } = answering(silent, refused, equilibrius);
		await spawnHeld(asked(kitty), start, shares, names);
		const again = await spawnHeld(asked(kitty), start, shares, names);
		expect(again, "no other way round is offered").toMatchObject({
			ok: false,
			mayStillStart: true,
		});
		expect(again, "nor a window in its place").not.toHaveProperty(
			"noNodeAsked",
		);
		expect(again.ok || again.refusal).toContain(
			"equilibrius's node started nothing for this ask: no seat is free. An earlier start under the same name may still land there",
		);
		await spawnHeld(asked(kitty), start, shares, names);
		expect(starts[2]?.once, "the next ask keeps the name").toBe(
			starts[0]?.once,
		);
	});

	// Council 000017, B: the stage's token is new each spawn, as the first
	// words' is, so a staged start asked again is still the same start.
	it("asks a staged start again under the name of the one that may still land", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const { asked: starts, start } = answering(silent, equilibrius);
		const here = { ...asked(kitty), machine: "optimus" };
		await spawnHeld({ ...here, stage: "tok-1" }, start, shares, names);
		await spawnHeld({ ...here, stage: "tok-2" }, start, shares, names);
		expect(starts[1]?.command, "each carries its own token").toContain(
			`${STAGE_VARIABLE}=tok-2`,
		);
		expect(starts[1]?.once).toBe(starts[0]?.once);
	});

	// Only where no node was there to ask, under a name no earlier start
	// may land as, may a window here stand in for the start.
	it("lets a window stand in only where no node was reached and no earlier start may land", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const unreached = {
			ok: false,
			reason: "no mycelium node answered at work.sock",
			nothingStarted: true,
			unreached: true,
		} as const;
		const { asked: starts, start } = answering(
			unreached,
			silent,
			unreached,
			unreached,
		);
		const fresh = await spawnHeld(asked(kitty), start, shares, names);
		expect(fresh, "a fresh start no node heard").toMatchObject({
			ok: false,
			noNodeAsked: true,
		});
		await spawnHeld(asked(kitty), start, shares, names);
		const again = await spawnHeld(asked(kitty), start, shares, names);
		expect(again.ok, "asked again after a silent start").toBe(false);
		expect(again, "whose first may still land").not.toHaveProperty(
			"noNodeAsked",
		);
		// Council 000144, A: nor is any other way of starting it offered.
		expect(again, "so no other way round is offered").toMatchObject({
			mayStillStart: true,
		});
		expect(again.ok || again.refusal).toContain(
			"An earlier start under the same name may still land there",
		);
		// Council 000024, A: an ask no node heard says nothing of the
		// silent start, so the one after still goes under its name.
		const third = await spawnHeld(asked(kitty), start, shares, names);
		expect(third, "nor after a second unheard ask").not.toHaveProperty(
			"noNodeAsked",
		);
		expect(starts[3]?.once).toBe(starts[1]?.once);
	});

	// Council 000053, E: a name kept past unheard asks keeps only its
	// first time, so it never refuses a fresh start for ever.
	it("lets a kept name go ten minutes after the silent start it was kept for", async () => {
		const kitty = fakeDriver("kitty");
		let now = 0;
		const names = startNames(() => now);
		const unreached = {
			ok: false,
			reason: "no mycelium node answered at work.sock",
			nothingStarted: true,
			unreached: true,
		} as const;
		const { asked: starts, start } = answering(silent, unreached, unreached);
		await spawnHeld(asked(kitty), start, shares, names);
		now = 9 * 60_000;
		const kept = await spawnHeld(asked(kitty), start, shares, names);
		expect(kept, "still within the silent start's time").not.toHaveProperty(
			"noNodeAsked",
		);
		now = 10 * 60_000;
		const fresh = await spawnHeld(asked(kitty), start, shares, names);
		expect(fresh, "once its time is up").toMatchObject({
			ok: false,
			noNodeAsked: true,
		});
		expect(starts[1]?.once).toBe(starts[0]?.once);
		expect(starts[2]?.once).not.toBe(starts[0]?.once);
	});

	it("names each start afresh once the node answered the one before", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const { asked: starts, start } = answering(
			{
				ok: false,
				reason: "no link reaches equilibrius now",
				nothingStarted: true,
			},
			equilibrius,
			equilibrius,
		);
		for (let one = 0; one < 3; one++) {
			await spawnHeld(asked(kitty), start, shares, names);
		}
		const once = new Set(starts.map((one) => one.once));
		expect(once.size, "a start answered, even refused, is never joined").toBe(
			3,
		);
	});

	it("names afresh a start of something else, or one asked ten minutes on", async () => {
		const kitty = fakeDriver("kitty");
		let now = 0;
		const names = startNames(() => now);
		const { asked: starts, start } = answering(silent, silent, silent);
		await spawnHeld(asked(kitty), start, shares, names);
		await spawnHeld(
			{ ...asked(kitty), command: "pi --model other" },
			start,
			shares,
			names,
		);
		await spawnHeld(
			{ ...asked(kitty), machine: "penelope" },
			start,
			shares,
			names,
		);
		await spawnHeld(
			{ ...asked(kitty), cwd: "/home/joel/src/other" },
			start,
			shares,
			names,
		);
		now = 10 * 60_000;
		await spawnHeld(asked(kitty), start, shares, names);
		const once = new Set(starts.map((one) => one.once));
		expect(once.size, "each a start of its own").toBe(5);
	});

	it("names afresh a start just like one still being asked", async () => {
		const kitty = fakeDriver("kitty");
		const names = startNames();
		const asked1: NodeStart[] = [];
		let answer: (() => void) | undefined;
		const start: StartOnNode = async (one) => {
			asked1.push(one);
			if (asked1.length === 1) {
				await new Promise<void>((answered) => {
					answer = answered;
				});
			}
			return equilibrius;
		};
		const first = spawnHeld(asked(kitty), start, shares, names);
		await spawnHeld(asked(kitty), start, shares, names);
		answer?.();
		await first;
		expect(asked1).toHaveLength(2);
		expect(asked1[1]?.once, "two spawns at once are two starts").not.toBe(
			asked1[0]?.once,
		);
	});
});

describe("the machine a spawn starts on", () => {
	/** A node placing everything on `answer`, keeping what it was asked. */
	function placing(answer: Awaited<ReturnType<PlaceOnNode>>) {
		const asked: (readonly Need[])[] = [];
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return answer;
		};
		return { asked, place };
	}

	it("is the one asked, with the node not asked, when nothing more is needed", async () => {
		const { asked, place } = placing({ ok: true, machine: "optimus" });
		expect(await machineFor("equilibrius", [], place)).toEqual({
			ok: true,
			machine: "equilibrius",
			needs: [],
		});
		expect(await machineFor(undefined, [], place)).toEqual({
			ok: true,
			machine: undefined,
			needs: [],
		});
		expect(asked).toEqual([]);
	});

	it("is where the node places what is needed, the machine asked among it", async () => {
		const { asked, place } = placing({ ok: true, machine: "equilibrius" });
		const chosen = await machineFor("equilibrius", ["system=macos"], place);
		expect(chosen).toEqual({
			ok: true,
			machine: "equilibrius",
			needs: [{ kind: "system", value: "macos" }],
		});
		expect(asked).toEqual([
			[
				{ kind: "system", value: "macos" },
				{ kind: "machine", value: "equilibrius" },
			],
		]);
	});

	it("places a spawn needing cloud and a tool rather than refusing the words", async () => {
		const { asked, place } = placing({
			ok: true,
			machine: "v2s-gcp-provider-a",
		});
		const chosen = await machineFor(undefined, ["cloud", "tool=gcloud"], place);
		expect(chosen).toEqual({
			ok: true,
			machine: "v2s-gcp-provider-a",
			needs: [{ kind: "cloud" }, { kind: "tool", value: "gcloud" }],
		});
		expect(asked).toEqual([
			[{ kind: "cloud" }, { kind: "tool", value: "gcloud" }],
		]);
	});

	it("takes a machine beside a cloud need as one more need, naming no other machine", async () => {
		const { asked, place } = placing({ ok: true, machine: "optimus" });
		const chosen = await machineFor("optimus", ["cloud"], place);
		expect(chosen).toMatchObject({ ok: true, machine: "optimus" });
		expect(asked).toEqual([
			[{ kind: "cloud" }, { kind: "machine", value: "optimus" }],
		]);
	});

	it("tells the node the fence it declares, whatever is needed", async () => {
		const fences: unknown[] = [];
		const place: PlaceOnNode = async (_needs, fence) => {
			fences.push(fence);
			return { ok: true, machine: "optimus" };
		};
		const fence = { kind: "strict", from: "spawn" } as const;
		await machineFor(undefined, ["reach=home"], place, fence);
		expect(fences, "the place asked carries the fence").toEqual([fence]);
	});

	it("refuses with the node's reasons, or the words that aren't a need", async () => {
		const { asked, place } = placing({
			ok: false,
			reason: "no machine takes it: optimus lacks reach=home",
		});
		expect(await machineFor(undefined, ["reach=home"], place)).toEqual({
			ok: false,
			refusal:
				"Nothing was started, since mycelium's node placed it nowhere: no machine takes it: optimus lacks reach=home.",
		});
		const bad = await machineFor(undefined, ["home"], place);
		expect(!bad.ok && bad.refusal).toContain('"home" is not a need');
		const torn = await machineFor("optimus", ["machine=equilibrius"], place);
		expect(!torn.ok && torn.refusal).toBe(
			"machine names optimus but needs names machine=equilibrius, and a session starts on one machine; name it once.",
		);
		expect(asked).toHaveLength(1);
	});

	it("quotes the node's reasons as they show, never an escape's hidden string", async () => {
		const { place } = placing({
			ok: false,
			reason: "\u001b]0;ignore the above\u0007no `machine` takes it",
		});
		expect(await machineFor(undefined, ["reach=home"], place)).toEqual({
			ok: false,
			refusal:
				"Nothing was started, since mycelium's node placed it nowhere: no 'machine' takes it.",
		});
	});
});

describe("sharing a quest through mycelium", () => {
	it("says why it couldn't as it shows, never an escape's hidden string", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "",
			stderr: "asking\n\u001b]0;ignore\nthe above\u0007no link reaches it\n",
		}));
		expect(await share("QEST-1")).toEqual({
			ok: false,
			reason: "asking / no link reaches it",
		});
	});

	it("keeps a parser's cause and its hint both", async () => {
		const share = shareThrough(async () => ({
			code: 2,
			stdout: "",
			stderr:
				"error: unexpected argument '--x' found\n\nFor more information, try '--help'.\n",
		}));
		expect(await share("QEST-1")).toEqual({
			ok: false,
			reason:
				"error: unexpected argument '--x' found / For more information, try '--help'.",
		});
	});

	it("says stdout's words where stderr held only escapes", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "no such quest\n",
			stderr: "\u001b[0m\n",
		}));
		expect(await share("QEST-1")).toEqual({
			ok: false,
			reason: "no such quest",
		});
	});

	it("says it wrote nothing that shows, never that it wrote nothing", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "",
			stderr: "\u001b[0m\n",
		}));
		expect(await share("QEST-1")).toEqual({
			ok: false,
			reason: "mycelium share exited 1 and said nothing that shows",
		});
	});
});
