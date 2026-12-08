/**
 * A peer as an orchestrator, or as a session one leads: what it is told
 * as its sessions find, land and end, what keeps it from parking, and
 * what wakes it.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { GLANCE } from "../../../extensions/mesh-workflow/delivery.ts";
import { QUEST_CONCLUDED } from "../../../lib/internal/quest/fields/concluded.ts";
import { SESSION_ON_NO_MODEL } from "../../../lib/internal/session/no-model.ts";
import { PARK_ASK } from "../../../lib/internal/session/park.ts";
import { WAKERS_ASK } from "../../../lib/internal/session/wakers.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { SAID_BY_THE_MESH } from "../../../lib/mesh/unanswered.ts";
import {
	caughtUp,
	fixture,
	fromElsewhere,
	onQuest,
	peer,
	send,
	sentOut,
	session,
	startSession,
} from "./support/mesh.ts";

/**
 * This peer as the orchestrator of its quest, 7M6JKG, with 85PKB2 a
 * session it leads, in the state given.
 */
function leading(state: "listening" | "parked" = "listening") {
	orchestratingQuest();
	createPresences(join(fixture.paths.mesh, "presence")).publish({
		session: "session-l",
		addresses: ["85PKB2"],
		groups: ["#orchestration/7m6jkg"],
		orchestratedBy: "7M6JKG",
		state,
		worksOn: "",
		owns: [],
		busy: false,
		at: new Date().toISOString(),
	});
}

/** The fixture's quest, 7M6JKG, made one that orchestrates the quests below it. */
function orchestratingQuest() {
	onQuest();
	writeFileSync(
		join(fixture.paths.quests, "QEST-20261021-7M6JKG", "README.md"),
		"---\nid: QEST-20261021-7M6JKG\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# QEST-20261021-7M6JKG\n",
	);
}

describe("an orchestrator", () => {
	it("tells the orchestrator when a quest or document ends", async () => {
		onQuest();
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
			"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# QEST-20261021-5GV2AH\n",
		);
		const { emit } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		emit(QUEST_CONCLUDED, {
			how: "concluded",
			ids: ["PLAN-20261021-AAAAAA"],
			said: "Now concluded on plan PLAN-20261021-AAAAAA (The Plan).",
		});

		const told = transport.read(transport.ids().at(-1) ?? "");
		expect(told).toMatchObject({ to: ["@5GV2AH"], intent: "fyi" });
		expect(told?.text).toContain("PLAN-20261021-AAAAAA concluded");
		expect(told?.text).toContain("(The Plan)");
	});

	it("tells an orchestrator nothing once it has stopped this peer", async () => {
		onQuest();
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
			"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# QEST-20261021-5GV2AH\n",
		);
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-o",
			addresses: ["5GV2AH"],
			groups: ["#orchestration/5gv2ah"],
			stops: [{ address: "7M6JKG", at: new Date().toISOString() }],
			worksOn: "",
			owns: [],
			busy: false,
			at: new Date().toISOString(),
		});
		const { emit } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		emit(QUEST_CONCLUDED, { how: "concluded", ids: ["X"], said: "Done." });

		expect(transport.ids()).toEqual([]);
	});

	it("glances, as an orchestrator, at an fyi naming what its sender's presence says it landed", async () => {
		orchestratingQuest();
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-l",
			addresses: ["85PKB2"],
			groups: ["#orchestration/7m6jkg"],
			landings: [
				{
					at: new Date().toISOString(),
					ref: "agentic-harness.pi#920",
					what: "Carry Background Jobs Across a Rollover",
				},
			],
			worksOn: "",
			owns: [],
			busy: false,
			at: new Date().toISOString(),
		});
		const { sent, entries } = await startSession();

		fromElsewhere({ to: ["@7M6JKG"], from: "85PKB2", text: "#920 is merged." });
		fromElsewhere({ to: ["@7M6JKG"], from: "85PKB2", text: "#921 is merged." });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(JSON.stringify(sent[0]?.message.content)).toContain("#921");
		expect(entries.find((entry) => entry.type === GLANCE)).toMatchObject({
			data: {
				message: { text: "#920 is merged." },
				why: "status its sender's presence already carries",
			},
		});
	});

	it("takes one turn, as an idle orchestrator, for a burst of what its sessions find and land", async () => {
		leading();
		const { sent } = await startSession({}, { isIdle: () => true });

		fromElsewhere({ to: ["@7M6JKG"], from: "85PKB2", text: "#920 is merged." });
		fromElsewhere({
			to: ["@7M6JKG"],
			from: "85PKB2",
			intent: "finding",
			text: "the launcher drops a landing's url",
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: true });
		expect(sent[0]?.message.content).toContain("#920");
		expect(sent[0]?.message.content).toContain("landing's url");
	});

	// A session takes a pivot up unanswered, and one that can't asks its
	// orchestrator a question re the pivot. Sessions still on the old ask
	// ack each pivot with news, which waits for the next turn, so a burst
	// of acks wakes nobody.
	it("takes a turn, as an idle orchestrator, only for a session that can't take up its pivot", async () => {
		leading();
		const { sent, tools } = await startSession({}, { isIdle: () => true });
		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();
		const about = (text: string) =>
			sent.filter(({ message }) =>
				JSON.stringify(message.content).includes(text),
			);

		fromElsewhere({
			to: ["@7M6JKG"],
			from: "85PKB2",
			re: pivot?.id,
			text: "Taken up: the cap.",
		});
		await vi.waitFor(() => expect(about("Taken up")).toHaveLength(1));
		expect(about("Taken up")[0]?.options).toEqual({ triggerTurn: false });

		fromElsewhere({
			to: ["@7M6JKG"],
			from: "4UHC5Q",
			re: pivot?.id,
			intent: "question",
			text: "Can't take it up: the cap waits on a review. May it wait?",
		});
		await vi.waitFor(() => expect(about("waits on a review")).toHaveLength(1));
		expect(about("waits on a review")[0]?.options).toEqual({
			triggerTurn: true,
		});
	});

	it("starts no turn for a finding from a session it does not lead", async () => {
		leading();
		const { sent } = await startSession({}, { isIdle: () => true });

		fromElsewhere({
			to: ["@7M6JKG"],
			from: "4UHC5Q",
			intent: "finding",
			text: "your node socket moved",
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: false });
	});

	it("refuses, as an orchestrator, to park while a session it leads is at work", async () => {
		leading();
		const { emit } = await startSession();
		await caughtUp(emit);
		const ask = { session, refusals: [] as string[] };

		emit(PARK_ASK, ask);
		expect(ask.refusals).toEqual(["sessions it leads are at work (85PKB2)"]);

		leading("parked");
		const later = { session, refusals: [] as string[] };
		emit(PARK_ASK, later);
		expect(later.refusals).toEqual([]);
	});

	// WCJQSG, 11 November [0de9accb]: an orchestrator of thirty sessions
	// is never without one at work, so it never took a new install.
	it("lets an orchestrator start again in place while sessions it leads work", async () => {
		leading();
		const { emit } = await startSession();
		const ask = { session, refusals: [] as string[], restart: true };

		emit(PARK_ASK, ask);
		expect(ask.refusals, "a restart loses none of their findings").toEqual([]);
	});

	// A run stepping off as its host drains is woken as it parks, so it
	// goes on in the next start as soon as a restart would.
	it("lets an orchestrator step off mid-run, woken as it parks, while sessions it leads work", async () => {
		leading();
		const { emit } = await startSession();
		const ask = { session, refusals: [] as string[], goesOn: true };

		emit(PARK_ASK, ask);
		expect(ask.refusals).toEqual([]);
	});

	// The same evening it named RCTRF8 twice, one of its two sessions long
	// crashed, and 6TMMZY, a quest concluded before that morning's boot.
	it("names only the sessions it leads that still run, each once", async () => {
		leading();
		const publish = (name: string, ended: boolean) =>
			createPresences(join(fixture.paths.mesh, "presence")).publish({
				session: name,
				addresses: [ended ? "6TMMZY" : "85PKB2"],
				groups: ["#orchestration/7m6jkg"],
				orchestratedBy: "7M6JKG",
				state: "listening",
				worksOn: "",
				owns: [],
				busy: false,
				at: new Date().toISOString(),
				...(ended ? { owner: { pid: process.pid, startedAt: 1 } } : {}),
			});
		publish("session-l2", false);
		publish("session-gone", true);
		const { emit } = await startSession();
		await caughtUp(emit);
		const ask = { session, refusals: [] as string[] };

		emit(PARK_ASK, ask);
		expect(ask.refusals, "one live address, named once").toEqual([
			"sessions it leads are at work (85PKB2)",
		]);
	});

	it("names, as an orchestrator, the sessions it leads at work as what will wake it", async () => {
		leading();
		const { emit } = await startSession();
		const ask = { session, wakers: [] as string[] };

		emit(WAKERS_ASK, ask);
		expect(ask.wakers).toEqual(["sessions it leads are at work (85PKB2)"]);
	});

	it("tells the orchestrator once, as a finding, when its session is on no model", async () => {
		onQuest();
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
			"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# QEST-20261021-5GV2AH\n",
		);
		const lost = {
			when: "start",
			model: "proxied/faux-1",
			why: "its provider has no auth configured",
		};
		const { emit } = await startSession(
			{},
			{},
			[],
			undefined,
			undefined,
			(early) => early(SESSION_ON_NO_MODEL, lost),
		);
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		emit(SESSION_ON_NO_MODEL, { ...lost, when: "before a turn" });

		expect(transport.ids()).toHaveLength(1);
		const told = transport.read(transport.ids()[0] ?? "");
		expect(told).toMatchObject({ to: ["@5GV2AH"], intent: "finding" });
		expect(told?.text).toContain("on no model");
		expect(told?.text).toContain(
			"proxied/faux-1, which can't be set back: its provider has no auth configured.",
		);
		// By this the unanswered view knows the line for none of the peer's.
		expect(told?.text).toContain(`${told?.from}${SAID_BY_THE_MESH}`);
	});

	it("tells nobody a session is on no model when no orchestrator is above its quest", async () => {
		onQuest();
		const { emit } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		emit(SESSION_ON_NO_MODEL, { when: "before a turn" });

		expect(transport.ids()).toEqual([]);
	});

	// A session in a part of the pivot's group hears the pivot, so it is
	// counted among those it reached (#2315's round, F9).
	it("counts a session hearing a pivot's group through a part of it", async () => {
		leading();
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-p",
			addresses: ["4UHC5Q"],
			groups: ["#orchestration/7m6jkg/cap"],
			worksOn: "",
			owns: [],
			busy: false,
			at: new Date().toISOString(),
		});
		const { tools } = await startSession();

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");

		expect(
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text,
		).toMatch(/\n {2}not yet: [^\n]*4UHC5Q/);
	});

	// A paused session may name no address, and is still counted as one
	// the pivot hasn't yet turned, so two such never read as nobody.
	it("says who a pivot hasn't turned yet, counting the sessions naming no address", async () => {
		leading();
		for (const one of ["session-m", "session-n"]) {
			createPresences(join(fixture.paths.mesh, "presence")).publish({
				session: one,
				addresses: [],
				groups: ["#orchestration/7m6jkg"],
				orchestratedBy: "7M6JKG",
				worksOn: "",
				owns: [],
				busy: false,
				at: new Date().toISOString(),
			});
		}
		const { tools } = await startSession();
		const readBack = async () =>
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();

		expect(await readBack()).toContain(
			"\n  not yet: 85PKB2 and 2 peers naming no address",
		);
		fromElsewhere({
			from: "85PKB2",
			to: ["@7M6JKG"],
			re: pivot?.id,
			intent: "question",
			text: "Can't take it up: the cap waits on a review.",
		});
		const answered = await readBack();
		expect(answered).toContain("\n  can't take it up: 85PKB2, last in [");
		expect(answered).toContain("]; not yet: 2 peers naming no address");
	});

	// A session on another machine keeps its read marker there, and no
	// longer answers a pivot it takes up, so here it can't be told apart
	// from one that hasn't had it (#2315's round j207, F21).
	it("says a pivot's take-up on another machine is unknown, not yet to come", async () => {
		leading();
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-v",
			addresses: ["VM0001"],
			groups: ["#orchestration/7m6jkg"],
			orchestratedBy: "7M6JKG",
			machine: "cloud-1",
			worksOn: "",
			owns: [],
			busy: false,
			at: new Date().toISOString(),
		});
		const { tools } = await startSession();

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const read =
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		expect(read).toContain(
			"not yet: 85PKB2; unknown, on another machine: VM0001",
		);
	});

	// Sessions still on the old ask ack every pivot with an fyi until they
	// reload, and a landing may answer one: either shows its sender has the
	// pivot, even on another machine, and neither says it can't take it up
	// (#2315's stack round, F12 and F10).
	it("counts an fyi re a pivot as having it, wherever its sender runs, never as a refusal", async () => {
		leading();
		createPresences(join(fixture.paths.mesh, "presence")).publish({
			session: "session-v",
			addresses: ["VM0001"],
			groups: ["#orchestration/7m6jkg"],
			orchestratedBy: "7M6JKG",
			machine: "cloud-1",
			worksOn: "",
			owns: [],
			busy: false,
			at: new Date().toISOString(),
		});
		const { tools } = await startSession();

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();
		for (const from of ["85PKB2", "VM0001"]) {
			fromElsewhere({
				from,
				to: ["@7M6JKG"],
				re: pivot?.id,
				intent: "fyi",
				text: "Taken up.",
			});
		}
		const read =
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		expect(read, "both have it").toMatch(/\n {2}has it: 85PKB2, VM0001$/m);
		expect(read, "an ack is no refusal").not.toContain("can't take it up");
	});

	// A pivot is taken up, not answered, so a proposal re one reads as its
	// sender's word, and a question under that proposal as no refusal.
	it("reads a proposal re a pivot as its sender's word, and a question under it as no refusal", async () => {
		leading();
		const { tools } = await startSession();

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();
		const proposed = fromElsewhere({
			from: "85PKB2",
			to: ["@7M6JKG"],
			re: pivot?.id,
			intent: "fyi",
			text: "Taken up, as proposed.",
			proposes: true,
		});
		fromElsewhere({
			from: "VM0001",
			to: ["@85PKB2"],
			re: proposed.id,
			intent: "question",
			text: "which cap?",
		});
		const read =
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		expect(read).toMatch(/\n {2}has it: 85PKB2$/m);
		expect(read).not.toContain("can't take it up");
	});

	// Each sender's latest word re a pivot decides: one that asked and then
	// took it up has it, and a hold puts it off as a question does
	// (#2408's round, F1, F7, F12, F16 and F17).
	it("reads each sender's latest word re a pivot, a hold as a refusal and a take-up after an ask as having it", async () => {
		leading();
		const { tools } = await startSession();
		const readBack = async () =>
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();
		const word = (intent: "question" | "hold" | "fyi", text: string) =>
			fromElsewhere({
				from: "85PKB2",
				to: ["@7M6JKG"],
				re: pivot?.id,
				intent,
				text,
			});

		word("hold", "Holding the cap: it waits on a review.");
		const held = await readBack();
		expect(held, "a hold puts the pivot off").toContain(
			"\n  can't take it up: 85PKB2, last in [",
		);
		expect(held, "a hold isn't taking it up").not.toContain("has it");

		word("fyi", "The review landed; the cap is taken up.");
		const taken = await readBack();
		expect(taken, "a take-up after a hold has it").toMatch(
			/\n {2}has it: 85PKB2$/m,
		);
		expect(taken, "an earlier hold no longer refuses").not.toContain(
			"can't take it up",
		);

		word("question", "Can't keep the cap: who owns the review?");
		expect(
			await readBack(),
			"a question after a take-up refuses again",
		).toContain("\n  can't take it up: 85PKB2, last in [");
	});

	// From 08:00 on 26 November the four busiest hubs heard 391 answers to
	// their pivots in a day; a read marker already says who has one, so a
	// session takes a pivot up without answering it.
	it("says who has a pivot by read marker, with no answer and no receipt line besides", async () => {
		leading();
		const { tools } = await startSession();
		const readBack = async () =>
			(await tools.get("mesh_read")?.execute("call-2", {}))?.content[0]?.text ??
			"";

		await send(tools, "#orchestration/7m6jkg", "pivot", "Take up the cap.");
		const [pivot] = sentOut();
		folderTransport(join(fixture.paths.mesh, "messages")).markRead(
			"85PKB2",
			pivot?.id ?? "",
		);

		const read = await readBack();
		expect(read, "has it, and is not waited on besides").toMatch(
			/\n {2}has it: 85PKB2$/m,
		);
		expect(read, "the receipt line is left to the pivot's state").not.toContain(
			"85PKB2 has it",
		);
		expect(read, "nobody refused it").not.toContain("can't take it up");

		// A session asks about a pivot it can't take up only once it has
		// read it, so its question comes with its marker past the pivot: it
		// reads as refused, and as neither having it nor waiting on it.
		fromElsewhere({
			from: "85PKB2",
			to: ["@7M6JKG"],
			re: pivot?.id,
			intent: "question",
			text: "Can't take it up: the cap waits on a review.",
		});
		const refused = await readBack();
		expect(refused).toContain("\n  can't take it up: 85PKB2, last in [");
		expect(refused, "an answerer has more than the pivot").not.toContain(
			"has it",
		);
		expect(refused, "an answerer waits on nothing").not.toContain("not yet");
	});

	// The miss of 16 November at 22:26: the person said "I want it
	// posted", and the review cell was told to post no approval or block,
	// which he never asked (unasked-limits.ts). On 7 December a pivot
	// carrying a rule of his was refused over one sentence saying what
	// the rule didn't loosen, a turn lost while he watched: so the order
	// goes, and its sender is told which sentence to mend.
	it("sends a pivot or question narrowing a verdict the person didn't limit, and says which sentence to mend", async () => {
		leading();
		const { tools } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));
		const unasked =
			"Post it in Joel's name. Post no approval or block that Joel didn't ask for: a comment review.";

		for (const intent of ["pivot", "question"]) {
			const sent = await send(tools, "85PKB2", intent, unasked);
			expect(sent, intent).toMatch(/^Sent as /);
			expect(sent, intent).toContain(
				"It limits a verdict the person didn't ask to limit (\"Post no approval or block that Joel didn't ask for: a comment review.\")",
			);
			expect(sent, "how a send is replaced").toContain("`supersedes`");
		}
		expect(transport.ids()).toHaveLength(2);

		for (const [intent, sourced] of [
			[
				"pivot",
				"Post it in Joel's name, approving or blocking as it deserves.",
			],
			["pivot", 'Post no approval: Joel said "a comment only on this one".'],
			["fyi", unasked],
		] as const) {
			expect(
				await send(tools, "85PKB2", intent, sourced),
				sourced,
			).not.toContain("limits a verdict");
		}
		expect(transport.ids()).toHaveLength(5);
	});

	it("lets a led session's question limit a verdict, which is no orchestrator's order", async () => {
		onQuest();
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
			"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\norchestrator: true\n---\n# QEST-20261021-5GV2AH\n",
		);
		peer("session-o", ["5GV2AH"], []);
		const { tools } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		const sent = await send(
			tools,
			"orchestrator",
			"question",
			"I'll post no approval or block on it, only a comment.",
		);

		expect(transport.ids()).toHaveLength(1);
		expect(sent, "no order of an orchestrator's").not.toContain(
			"limits a verdict",
		);
	});

	it("tells nobody of an ending when no orchestrator is above the quest", async () => {
		onQuest();
		const { emit } = await startSession();
		const transport = folderTransport(join(fixture.paths.mesh, "messages"));

		emit(QUEST_CONCLUDED, { how: "retired", ids: ["X"], said: "Retired." });

		expect(transport.ids()).toEqual([]);
	});
});
