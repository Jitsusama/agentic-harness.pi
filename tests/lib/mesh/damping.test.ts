/**
 * Damping: a peer's limits on the attention messages deserve.
 */
import { describe, expect, it } from "vitest";
import type { Heed } from "../../../lib/mesh/attention.ts";
import {
	caughtUp,
	createDamper,
	HOUR_MS,
	MOST_CAUGHT_UP,
	MOST_IN_FULL_FROM_ONE,
	MOST_PUT_FROM_ONE,
	MOST_REPLY_DEPTH,
} from "../../../lib/mesh/damping.ts";
import { ALL } from "../../../lib/mesh/group.ts";
import type { Message } from "../../../lib/mesh/message.ts";

function message(over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id: "1-WCJQSG-7-aaaaaaaa",
		at: "2026-10-22T04:00:00.000Z",
		from: "WCJQSG",
		to: ["@LUQ49E"],
		// A finding: a question is never damped (see the questions' own test).
		intent: "finding",
		text: "who has qemu?",
		pid: 7,
		...over,
	};
}

const turn: Heed = { attention: "turn", why: "sent to this peer" };
const act: Heed = { attention: "act", why: "sent to this peer" };
const at = 10 * HOUR_MS;

describe("a peer's turns", () => {
	it("are started by an awaited answer unless too deep or said already", () => {
		const damper = createDamper();
		const awaited: Heed = { ...turn, awaited: true };
		const answer = message({ intent: "fyi", text: "I do." });

		expect(damper.damp(answer, awaited, 1, at)).toEqual(awaited);
		expect(
			damper.damp(answer, awaited, MOST_REPLY_DEPTH + 1, at).attention,
		).toBe("note");
		damper.handed([answer], at);
		const said = message({
			id: "2-WCJQSG-7-bbbbbbbb",
			intent: "fyi",
			text: "I do.",
		});
		expect(damper.damp(said, awaited, 1, at).attention).toBe("glance");
	});

	it("are never started by an answer too deep in its thread", () => {
		const damper = createDamper();
		const finding = message({ intent: "finding" });
		expect(damper.damp(finding, act, MOST_REPLY_DEPTH, at)).toEqual(act);
		expect(damper.damp(finding, act, MOST_REPLY_DEPTH + 1, at)).toEqual({
			attention: "note",
			why: "sent to this peer, an answer too deep in its thread",
		});
	});

	it("are always started by a question, however deep or repeated", () => {
		// 23:20, 2026-10-25: the orchestrator's question to one idle peer
		// sat unstarted as an answer too deep in its thread.
		const damper = createDamper();
		const asked = message({ intent: "question" });
		damper.handed([asked], at);
		const again = message({ id: "2-WCJQSG-7-bbbbbbbb", intent: "question" });

		expect(damper.damp(again, turn, MOST_REPLY_DEPTH + 5, at)).toEqual(turn);
	});

	it("are started by a hold put to this peer however deep its thread", () => {
		const damper = createDamper();
		const held: Heed = { ...turn, addressed: true };
		const hold = message({ intent: "hold", text: "hold builds" });

		expect(damper.damp(hold, held, MOST_REPLY_DEPTH + 1, at)).toEqual(held);
	});
});

describe("a repeat", () => {
	it("is a glance when its sender already said it within the hour", () => {
		const damper = createDamper();
		damper.handed([message()], at);

		const again = message({
			id: "2-WCJQSG-7-bbbbbbbb",
			text: " Who has  QEMU? ",
		});
		expect(damper.damp(again, turn, 0, at)).toEqual({
			attention: "glance",
			why: "sent to this peer, said already",
		});
		expect(damper.damp(message({ from: "P9R1KI" }), turn, 0, at)).toEqual(turn);
		expect(damper.damp(again, turn, 0, at + HOUR_MS)).toEqual(turn);
	});

	it("is not the same message handed again, as one let go comes back", () => {
		const damper = createDamper();
		damper.recover([{ at, from: "P9R1KI", text: "why?", id: "3-P9R1KI" }]);
		damper.handed([message()], at);

		expect(damper.damp(message(), act, 0, at)).toEqual(act);
		const back = message({ id: "3-P9R1KI", from: "P9R1KI", text: "why?" });
		expect(damper.damp(back, act, 0, at)).toEqual(act);
	});
});

describe("a sender's news", () => {
	const note: Heed = { attention: "note", why: "about this peer's work" };
	const fyi = (over: Partial<Message> = {}) =>
		message({ id: "9-WCJQSG-7-ffffffff", intent: "fyi", ...over });
	const many = (from: string, round = "") =>
		Array.from({ length: MOST_IN_FULL_FROM_ONE }, (_, one) =>
			message({
				id: `${one}${round}-${from}-7-aaaaaaaa`,
				from,
				text: `n${one}${round}`,
			}),
		);

	it("is a glance once its sender has had the hour's in full", () => {
		const damper = createDamper();
		damper.handed(many("WCJQSG").slice(1), at);

		expect(damper.damp(fyi(), note, 0, at)).toEqual(note);
		damper.handed(many("WCJQSG").slice(0, 1), at);
		expect(damper.damp(fyi(), note, 0, at)).toEqual({
			attention: "glance",
			why: "about this peer's work, the hour's news from WCJQSG spent",
		});
		expect(damper.damp(fyi({ from: "P9R1KI" }), note, 0, at)).toEqual(note);
		expect(damper.damp(fyi({ intent: "question" }), note, 0, at)).toEqual(note);
		const awaited: Heed = { ...note, awaited: true };
		expect(damper.damp(fyi(), awaited, 0, at)).toEqual(awaited);
		expect(damper.damp(fyi(), note, 0, at + HOUR_MS)).toEqual(note);
	});

	// Two cells blocked on each other wake each other with fresh news,
	// none of it in a thread, so this cap is what slows their exchange to
	// its count of wakes an hour each way; it doesn't end it.
	it("caps the news that wakes a peer blocked on its sender", () => {
		const damper = createDamper();
		damper.handed(many("WCJQSG"), at);
		const unblocks: Heed = {
			attention: "turn",
			why: "from the peer this peer rests blocked on",
			unblocks: true,
		};

		expect(damper.damp(fyi(), unblocks, 0, at).attention).toBe("glance");
		expect(damper.damp(fyi(), unblocks, 0, at + HOUR_MS)).toEqual(unblocks);
	});

	it("still hands over whole an fyi its sender put to this peer", () => {
		const damper = createDamper();
		damper.handed(many("WCJQSG"), at);
		const put: Heed = {
			attention: "note",
			why: "sent to this peer",
			put: true,
		};

		expect(damper.damp(fyi(), put, 0, at)).toEqual(put);
	});

	// An idle orchestrator acts on what a session it leads lands, sent by
	// address: the cap is what bounds those turns from one session.
	it("starts nothing for one put to this peer past its sender's ten, read whole", () => {
		const damper = createDamper();
		damper.handed(many("WCJQSG"), at);
		const acts: Heed = {
			attention: "act",
			why: "news from a session it leads",
			put: true,
		};

		expect(damper.damp(fyi(), acts, 9, at)).toEqual({
			attention: "note",
			why: "news from a session it leads, the hour's turns from WCJQSG spent",
			put: true,
		});
	});

	it("glances at one put to this peer past the most a sender may put in an hour", () => {
		const damper = createDamper();
		for (let n = 0; n < MOST_PUT_FROM_ONE / MOST_IN_FULL_FROM_ONE; n += 1) {
			damper.handed(many("WCJQSG", `r${n}`), at);
		}
		const put: Heed = {
			attention: "note",
			why: "sent to this peer",
			put: true,
		};

		expect(damper.damp(fyi(), put, 0, at)).toEqual({
			attention: "glance",
			why: "sent to this peer, the hour's news from WCJQSG spent",
		});
		expect(damper.damp(fyi(), put, 0, at + HOUR_MS)).toEqual(put);
	});

	it("keeps the cap on wakes for one put to a peer blocked on its sender, read whole", () => {
		const damper = createDamper();
		damper.handed(many("WCJQSG"), at);
		const unblocks: Heed = {
			attention: "turn",
			why: "from the peer this peer rests blocked on",
			unblocks: true,
			put: true,
		};

		expect(damper.damp(fyi(), unblocks, 0, at)).toEqual({
			attention: "note",
			why: "from the peer this peer rests blocked on, the hour's turns from WCJQSG spent",
			put: true,
		});
	});

	it("counts what came before it in the same arrival, and each message once", () => {
		const damper = createDamper();
		const once = many("WCJQSG")[0] as Message;
		damper.handed(
			Array.from({ length: MOST_IN_FULL_FROM_ONE }, () => once),
			at,
		);

		expect(damper.damp(fyi(), note, 0, at)).toEqual(note);
		expect(damper.damp(fyi(), note, 0, at, many("WCJQSG")).attention).toBe(
			"glance",
		);
	});
});

describe("a long catch-up", () => {
	it("hands over in full only its newest, and what is the peer's own", () => {
		const note: Heed = { attention: "note", why: "about this peer's work" };
		const glance: Heed = { attention: "glance", why: "an fyi past its hour" };
		const caught = Array.from({ length: MOST_CAUGHT_UP + 5 }, (_, one) => ({
			message: message({ id: `${one}-WCJQSG-7-aaaaaaaa` }),
			heed: one === 1 ? glance : note,
			own: one === 0,
		}));

		const older = {
			attention: "glance",
			why: `${note.why}, older in a long catch-up`,
		};
		expect(caughtUp(caught)).toEqual([
			note,
			glance,
			older,
			older,
			older,
			...Array.from({ length: MOST_CAUGHT_UP }, () => note),
		]);
	});
});

describe("damping", () => {
	it("leaves alone what starts no turn", () => {
		const damper = createDamper();
		const note: Heed = { attention: "note", why: "about the whole machine" };
		const glance: Heed = { attention: "glance", why: "about another's work" };

		expect(damper.damp(message({ to: [ALL] }), note, 9, at)).toEqual(note);
		expect(damper.damp(message({ to: [ALL] }), glance, 9, at)).toEqual(glance);
	});
});
