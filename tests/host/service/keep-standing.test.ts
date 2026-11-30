/** The attended host bringing up the quests that stand at the top with no live session. */
import { describe, expect, it } from "vitest";
import {
	keepStanding,
	type StandingDeps,
	type StandingQuest,
	standingIn,
} from "../../../host/service/keep-standing.ts";
import type { QuestResult } from "../../../lib/core/quest/verbs/shared.ts";
import type {
	SessionLiveness,
	SessionView,
} from "../../../lib/internal/quest/sessions/session-liveness.ts";
import { seedQuest, useQuestsRoot } from "../../core/quest/support/quests.ts";

const VOID = "QEST-20261112-8GYNJ6";

function session(
	id: string,
	liveness: SessionLiveness,
	started: string,
	cwd = "/home/joel/.local/state/void",
): SessionView {
	return { id, liveness, started, cwd };
}

/**
 * What the host was asked, and deps that answer yes to each: every
 * session has a log, every folder is here, and a recheck reads the same.
 */
function host(quests: readonly StandingQuest[]) {
	const asked: string[] = [];
	const yes = (message: string): QuestResult => ({ ok: true, message });
	const deps: StandingDeps = {
		standing: async () => quests,
		hasLog: () => true,
		recheck: async (one) => one.liveness,
		folderHere: () => true,
		adopt: async (questId, one) => {
			asked.push(`adopt ${questId} ${one.id}`);
			return yes(`adopted ${one.id}`);
		},
		open: async (questId, cwd) => {
			asked.push(`open ${questId} in ${cwd}`);
			return yes(`opened in ${cwd}`);
		},
	};
	return { asked, deps };
}

describe("keepStanding", () => {
	it("asks nothing of a standing quest with a live session", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("old", "dead", "2026-11-26T03:25:47Z"),
					session("now", "live", "2026-11-30T04:52:38Z"),
				],
			},
		]);
		const kept = await keepStanding(deps);
		expect(asked).toEqual([]);
		expect(kept.map(({ did }) => did)).toEqual(["live"]);
	});

	it("adopts the newest dead session, as after a reboot", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("first", "detached", "2026-11-18T03:43:42Z"),
					session("older", "dead", "2026-11-26T03:25:47Z"),
					session("newest", "dead", "2026-11-30T04:52:38Z"),
				],
			},
		]);
		const kept = await keepStanding(deps);
		expect(asked).toEqual([`adopt ${VOID} newest`]);
		expect(kept.map(({ did }) => did)).toEqual(["adopted"]);
	});

	it("adopts the newest detached session, as pi leaves one it shut down (F1 on #2532)", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("older", "dead", "2026-11-26T03:25:47Z"),
					session("newest", "detached", "2026-11-29T03:25:47Z"),
				],
			},
		]);
		const kept = await keepStanding(deps);
		expect(asked).toEqual([`adopt ${VOID} newest`]);
		expect(kept.map(({ did }) => did)).toEqual(["adopted"]);
	});

	it("passes over a session with no log here for the next one (F18)", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("older", "dead", "2026-11-26T03:25:47Z"),
					session("elsewhere", "dead", "2026-11-30T04:52:38Z"),
				],
			},
		]);
		await keepStanding({ ...deps, hasLog: (id) => id !== "elsewhere" });
		expect(asked).toEqual([`adopt ${VOID} older`]);
	});

	it("adopts nothing when the session reads live again just before (F3, F22)", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [session("woke", "dead", "2026-11-30T04:52:38Z")],
			},
		]);
		const kept = await keepStanding({ ...deps, recheck: async () => "live" });
		expect(asked).toEqual([]);
		expect(kept.map(({ did }) => did)).toEqual(["waits"]);
	});

	it("opens only in a folder that is on this machine (F16)", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("here", "dead", "2026-11-26T03:25:47Z", "/here"),
					session("there", "dead", "2026-11-30T04:52:38Z", "/there"),
				],
			},
		]);
		await keepStanding({
			...deps,
			hasLog: () => false,
			folderHere: (cwd) => cwd === "/here",
		});
		expect(asked).toEqual([`open ${VOID} in /here`]);
	});

	it("says each quest as it goes, and one that throws costs only its own (F10, F17)", async () => {
		const other = "QEST-20261112-OTHERS";
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [session("v", "dead", "2026-11-30T04:52:38Z")],
			},
			{
				questId: other,
				sessions: [session("o", "dead", "2026-11-30T04:52:38Z")],
			},
		]);
		const said: string[] = [];
		const kept = await keepStanding(
			{
				...deps,
				recheck: async (one) => {
					if (one.id === "v") throw new Error("probe broke");
					return one.liveness;
				},
			},
			(one) => said.push(`${one.questId} ${one.did}`),
		);
		expect(asked).toEqual([`adopt ${other} o`]);
		expect(said).toEqual([`${VOID} refused`, `${other} adopted`]);
		expect(kept[0]?.said).toContain("probe broke");
	});

	it.each<SessionLiveness>(["unknown", "idle", "conflicted"])(
		"leaves a quest alone while a session reads %s, since it may still run",
		async (liveness) => {
			const { asked, deps } = host([
				{
					questId: VOID,
					sessions: [
						session("dead", "dead", "2026-11-30T04:52:38Z"),
						session("unsure", liveness, "2026-11-26T03:25:47Z"),
					],
				},
			]);
			const kept = await keepStanding(deps);
			expect(asked).toEqual([]);
			expect(kept.map(({ did }) => did)).toEqual(["waits"]);
		},
	);

	it("opens a fresh session in the newest folder when no session has a log here", async () => {
		const { asked, deps } = host([
			{
				questId: VOID,
				sessions: [
					session("a", "detached", "2026-11-18T03:43:42Z", "/a"),
					session("b", "detached", "2026-11-26T03:25:47Z", "/b"),
				],
			},
		]);
		const kept = await keepStanding({ ...deps, hasLog: () => false });
		expect(asked).toEqual([`open ${VOID} in /b`]);
		expect(kept.map(({ did }) => did)).toEqual(["opened"]);
	});

	it("opens nothing for a quest with no session folder to open in", async () => {
		const { asked, deps } = host([{ questId: VOID, sessions: [] }]);
		const kept = await keepStanding(deps);
		expect(asked).toEqual([]);
		expect(kept.map(({ did }) => did)).toEqual(["waits"]);
	});

	it("says a host's refusal as refused", async () => {
		const { deps } = host([
			{
				questId: VOID,
				sessions: [session("dead", "dead", "2026-11-30T04:52:38Z")],
			},
		]);
		const kept = await keepStanding({
			...deps,
			adopt: async () => ({ ok: false, guidance: "no log here" }),
		});
		expect(kept).toEqual([
			{ questId: VOID, did: "refused", said: "no log here" },
		]);
	});
});

describe("standingIn", () => {
	const state = useQuestsRoot();
	const atTop = { "stands-at-top": { name: "The Void", keywords: ["void"] } };

	it("reads only the open quests whose README says stands-at-top", () => {
		const sessions = [
			{ id: "s-void", cwd: "/x", started: "2026-11-30T04:52:38Z" },
		];
		seedQuest(state(), "The Void", { id: VOID, sessions, _extra: atTop });
		seedQuest(state(), "Plain");
		seedQuest(state(), "Unnamed", {
			_extra: { "stands-at-top": { name: " " } },
		});
		seedQuest(state(), "Sealed", { status: "concluded", _extra: atTop });
		const found = standingIn(state().questsRoot);
		expect(found.map(({ questId }) => questId)).toEqual([VOID]);
		expect(found[0]?.sessions.map(({ id }) => id)).toEqual(["s-void"]);
	});

	it("leaves out a detached session another quest holds, and probes the rest as attached (F1, F25)", () => {
		const at = "2026-11-30T04:52:38Z";
		seedQuest(state(), "The Void", {
			id: VOID,
			_extra: atTop,
			sessions: [
				{ id: "moved", cwd: "/x", started: at, status: "detached" },
				{ id: "ended", cwd: "/x", started: at, status: "detached" },
				{ id: "shared", cwd: "/x", started: at },
			],
		});
		seedQuest(state(), "Elsewhere", {
			sessions: [
				{ id: "moved", cwd: "/y", started: at },
				{ id: "shared", cwd: "/y", started: at },
			],
		});
		const [found] = standingIn(state().questsRoot);
		expect(found?.sessions.map(({ id, status }) => `${id} ${status}`)).toEqual([
			"ended active",
			"shared active",
		]);
		expect([...(found?.conflicted ?? [])]).toEqual(["shared"]);
	});
});
