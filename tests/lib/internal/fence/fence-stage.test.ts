/**
 * Which pis the fence takes by default in its first stage, and how a
 * stray PI_SANDBOX reads.
 */

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installHost } from "../../../../lib/core/session/index.ts";
import {
	askedSandbox,
	everyoneJoins,
	inFirstStage,
	inFirstStageAsStarted,
	inFirstStageUnder,
	isBackgroundConversation,
	joinEveryone,
	joinSpawns,
	leaveEveryone,
	leaveSpawns,
	leftOutUnder,
	listedForStage,
	listForStage,
	listSpawnForStage,
	STAGE_VARIABLE,
	settleStage,
	spawnsJoin,
	stagedSessions,
	startedSession,
	unlistForStage,
	withoutOff,
} from "../../../../lib/internal/fence/fence-stage.ts";
import { sandboxName } from "../../../../lib/internal/sandbox/sandbox.ts";
import { sessionHost } from "../../../support/session-host.ts";

const NAMES = { fence: "fence", known: ["fence", "strict"] };
const SESSION = "01a1cbd0-f2c7-7eea-9706-777bda77c893";
const OTHER = "01a1d852-4fbc-777f-9a68-3da5f304b0a2";
const OWNER = { pid: 1, startedAt: 0, bootId: "boot", startTicks: 1 };
const staged = () => true;
const unstaged = () => false;

let folder: string;
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "fence-stage-"));
});

describe("how PI_SANDBOX reads", () => {
	it("keeps a sandbox it names, staged or not", () => {
		for (const name of NAMES.known) {
			for (const stage of [staged, unstaged]) {
				expect(
					askedSandbox({ PI_SANDBOX: name }, NAMES, stage),
					`${name} wasn't kept`,
				).toEqual({ name });
			}
		}
	});

	it("runs as they are with off, even in the stage", () => {
		expect(
			askedSandbox({ PI_SANDBOX: "off" }, NAMES, staged),
			"off was fenced",
		).toEqual({});
	});

	it("reads empty or unknown as the fence, saying so and the way back", () => {
		for (const given of ["", " ", "fenced", "none"]) {
			const read = askedSandbox({ PI_SANDBOX: given }, NAMES, unstaged);
			expect(read.name, `${JSON.stringify(given)} wasn't fenced`).toBe("fence");
			expect(read.note, "the note doesn't name the value").toContain(
				`PI_SANDBOX=${JSON.stringify(given)}`,
			);
			expect(read.note, "the note doesn't name the way back").toContain(
				"PI_SANDBOX=off",
			);
		}
	});

	it("fences an unset pi only in the stage", () => {
		expect(askedSandbox({}, NAMES, staged), "a staged pi ran as is").toEqual({
			name: "fence",
		});
		expect(
			askedSandbox({}, NAMES, unstaged),
			"an unstaged pi was fenced",
		).toEqual({});
	});

	it("names the sandbox decided, the stage's default included, for what reports it", () => {
		expect(sandboxName({}, staged), "a staged pi's sandbox").toBe("fence");
		expect(sandboxName({ PI_SANDBOX: "strict" }, unstaged)).toBe("strict");
		expect(sandboxName({ PI_SANDBOX: "off" }, staged)).toBeUndefined();
		expect(sandboxName({}, unstaged)).toBeUndefined();
	});
});

describe("what a pi hands on of PI_SANDBOX", () => {
	it("drops off alone, since it is one session's way back", () => {
		expect(withoutOff({ PATH: "/bin", PI_SANDBOX: " off " })).toEqual({
			PATH: "/bin",
		});
		const asked = { PATH: "/bin", PI_SANDBOX: "strict" };
		expect(withoutOff(asked), "a fence asked for was dropped").toBe(asked);
	});
});

describe("which pis are in the first stage", () => {
	it("takes no subagent until spawns join, so the stage starts with listed sessions alone", () => {
		expect(spawnsJoin(folder), "spawns joined unasked").toBe(false);
		expect(
			inFirstStage({ SUBAGENT_SUPERVISOR: "1" }, [], folder),
			"a subagent was staged before spawns joined",
		).toBe(false);
		listForStage(SESSION, "by hand", folder);
		expect(
			inFirstStage({}, ["pi", "--session", SESSION], folder),
			"a session listed by hand waited for spawns",
		).toBe(true);
	});

	it("lets spawns join and leave again by one file, listed sessions kept", () => {
		joinSpawns("after a clean night", folder);
		expect(spawnsJoin(folder), "spawns didn't join").toBe(true);
		expect(stagedSessions(folder), "the switch read as a listing").toEqual([]);
		listForStage(SESSION, "by hand", folder);
		expect(leaveSpawns(folder), "it said spawns hadn't joined").toBe(true);
		expect(spawnsJoin(folder), "spawns stayed after leaving").toBe(false);
		expect(listedForStage(SESSION, folder), "leaving unlisted one").toBe(true);
		expect(leaveSpawns(folder), "left twice").toBe(false);
	});

	it("takes no background conversation until everyone joins, and then every one", () => {
		joinSpawns("spawns first", folder);
		expect(
			inFirstStage({}, [], folder, "work-background"),
			"a background conversation joined with the spawns",
		).toBe(false);
		joinEveryone("after a clean stage one", folder);
		expect(everyoneJoins(folder), "everyone didn't join").toBe(true);
		expect(stagedSessions(folder), "the switch read as a listing").toEqual([]);
		for (const realm of ["work-background", "home-background"]) {
			expect(
				inFirstStage({}, [], folder, realm),
				`${realm}'s conversation wasn't staged`,
			).toBe(true);
		}
		expect(
			inFirstStage({}, ["pi", "--session", SESSION], folder, "work-background"),
			"a reopened background conversation stayed out",
		).toBe(true);
	});

	// A conversation's commands inherit its host's key, so a terminal one of
	// them opens hands it on to the pi Joel types into there (#2428's
	// round, F2, F5, F10 and F16).
	it("leaves out a pi that only inherited a background host's key", () => {
		joinEveryone("everyone", folder);
		expect(
			inFirstStage({ PI_HOST_KEY: "work-background" }, [], folder, undefined),
			"a terminal's pi under no host was fenced",
		).toBe(false);
		expect(
			inFirstStage(
				{ PI_HOST_KEY: "work-background" },
				[],
				folder,
				"work-attended",
			),
			"the attended host's conversation was fenced by an inherited key",
		).toBe(false);
	});

	// The default host is the one running this pi, never its env
	// (#2428's round, D).
	it("reads the running host by default, over an inherited key", () => {
		joinEveryone("everyone", folder);
		const inherited = { PI_HOST_KEY: "work-background" };
		for (const [key, fenced] of [
			["work-attended", false],
			["work-background", true],
		] as const) {
			const removeHost = installHost(sessionHost(OWNER, key).host);
			try {
				expect(inFirstStage(inherited, [], folder), key).toBe(fenced);
			} finally {
				removeHost();
			}
		}
	});

	// Each extension loads its own copy of this module, and a reload
	// another, so the read once must be one for the process (#2428's
	// round, A).
	it("reads a session's stage once for every copy of the module", async () => {
		const env = { PI_SESSION_ID: SESSION };
		expect(
			inFirstStageAsStarted(env, [], folder, "work-background"),
			"staged before everyone joined",
		).toBe(false);
		joinEveryone("everyone", folder);
		vi.resetModules();
		const copy = await import("../../../../lib/internal/fence/fence-stage.ts");
		expect(
			copy.inFirstStageAsStarted,
			"the module wasn't loaded again",
		).not.toBe(inFirstStageAsStarted);
		expect(
			copy.inFirstStageAsStarted(env, [], folder, "work-background"),
			"another copy read the stage again",
		).toBe(false);
	});

	// Its bash takes its sandbox as the session starts, so a file written
	// later must not move its other tools away from it (#2428's round, F14).
	it("reads a session's stage once, as it starts", () => {
		const env = { PI_SESSION_ID: SESSION };
		expect(
			inFirstStageAsStarted(env, [], folder, "work-background"),
			"staged before everyone joined",
		).toBe(false);
		joinEveryone("everyone", folder);
		expect(
			inFirstStageAsStarted(env, [], folder, "work-background"),
			"a running session moved when everyone joined",
		).toBe(false);
		expect(
			inFirstStageAsStarted(
				{ PI_SESSION_ID: OTHER },
				[],
				folder,
				"work-background",
			),
			"a session started after everyone joined stayed out",
		).toBe(true);
	});

	// The shell reads at load from the process's env, which names the
	// parent's session or none; the file guard reads later naming the
	// conversation's own. Under no host both must get the one read
	// (#2428's round, H).
	it("reads an unhosted pi's stage once, whichever session asks", () => {
		const shell = { SUBAGENT_RUN_ID: "run", PI_SESSION_ID: OTHER };
		const files = { SUBAGENT_RUN_ID: "run", PI_SESSION_ID: SESSION };
		expect(
			inFirstStageAsStarted(shell, [], folder, undefined),
			"staged before subagents joined",
		).toBe(false);
		joinSpawns("spawns", folder);
		expect(
			inFirstStageAsStarted(files, [], folder, undefined),
			"the file guard read the stage apart from the shell",
		).toBe(false);
	});

	// Under no host the process keeps the one read its bash took, so a
	// session it resumes later, though listed, keeps that stage; a fresh
	// pi given the session's id reads it (#2428's round 3, A).
	it("keeps an unhosted pi's first read for a listed session it resumes later", () => {
		expect(
			inFirstStageAsStarted({}, [], folder, undefined),
			"staged before any session was named",
		).toBe(false);
		listForStage(SESSION, "by hand", folder);
		expect(
			inFirstStageAsStarted({ PI_SESSION_ID: SESSION }, [], folder, undefined),
			"a session resumed in the same process read the stage again",
		).toBe(false);
		expect(
			inFirstStage({}, ["pi", "--session", SESSION], folder, undefined),
			"a fresh pi given the listed id stayed out",
		).toBe(true);
	});

	// The census of the stage says why each pi it leaves out is out, so a
	// background pi without its host's mark can't hide among the pis Joel
	// sits at (ISXEG8, 27 November).
	it("says why it leaves a pi out: a terminal's, the attended host's, or neither", () => {
		joinEveryone("everyone", folder);
		const reasons = [
			[undefined, true, "terminal"],
			[undefined, false, "neither"],
			["work-attended", true, "attended"],
			["work-attended", false, "attended"],
			["work-elsewhere", true, "neither"],
			["work-background", false, undefined],
		] as const;
		for (const [host, onTerminal, why] of reasons) {
			const named = JSON.stringify({ host, onTerminal });
			expect(leftOutUnder({}, [], folder, host, onTerminal), named).toBe(why);
			expect(inFirstStageUnder({}, [], folder, host), named).toBe(
				why === undefined,
			);
		}
	});

	// A user manager that imported a login's environment hands TERM to
	// every host's service, as the desktop's does, so TERM says nothing of
	// a terminal (#2554's round, A).
	it("calls a pi a terminal's by its terminal, never by TERM or an inherited key", () => {
		joinEveryone("everyone", folder);
		const unmarked = { TERM: "linux", PI_HOST_KEY: "work-background" };
		expect(leftOutUnder(unmarked, [], folder, undefined, false)).toBe(
			"neither",
		);
		expect(leftOutUnder(unmarked, [], folder, undefined, true)).toBe(
			"terminal",
		);
	});

	// A lower stage leaves these out by its own order, so a census of it
	// mustn't fail on them as pis the stage should have taken.
	it("says a background conversation or a subagent is a later step's until its step joins", () => {
		const subagent = { SUBAGENT_RUN_ID: "run-1" };
		const background = (): ReturnType<typeof leftOutUnder> =>
			leftOutUnder({}, [], folder, "work-background", false);
		expect(background()).toBe("later");
		expect(leftOutUnder(subagent, [], folder, undefined, false)).toBe("later");
		joinSpawns("spawns", folder);
		expect(
			leftOutUnder(subagent, [], folder, undefined, false),
		).toBeUndefined();
		expect(background()).toBe("later");
		joinEveryone("everyone", folder);
		expect(background()).toBeUndefined();
		listForStage(SESSION, "by hand", folder);
		expect(
			leftOutUnder({}, ["pi", "--session", SESSION], folder, undefined, true),
			"a listed terminal's pi was left out",
		).toBeUndefined();
	});

	it("leaves the attended host's and a terminal's pis out at every stage", () => {
		joinSpawns("spawns", folder);
		joinEveryone("everyone", folder);
		for (const key of [
			"work-attended",
			"work-background-attended",
			undefined,
		]) {
			expect(inFirstStage({}, [], folder, key), `${key} was fenced`).toBe(
				false,
			);
			expect(isBackgroundConversation(key), String(key)).toBe(false);
		}
	});

	// A fresh spawn may open in a terminal or the attended host, where
	// Joel types, so everyone joining lists none (#2428's round, B).
	it("lets subagents in with everyone, but no fresh spawn, and everyone leave by its own file", () => {
		joinEveryone("everyone", folder);
		expect(spawnsJoin(folder), "fresh spawns joined with everyone").toBe(false);
		expect(
			inFirstStage({ SUBAGENT_SUPERVISOR: "1" }, [], folder),
			"a subagent stayed out with everyone in",
		).toBe(true);
		expect(leaveSpawns(folder), "spawns left a file they never had").toBe(
			false,
		);
		expect(leaveEveryone(folder), "it said everyone hadn't joined").toBe(true);
		expect(everyoneJoins(folder), "everyone stayed after leaving").toBe(false);
		expect(spawnsJoin(folder), "spawns joined after everyone left").toBe(false);
		expect(
			inFirstStage({ SUBAGENT_SUPERVISOR: "1" }, [], folder),
			"a subagent stayed after everyone left",
		).toBe(false);
		expect(
			inFirstStage({}, [], folder, "work-background"),
			"a background conversation stayed after everyone left",
		).toBe(false);
		expect(leaveEveryone(folder), "left twice").toBe(false);
	});

	it("takes a subagent, by either of its supervisor's marks, once spawns join", () => {
		joinSpawns("stage 1", folder);
		for (const mark of [
			{ SUBAGENT_SUPERVISOR: "1" },
			{ SUBAGENT_RUN_ID: "run-1" },
		]) {
			expect(inFirstStage(mark, [], folder), "a subagent wasn't staged").toBe(
				true,
			);
		}
	});

	it("takes a listed session and leaves an unlisted one", () => {
		listForStage(SESSION, "by hand", folder);
		const argv = ["pi", "--session-id", SESSION];
		expect(inFirstStage({}, argv, folder), "a listed one wasn't").toBe(true);
		const other = ["pi", "--session-id", OTHER];
		expect(inFirstStage({}, other, folder), "an unlisted one was").toBe(false);
	});

	it("shows what is listed, and takes one off", () => {
		expect(stagedSessions(join(folder, "none")), "a missing folder").toEqual(
			[],
		);
		listForStage(SESSION, "by hand", folder);
		listForStage(OTHER, "by hand", folder);
		expect(stagedSessions(folder), "the listed ones").toEqual([SESSION, OTHER]);
		expect(unlistForStage(SESSION, folder), "it wasn't taken off").toBe(true);
		expect(unlistForStage(SESSION, folder), "it was taken off twice").toBe(
			false,
		);
		expect(stagedSessions(folder), "what's left").toEqual([OTHER]);
	});

	it("goes by the command line before an inherited PI_SESSION_ID", () => {
		listForStage(OTHER, "the asker", folder);
		const env = { PI_SESSION_ID: OTHER };
		expect(
			startedSession(env, ["pi", "--session", SESSION]),
			"the inherited id won",
		).toBe(SESSION);
		expect(
			inFirstStage(env, ["pi", "--session", SESSION], folder),
			"a child was staged by its asker's listing",
		).toBe(false);
		expect(startedSession(env, ["pi"]), "a host's id was missed").toBe(OTHER);
	});

	it("reads a session from its log's name", () => {
		const log = `/logs/--x--/2026-11-14T18-43-12-373Z_${SESSION}.jsonl`;
		expect(startedSession({}, ["pi", `--session=${log}`])).toBe(SESSION);
	});

	it("takes a spawn by its token, which names nothing unlisted", () => {
		const token = listSpawnForStage("quest spawn", folder);
		expect(
			inFirstStage({ [STAGE_VARIABLE]: token }, [], folder),
			"a listed token wasn't staged",
		).toBe(true);
		expect(
			inFirstStage({ [STAGE_VARIABLE]: OTHER }, [], folder),
			"a token nobody listed was staged",
		).toBe(false);
		expect(
			inFirstStage({ [STAGE_VARIABLE]: "../x" }, [], folder),
			"a path for a token was staged",
		).toBe(false);
	});

	it("lists a token's session by id as it starts, so a reopen stays fenced", () => {
		const token = listSpawnForStage("quest spawn", folder);
		const env = { [STAGE_VARIABLE]: token };
		expect(settleStage(env, SESSION, folder), "it wasn't listed").toBe(true);
		expect(listedForStage(SESSION, folder), "no listing by id").toBe(true);
		expect(settleStage(env, SESSION, folder), "it was listed twice").toBe(
			false,
		);
		const kept = JSON.parse(
			readFileSync(join(folder, `${SESSION}.json`), "utf8"),
		);
		expect(kept.why, "the listing doesn't say its token").toContain(token);
		expect(settleStage({}, OTHER, folder), "an untokened one was listed").toBe(
			false,
		);
	});
});
