/**
 * The two notes driven through pi's events: a line the person says,
 * typed at the window or sent from the launcher, after a stretch nobody
 * attended; and a turn that follows a change the session landed with
 * the Landed line still behind it.
 */

import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import {
	OWED_MESSAGE,
	PERSON_LINE_ENTRY,
	STALE_MESSAGE,
} from "../../../extensions/standing-widget/told.ts";
import {
	comeBack,
	goAway,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

/** A note the extension said to the model, and beside which turn. */
interface Said {
	customType: string;
	content: string;
	how: string | undefined;
}

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30);
const MINUTE = 60_000;

/** The entries a session kept, as its branch reads them back. */
function asBranch(entries: readonly object[]): unknown[] {
	return entries.map((entry) => ({ type: "custom", ...entry }));
}

/** A session with the extension loaded, on `branch`'s entries. */
function loaded(branch: unknown[] = []) {
	const handlers = new Map<string, Handler>();
	const entries: { customType: string; data: unknown }[] = [];
	const said: Said[] = [];
	const events = createEventBus();
	let idle = true;
	let execute: ((...args: unknown[]) => Promise<unknown>) | undefined;
	const pi = {
		on: (event: string, handler: Handler) => handlers.set(event, handler),
		registerTool: (tool: { execute: typeof execute }) => {
			execute = tool.execute;
		},
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ customType, data }),
		sendMessage: (
			message: { customType: string; content: string },
			options?: { deliverAs?: string },
		) =>
			said.push({
				customType: message.customType,
				content: message.content,
				how: options?.deliverAs,
			}),
		events,
	};
	standingWidget(pi as unknown as ExtensionAPI, {});
	// No terminal, so no strip is mounted: these cases are about notes.
	const ctx = {
		hasUI: true,
		mode: "rpc",
		isIdle: () => idle,
		sessionManager: { getBranch: () => branch },
		ui: { theme: plainTheme(), setWidget: () => undefined },
	};
	const fire = (event: string, payload: unknown = {}) =>
		handlers.get(event)?.(payload, ctx);
	return {
		entries,
		said,
		events,
		start: () => fire("session_start", { reason: "startup" }),
		/** The person types a line at the window. */
		types: () => fire("input", { source: "interactive", text: "hello" }),
		/** A line arrives that nobody typed, from `source`. */
		arrives: (source: string) => fire("input", { source, text: "hello" }),
		/** The person's words arrive from the launcher. */
		talks: () => events.emit(PERSON_TALKED, { intoRun: !idle }),
		/** A run begins and ends, as one a mesh message woke does. */
		runs: async () => {
			await fire("agent_start");
			await fire("agent_end", { messages: [] });
		},
		/** A run is under way, or none is. */
		busy: (now: boolean) => {
			idle = !now;
		},
		/** A turn of the run under way ends, and the next begins. */
		turn: async () => {
			await fire("turn_end");
			await fire("turn_start");
		},
		call: (params: object) =>
			execute?.("call-1", params, undefined, undefined, ctx),
		shutdown: () => fire("session_shutdown", { reason: "quit" }),
	};
}

/** The notes of one kind a session was told. */
const told = (session: { said: Said[] }, customType: string) =>
	session.said.filter((one) => one.customType === customType);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
});

/** Move the clock on by `minutes`. */
const later = (minutes: number) =>
	vi.setSystemTime(new Date(Date.now() + minutes * MINUTE));

describe("a line the person types", () => {
	it("is kept with its time and told nothing, as the first in a new session", async () => {
		const session = loaded();
		await session.start();

		await session.types();

		expect(session.said).toEqual([]);
		expect(session.entries).toEqual([
			{ customType: PERSON_LINE_ENTRY, data: { at: START.getTime() } },
		]);
	});

	it("is told to open with the standing an hour after their last, with the strip as it reads", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		await session.call({ landed: "the fence fix" });
		later(60);

		await session.types();

		const [note, ...rest] = told(session, OWED_MESSAGE);
		expect(rest).toEqual([]);
		expect(note?.how, "idle, so it goes with the turn the line starts").toBe(
			"nextTurn",
		);
		expect(note?.content).toContain(
			"The person last said a line here 60 minutes ago. Open your reply with where things stand",
		);
		expect(note?.content).toContain("Landed: the fence fix (said 14:30)");
	});

	it("is told nothing a minute short of the hour", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		later(59);

		await session.types();

		expect(session.said).toEqual([]);
	});

	it("is told once: the line after it is a minute old, not an hour", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		later(90);
		await session.types();
		later(1);

		await session.types();

		expect(told(session, OWED_MESSAGE)).toHaveLength(1);
	});

	it("is told into the run under way when one is", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		later(120);
		session.busy(true);

		await session.types();

		expect(told(session, OWED_MESSAGE)[0]?.how).toBe("steer");
	});

	it("is told work ran while they were away, ten minutes after they last spoke", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		goAway("carry on");
		later(5);
		await session.runs();
		comeBack();
		later(5);

		await session.types();

		expect(told(session, OWED_MESSAGE)[0]?.content).toContain(
			"10 minutes ago, and work ran here while they were away.",
		);
	});

	it("is told of an absence once: their next line starts a stretch of its own", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		goAway("carry on");
		await session.runs();
		comeBack();
		later(15);
		await session.types();
		later(15);

		await session.types();

		expect(told(session, OWED_MESSAGE)).toHaveLength(1);
	});

	it("is told nothing as a second thought, a minute after saying they were off", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		goAway("carry on");
		await session.runs();
		later(1);

		await session.types();

		expect(session.said).toEqual([]);
	});

	it("is told nothing of an absence in which nothing ran", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		goAway();
		later(20);
		comeBack();

		await session.types();

		expect(session.said).toEqual([]);
	});

	it("is told after a park or a reload, from the line kept before it", async () => {
		const first = loaded();
		await first.start();
		await first.types();
		later(180);
		const again = loaded(asBranch(first.entries));
		await again.start();

		await again.types();

		expect(told(again, OWED_MESSAGE)[0]?.content).toContain(
			"last said a line here 3 hours ago",
		);
	});

	it("is told, as the first in a session that has run for an hour unattended", async () => {
		const session = loaded();
		await session.start();
		await session.runs();
		later(75);

		await session.types();

		expect(told(session, OWED_MESSAGE)[0]?.content).toMatch(
			/^The person has said nothing here until now\. /,
		);
	});
});

describe("a line nobody typed", () => {
	it.each(["extension", "rpc"])(
		"from %s is no line of the person's: nothing kept, nothing told",
		async (source) => {
			const session = loaded();
			await session.start();
			await session.types();
			later(120);

			await session.arrives(source);

			expect(session.said).toEqual([]);
			expect(session.entries).toHaveLength(1);
		},
	);
});

describe("the person's words from the launcher", () => {
	it("are a line of theirs: kept, and told to open with the standing after an hour", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		later(61);

		session.talks();

		const [note] = told(session, OWED_MESSAGE);
		expect(
			note?.how,
			"kept by an idle session for the turn the words start",
		).toBe("steer");
		expect(note?.content).toContain("61 minutes ago");
		expect(session.entries.at(-1)).toEqual({
			customType: PERSON_LINE_ENTRY,
			data: { at: START.getTime() + 61 * MINUTE },
		});
	});

	it("reset the hour as a typed line does", async () => {
		const session = loaded();
		await session.start();
		session.talks();
		later(30);

		await session.types();

		expect(session.said).toEqual([]);
	});

	it("are heard no more once the session has shut down", async () => {
		const session = loaded();
		await session.start();
		await session.types();
		later(120);
		await session.shutdown();

		session.talks();

		expect(session.said).toEqual([]);
		expect(session.entries).toHaveLength(1);
	});
});

describe("a change the session landed", () => {
	const merged = {
		ref: "agentic-harness.pi#2814",
		what: "Start a Review Round When It Is Asked",
		url: "https://github.com/Jitsusama/agentic-harness.pi/pull/2814",
	};

	it("is told to the second turn after it, when the Landed line is still behind", async () => {
		const session = loaded();
		await session.start();
		await session.call({ landed: "the fence fix" });
		later(10);
		sayLanded(session.events, merged);

		await session.turn();
		expect(
			told(session, STALE_MESSAGE),
			"the session has had no turn of its own to set the line yet",
		).toEqual([]);
		await session.turn();

		const [note, ...rest] = told(session, STALE_MESSAGE);
		expect(rest).toEqual([]);
		expect(note?.how).toBe("steer");
		expect(note?.content).toBe(
			'agentic-harness.pi#2814 landed at 14:40 (Start a Review Round When It Is Asked), and the strip\'s Landed line was last said at 14:30 ("the fence fix"). Set it with standing, in a few plain words the person reads at a glance.',
		);
	});

	it("is told once, however many turns follow", async () => {
		const session = loaded();
		await session.start();
		sayLanded(session.events, merged);

		await session.turn();
		await session.turn();
		await session.turn();
		await session.turn();

		expect(told(session, STALE_MESSAGE)).toHaveLength(1);
	});

	it("is told to nobody once the session set the Landed line after it", async () => {
		const session = loaded();
		await session.start();
		sayLanded(session.events, merged);
		await session.turn();
		later(1);
		await session.call({ landed: "no-wait review rounds" });

		await session.turn();
		await session.turn();

		expect(session.said).toEqual([]);
	});

	it("is still told where only another line was set after it", async () => {
		const session = loaded();
		await session.start();
		sayLanded(session.events, merged);
		await session.turn();
		later(1);
		await session.call({ now: "the next change" });

		await session.turn();

		expect(told(session, STALE_MESSAGE)[0]?.content).toContain(
			"the strip's Landed line says nothing",
		);
	});

	it("tells of the newest when two landed before a turn was told", async () => {
		const session = loaded();
		await session.start();
		sayLanded(session.events, merged);
		await session.turn();
		later(3);
		sayLanded(session.events, { ...merged, ref: "agentic-harness.pi#2811" });

		await session.turn();
		await session.turn();

		expect(told(session, STALE_MESSAGE).map((one) => one.content)).toEqual([
			expect.stringContaining("agentic-harness.pi#2811 landed at 14:33"),
		]);
	});

	it("says nothing of a ticked plan item, which has no page", async () => {
		const session = loaded();
		await session.start();
		sayLanded(session.events, {
			ref: "PLAN-20261203-DQS157#3",
			what: "the gate asks for a check",
		});

		await session.turn();
		await session.turn();

		expect(session.said).toEqual([]);
	});

	it("is heard no more once the session has shut down", async () => {
		const session = loaded();
		await session.start();
		await session.shutdown();
		sayLanded(session.events, merged);

		await session.turn();
		await session.turn();

		expect(session.said).toEqual([]);
	});
});
