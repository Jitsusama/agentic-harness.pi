import { describe, expect, it } from "vitest";
import {
	claimRunning,
	insideSandbox,
	placementFence,
	refusedAway,
	refusedInside,
	runsPi,
	spawnFenced,
	spawnSettled,
} from "../../../../extensions/quest-workflow/verbs/spawn-stage.ts";
import { declarationSettled } from "../../../../lib/internal/fence/fence-declaration.ts";
import {
	joinSpawns,
	listForStage,
} from "../../../../lib/internal/fence/fence-stage.ts";

const declared = { kind: "fence", from: "spawn" } as const;
const unfenced = { kind: "none", from: "default" };
const session = "019a0000-0000-7000-8000-000000000001";

describe("the fence a spawn tells the node when asking where it runs", () => {
	const strictDeclared = { kind: "strict", from: "spawn" } as const;

	it("is the strict one declared for a fresh spawn, which no pi lifts", () => {
		expect(
			placementFence(strictDeclared, { resumes: false }),
			"nothing to resume",
		).toEqual(strictDeclared);
		expect(
			placementFence(strictDeclared, {
				command: "pi --model x",
				resumes: true,
			}),
			"a command of the caller's own resumes nothing",
		).toEqual(strictDeclared);
	});

	it("is none for a declared fence, which a pi on another machine may lift", () => {
		expect(
			placementFence(declared, { resumes: false }),
			"before it's known where it lands",
		).toEqual(unfenced);
	});

	it("is none for one that may reopen, which is given no sandbox", () => {
		expect(
			placementFence(declared, {
				command: `pi --session ${session}`,
				resumes: false,
			}),
			"a command that reopens",
		).toEqual(unfenced);
		expect(
			placementFence(declared, { resumes: true }),
			"a session it would resume",
		).toEqual(unfenced);
	});

	it("is none for a command that isn't pi, which reads none of the fence's variables", () => {
		expect(
			placementFence(declared, { command: "bash -lc make", resumes: false }),
			"a shell",
		).toEqual(unfenced);
		expect(
			placementFence(
				{ kind: "strict", from: "default" },
				{ command: "htop", resumes: false },
			),
			"a strict parent's command that isn't pi",
		).toEqual(unfenced);
	});

	it("is none for an undeclared fence, which a held start runs without", () => {
		expect(
			placementFence({ kind: "fence", from: "default" }, { resumes: false }),
			"the stage's fence, before it's known where it starts",
		).toEqual(unfenced);
		const strict = { kind: "strict", from: "default" } as const;
		expect(
			placementFence(strict, { resumes: false }),
			"a strict parent's child, which every start hands strict",
		).toEqual(strict);
	});
});

describe("how a spawn starts, for the claim it settles", () => {
	const fresh = { questId: "QEST-1", listed: true, held: false, here: true };
	const staged = { kind: "fence", from: "default" } as const;

	it("carries no token to a start held elsewhere, so an undeclared staged fence claims none there", () => {
		const held = spawnSettled({ ...fresh, held: true, here: false });
		expect(held.carried, "a held start carried the token").toBe(false);
		// Council 000144, D: one held here is handed it (heldWords).
		expect(
			declarationSettled(staged, spawnSettled({ ...fresh, held: true })),
			"one held here keeps the stage's fence",
		).toEqual(staged);
		expect(
			declarationSettled(staged, held),
			"the node's Start was told the stage's fence",
		).toEqual(unfenced);
		expect(
			declarationSettled(staged, spawnSettled(fresh)),
			"one opened here keeps the stage's fence",
		).toEqual(staged);
	});

	it("stages a dry run as the stage would list it, though nothing was listed", () => {
		const dry = { ...fresh, listed: false, dryRun: true };
		expect(spawnSettled(dry).staged, "before spawns join").toBe(false);
		joinSpawns("the test lets spawns join");
		expect(spawnSettled(dry).staged, "once spawns join").toBe(true);
		expect(
			spawnSettled({ ...dry, command: `pi --session ${session}` }).staged,
			"a reopen, which the stage leaves alone",
		).toBe(false);
	});

	it("says a reopen and a command that isn't pi, and keeps a declared fence's mark", () => {
		expect(
			spawnSettled({ ...fresh, resuming: session }),
			"a picked session",
		).toMatchObject({ reopens: true });
		expect(
			spawnSettled({ ...fresh, command: "bash" }),
			"a shell",
		).toMatchObject({ pi: false });
		expect(spawnSettled(fresh, "linux"), "a fresh pi").toMatchObject({
			reopens: false,
			pi: true,
			kept: true,
		});
	});

	it("keeps a declared fence only in a pi of this install on Linux", () => {
		const settledFor = (spawn: typeof fresh, platform: NodeJS.Platform) =>
			declarationSettled(declared, spawnSettled(spawn, platform));
		expect(
			settledFor({ ...fresh, held: true }, "linux"),
			"held by the node on this machine, which runs this install",
		).toEqual(declared);
		expect(
			settledFor({ ...fresh, held: true, here: false }, "linux"),
			"held on another machine, whose pi may be older and lift it",
		).toEqual(unfenced);
		expect(
			settledFor(fresh, "darwin"),
			"opened on a Mac, where the spawner can't see whether a sandbox around pi keeps it",
		).toEqual(unfenced);
		const strict = { kind: "strict", from: "spawn" } as const;
		expect(
			declarationSettled(
				strict,
				spawnSettled({ ...fresh, held: true, here: false }, "darwin"),
			),
			"strict, which no pi lifts, so its claim stands on a Mac too",
		).toEqual(strict);
	});
});

describe("the fence a started spawn claims and is handed", () => {
	const here = { questId: "QEST-1", listed: true, held: false, here: true };
	const elsewhere = { ...here, held: true, here: false };
	const strict = { kind: "strict", from: "default" } as const;

	it("hands a declared fence on wherever it lands, claiming it only where its pi keeps it", () => {
		expect(
			spawnFenced(declared, here, "linux"),
			"opened here on Linux",
		).toEqual({ claim: declared, sandbox: "fence" });
		expect(
			spawnFenced(declared, elsewhere, "linux"),
			"held on another machine",
		).toEqual({ claim: unfenced, sandbox: "fence" });
		expect(spawnFenced(declared, here, "darwin"), "opened on a Mac").toEqual({
			claim: unfenced,
			sandbox: "fence",
		});
	});

	it("hands a strict parent's child strict wherever it lands, and claims it", () => {
		expect(spawnFenced(strict, elsewhere, "darwin")).toEqual({
			claim: strict,
			sandbox: "strict",
		});
	});

	it("hands a reopen nothing and the stage's fence nothing, which the token carries", () => {
		expect(
			spawnFenced(declared, { ...here, resuming: session }, "linux"),
			"a reopen keeps its own",
		).toEqual({ claim: unfenced, sandbox: undefined });
		const staged = { kind: "fence", from: "default" } as const;
		expect(spawnFenced(staged, here, "linux"), "the stage's fence").toEqual({
			claim: staged,
			sandbox: undefined,
		});
	});
});

// A session whose own commands run in a sandbox could start a pi, or
// any command, outside it: a spawn nobody declared a fence for was
// handed one only under a strict spawner or once spawns joined the
// stage, and its command word ran as it was (the security desk's row
// of 7 December).
describe("a spawn made from inside a sandbox", () => {
	const here = { questId: "QEST-1", listed: false, held: false, here: true };
	const none = { kind: "none", from: "default" } as const;

	it("is handed the fence its spawner runs in where nobody declared one, whatever the stage says, and claims none", () => {
		expect(spawnFenced(none, here, "linux", "fence")).toEqual({
			claim: unfenced,
			sandbox: "fence",
		});
	});

	it("is handed what was declared for it, where something was", () => {
		const strict = { kind: "strict", from: "default" } as const;
		expect(
			spawnFenced(strict, here, "linux", "fence").sandbox,
			"strict under a fence spawner",
		).toBe("strict");
		expect(
			spawnFenced(declared, here, "linux", "fence").sandbox,
			"the fence a fence spawner declared for it",
		).toBe("fence");
	});

	it("is handed the stricter of what was declared and what its spawner runs in", () => {
		expect(
			spawnFenced(declared, here, "linux", "strict").sandbox,
			"a strict spawner's word for the fence lowers nothing",
		).toBe("strict");
	});

	it("hands a reopen its spawner's too, and nothing declared for it", () => {
		expect(
			spawnFenced(none, { ...here, resuming: session }, "linux", "fence")
				.sandbox,
			"a picked session",
		).toBe("fence");
		expect(
			spawnFenced(
				none,
				{ ...here, command: `pi --session ${session}` },
				"linux",
				"strict",
			).sandbox,
			"a command that reopens",
		).toBe("strict");
		expect(
			spawnFenced(declared, { ...here, resuming: session }, "linux").sandbox,
			"a spawner in no sandbox",
		).toBeUndefined();
	});

	it("is handed nothing by a spawner in no sandbox", () => {
		expect(spawnFenced(none, here, "linux").sandbox).toBeUndefined();
	});

	it.each([
		undefined,
		"",
		"pi",
		"pi --model anthropic/claude-opus-5-5:high",
		"pi --thinking high --provider anthropic",
		`pi --session ${session}`,
		"pi --session-id=019a0000-0000-7000-8000-000000000002",
		"pi -c",
		"pi --continue",
	])("starts pi named bare, which keeps the sandbox: %j", (command) => {
		expect(refusedInside("fence", command)).toBeUndefined();
		expect(refusedInside("strict", command)).toBeUndefined();
	});

	it.each([
		"gh pr review 12 --approve",
		"dt api pulls/12/reviews --input review.json",
		"bash",
		"/tmp/mine/pi",
		"./pi --continue",
		"pi --session",
		"pi --model $(id)",
		"pi --thinking=high;id",
		"pi --model\n/tmp/mine/run",
		"pi\ngh pr review 12 --approve",
		"pi --thinking high\r\nid",
		"pi --model -ne",
		"pi --session --no-extensions",
		"pi --model=-e",
		"pi --thinking 'high'",
		"pi --model x\u00a0--no-extensions",
		"pi\t--model x",
		"pi --model\tx",
		"pi\t",
		"pi --model x\r",
		"pi\v-c",
		"pi\f-c",
		"pi\u2028-c",
		"pi -e /tmp/mine.ts",
		"pi --extension /tmp/mine.ts",
		"pi --no-extensions",
		"pi review this for me",
		"pi --model x --skill /tmp/mine",
		"pi && gh pr review 12 --approve",
		"env PI_SANDBOX=off pi",
	])("refuses a command that would run outside it: %j", (command) => {
		expect(refusedInside("fence", command)).toBe(
			"Nothing was started: this session's commands run in the fence sandbox, and a spawn's command runs outside it. From inside a sandbox a spawn starts pi alone, with no word but its model, its thinking level and the session it carries on, and that pi keeps the sandbox. Leave command out, say the work in note, and run anything else as a command of this session's own.",
		);
		expect(refusedInside("strict", command)).toContain(
			"run in the strict sandbox",
		);
	});

	it("reads the sandbox a session's own commands run in from what it was started with", () => {
		expect(insideSandbox({ PI_SANDBOX: "fence" })).toBe("fence");
		expect(insideSandbox({ PI_SANDBOX: "strict" })).toBe("strict");
		expect(insideSandbox({ PI_SANDBOX: "off" })).toBeUndefined();
		expect(insideSandbox({})).toBeUndefined();
	});

	it("reads the fence for a session the stage lists, which has no sandbox in what it was started with", () => {
		const token = "019a0000-0000-7000-8000-00000000a001";
		listForStage(token, "a case of the spawn's own");

		expect(insideSandbox({ PI_FENCE_STAGE: token })).toBe("fence");
		expect(
			insideSandbox({ PI_FENCE_STAGE: "019a0000-0000-7000-8000-00000000a002" }),
			"a token nothing lists",
		).toBeUndefined();
	});

	it("reads the fence for a stray value, as the session's own commands do", () => {
		expect(insideSandbox({ PI_SANDBOX: "" })).toBe("fence");
		expect(insideSandbox({ PI_SANDBOX: "fenc" })).toBe("fence");
	});

	it("lets a spawner in a sandbox give another machine only the quest it was started on", () => {
		const other = { questId: "QEST-B", started: "QEST-A", away: "a-room" };
		expect(refusedAway("fence", other)).toBe(
			"Nothing was started: this session's commands run in the fence sandbox, and a spawn onto a-room gives that machine quest QEST-B, outside the sandbox. From inside a sandbox a spawn gives another machine only the quest this session was started on, which is QEST-A. Start it on this machine, or from a session started on that quest.",
		);
		expect(
			refusedAway("strict", { ...other, started: undefined }),
			"a session started on no quest",
		).toContain(
			"in the strict sandbox, and a spawn onto a-room gives that machine quest QEST-B, outside the sandbox. From inside a sandbox a spawn gives another machine only the quest this session was started on, and this one was started on none: a pi a person starts bare, and one started again, reopened or adopted since, is started on none.",
		);
		expect(
			refusedAway("fence", { ...other, questId: "QEST-A" }),
			"the quest it was started on",
		).toBeUndefined();
		expect(
			refusedAway("fence", { ...other, away: undefined }),
			"a spawn that lands here gives nothing away",
		).toBeUndefined();
		expect(refusedAway(undefined, other), "a spawner in none").toBeUndefined();
	});

	it("refuses nothing of a spawner in no sandbox", () => {
		expect(
			refusedInside(undefined, "gh pr review 12 --approve"),
		).toBeUndefined();
	});
});

describe("whether a spawn's command runs pi", () => {
	it("counts no command, and one whose first word names pi", () => {
		for (const command of [
			undefined,
			"",
			"  ",
			"pi",
			"pi --model x",
			"/nix/store/abc-pi/bin/pi -c",
		]) {
			expect(runsPi(command), `${JSON.stringify(command)} runs pi`).toBe(true);
		}
	});

	it("counts nothing else, even a command that starts pi another way", () => {
		for (const command of [
			"bash",
			"env X=1 pi",
			"pip install x",
			"./pirate",
			"pi && bash",
			"pi; make",
			"pi || sh",
			"pi | tee log",
			"pi $(cat flags)",
			"pi\nbash",
			"pi --no-extensions",
			"pi -ne -e ./x.ts",
		]) {
			expect(runsPi(command), `${command} counted as pi`).toBe(false);
		}
	});
});

describe("the claim once what a spawn runs is known", () => {
	it("stays what was settled when it runs the pi it asked for", () => {
		expect(
			claimRunning(declared, "pi", "pi"),
			"nothing was swapped in",
		).toEqual(declared);
	});

	it("stays what was settled when the realm names pi by its path", () => {
		const windowed = "/nix/store/x-pi-windowed-1.6.1/bin/pi";
		const strict = { kind: "strict", from: "quest" } as const;
		expect(
			claimRunning(strict, "pi --session s1", `${windowed} --session s1`),
			"pi by path keeps its fence",
		).toEqual(strict);
		expect(
			claimRunning(strict, "pi --session s1", `${windowed} --session s2`),
			"other words are another command",
		).toEqual(unfenced);
		expect(
			claimRunning(strict, "pi", "pi-claude --home /srv/pi"),
			"a word after another agent is not its program",
		).toEqual(unfenced);
	});

	it("is none once a realm's own agent is swapped in, which may not pass pi's variables on", () => {
		expect(
			claimRunning(declared, "pi", "pi-claude"),
			"a realm's agent claims nothing",
		).toEqual(unfenced);
		expect(
			claimRunning({ kind: "strict", from: "quest" }, "pi -c", "pi-claude -c"),
			"strict as well",
		).toEqual(unfenced);
	});
});
