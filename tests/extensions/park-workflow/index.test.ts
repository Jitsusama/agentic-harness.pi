/**
 * Park Workflow as pi loads it: the pi a restart in place became takes
 * back the park that restart said, before any session starts.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import parkWorkflow from "../../../extensions/park-workflow/index.ts";
import { PERSON_SPOKE } from "../../../extensions/park-workflow/spoke.ts";
import { LOOK_EVERY_MS } from "../../../extensions/park-workflow/watch.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import {
	BACKGROUND_PARK_AFTER_MS,
	PARK_AFTER_MS,
	PARK_SAID_ENV,
	PARKED_ENV,
	parkSwitch,
	WAKE_ENV,
	writeParked,
} from "../../../lib/internal/session/park.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { installTestHost } from "../../support/session-host.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";

let folder: string;
let parked: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "park-load-"));
	parked = join(folder, "held.parked");
	// Its holder runs this very process, and its park is said.
	writeFileSync(
		join(folder, "held.json"),
		JSON.stringify({ pid: process.pid }),
	);
	writeFileSync(parked, "");
	vi.stubEnv(WAKE_ENV, join(folder, "held.wake"));
	vi.stubEnv(PARKED_ENV, parked);
	vi.stubEnv("XDG_STATE_HOME", join(folder, "state"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true, force: true });
});

describe("park workflow as it loads", () => {
	it("takes back the park a restart in place of this process said", () => {
		vi.stubEnv(PARK_SAID_ENV, String(process.pid));

		parkWorkflow(fakePi());

		expect(existsSync(parked), "up again, it hasn't parked").toBe(false);
		expect(process.env[PARK_SAID_ENV], "forgotten").toBe(undefined);
	});

	/** The workflow loaded and its session started, as one that may park. */
	const started = async (wake = true, loaded?: ReturnType<typeof fakePi>) => {
		if (!wake) vi.stubEnv(WAKE_ENV, "");
		const pi = loaded ?? fakePi();
		if (!loaded) parkWorkflow(pi);
		const ctx = {
			hasUI: true,
			cwd: folder,
			isIdle: () => true,
			hasPendingMessages: () => false,
			shutdown: () => undefined,
			ui: { getEditorText: () => "" },
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () => join(folder, "session.jsonl"),
			},
		};
		const say = async (event: string, data: unknown = {}) => {
			for (const handler of pi.recorded.handlers.get(event) ?? []) {
				await handler(data, ctx);
			}
		};
		await say("session_start");
		return { pi, say };
	};
	/** A background host no window views, on Linux: where a line is weighed. */
	const background = () => {
		vi.spyOn(process, "platform", "get").mockReturnValue("linux");
		const host = installTestHost("one-background");
		host.host.park = () => undefined;
		host.host.viewed = () => false;
		return {
			dispose: () => {
				host.dispose();
				vi.restoreAllMocks();
			},
		};
	};
	const spoken = (pi: ReturnType<typeof fakePi>) =>
		pi.recorded.entries
			.filter((entry) => entry.customType === PERSON_SPOKE)
			.map((entry) => entry.data);

	it("keeps in the session's log that its person wrote to it, typed or sent from the launcher, and nothing a machine sent", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		const host = background();
		const { pi, say } = await started();
		try {
			await say("input", { source: "extension", text: "a peer's message" });
			for (const source of ["interactive", "rpc"]) {
				await say("input", {
					source,
					text: "[Automated message, no human input: a job is reporting.]",
				});
				await say("input", {
					source,
					text: "[Kp0l6a is asking from outside this window: answer first.]\n\ncarry on",
				});
			}
			await say("input", { source: "extension", text: "where are we at?" });
			expect(spoken(pi), "nothing a machine sent").toEqual([]);

			await say("input", { source: "interactive", text: "where are we at?" });
			await say("input", { source: "rpc", text: "and the deploy?" });
			pi.events.emit(PERSON_TALKED, { at: "2026-12-05T04:40:00.000Z" });
			pi.events.emit(PERSON_TALKED, { at: "no time at all" });
			expect(spoken(pi), "one entry for lines within five minutes").toEqual([
				{ at: "2026-12-05T04:53:00.000Z" },
			]);

			vi.setSystemTime(Date.parse("2026-12-05T04:58:00.000Z"));
			await say("input", { source: "rpc", text: "opened from the launcher" });
			vi.setSystemTime(Date.parse("2026-12-05T05:04:00.000Z"));
			pi.events.emit(PERSON_TALKED, { at: "2026-12-05T05:03:00.000Z" });
			expect(spoken(pi), "and one for each five minutes on").toEqual([
				{ at: "2026-12-05T04:53:00.000Z" },
				{ at: "2026-12-05T04:58:00.000Z" },
				{ at: "2026-12-05T05:03:00.000Z" },
			]);
		} finally {
			await say("session_shutdown");
			host.dispose();
			vi.useRealTimers();
		}
	});

	it("keeps nothing in the log of a session whose parking weighs no line, as a plain pi's", async () => {
		const { pi, say } = await started();

		await say("input", { source: "interactive", text: "where are we at?" });
		pi.events.emit(PERSON_TALKED, { at: new Date().toISOString() });
		await say("session_shutdown");

		expect(spoken(pi)).toEqual([]);
	});

	it("keeps a background conversation its person typed to past its five minutes, and parks one a machine wrote to", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		// A background host parks nothing on its own on a Mac, so the
		// runner's own system is not read.
		vi.spyOn(process, "platform", "get").mockReturnValue("linux");
		mkdirSync(dirname(parkSwitch()), { recursive: true });
		writeFileSync(parkSwitch(), "on\n");
		writeFileSync(join(folder, "session.jsonl"), "{}\n");
		const host = installTestHost("one-background");
		const asked: string[] = [];
		host.host.park = (id) => asked.push(id);
		host.host.viewed = () => false;
		const idleFor = BACKGROUND_PARK_AFTER_MS + LOOK_EVERY_MS;
		try {
			const typed = await started();
			await typed.say("input", {
				source: "interactive",
				text: "where are we at?",
			});
			vi.advanceTimersByTime(idleFor);
			expect(asked, "typed to, it stays").toEqual([]);
			await typed.say("session_shutdown");

			const told = await started();
			await told.say("input", { source: "extension", text: "a peer's word" });
			vi.advanceTimersByTime(idleFor);
			expect(asked, "written to by a machine, it parks").toEqual([SESSION]);
			await told.say("session_shutdown");
		} finally {
			host.dispose();
			vi.restoreAllMocks();
			vi.useRealTimers();
		}
	});

	it("hears words said from the launcher before its session starts, as those that woke it may be", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		const host = background();
		const pi = fakePi();
		parkWorkflow(pi);
		pi.events.emit(PERSON_TALKED, { at: "2026-12-05T04:52:00.000Z" });
		const { say } = await started(true, pi);
		try {
			expect(spoken(pi)).toEqual([{ at: "2026-12-05T04:52:00.000Z" }]);
		} finally {
			await say("session_shutdown");
			host.dispose();
			vi.useRealTimers();
		}
	});

	it("hears nothing said from the launcher once its session has ended, until it starts again", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		const host = background();
		const { pi, say } = await started();
		try {
			await say("session_shutdown");
			pi.events.emit(PERSON_TALKED, { at: "2026-12-05T04:52:00.000Z" });
			await say("session_start");
			expect(spoken(pi), "said to nobody").toEqual([]);

			pi.events.emit(PERSON_TALKED, { at: "2026-12-05T04:52:30.000Z" });
			expect(spoken(pi), "heard by the start after").toEqual([
				{ at: "2026-12-05T04:52:30.000Z" },
			]);
		} finally {
			await say("session_shutdown");
			host.dispose();
			vi.useRealTimers();
		}
	});

	it("says in its log that a park judged their line", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		vi.spyOn(process, "platform", "get").mockReturnValue("linux");
		mkdirSync(dirname(parkSwitch()), { recursive: true });
		writeFileSync(parkSwitch(), "on\n");
		writeFileSync(join(folder, "session.jsonl"), "{}\n");
		const host = installTestHost("one-background");
		host.host.park = () => undefined;
		host.host.viewed = () => false;
		try {
			const { pi, say } = await started();
			await say("input", { source: "interactive", text: "where are we at?" });
			vi.advanceTimersByTime(PARK_AFTER_MS + LOOK_EVERY_MS);

			expect(spoken(pi)).toEqual([
				{ at: "2026-12-05T04:53:00.000Z" },
				{ ended: expect.stringMatching(/^2026-12-05T05:2[34]:/) },
			]);
			await say("session_shutdown");
		} finally {
			host.dispose();
			vi.restoreAllMocks();
			vi.useRealTimers();
		}
	});

	it("keeps nothing for a session that never parks", async () => {
		const { pi, say } = await started(false);

		await say("input", { source: "interactive", text: "where are we at?" });
		await say("session_shutdown");

		expect(spoken(pi)).toEqual([]);
	});

	/** This session's marker, as a park left it at `parkedAt`. */
	const parkedAt = (parkedAt: string, afterMs?: number) =>
		writeParked({
			session: SESSION,
			sessionFile: join(folder, "session.jsonl"),
			cwd: folder,
			addresses: [],
			parkedAt,
			...(afterMs === undefined ? {} : { afterMs }),
			pid: 2,
			wake: "",
		});
	/** The kind a wake's message is kept under in the session's log. */
	const PARK_WOKE = "park-woke";
	const wakes = (pi: ReturnType<typeof fakePi>) =>
		pi.recorded.sent.filter((message) => message.customType === PARK_WOKE);

	// A proof room, 7 December: woken by its node, the seat answered that
	// nothing it was shown or kept named a park or a wake.
	it.each([
		[120_000, "after 2 minutes idle"],
		[0, "as it was asked to"],
		[undefined, "after sitting idle"],
	])(
		"says in its window and its log that it woke from a park of %s ms, and how long it rested",
		async (afterMs, how) => {
			vi.useFakeTimers({
				toFake: ["Date"],
				now: Date.parse("2026-12-07T05:21:01.000Z"),
			});
			try {
				parkedAt("2026-12-07T05:12:39.000Z", afterMs);

				const { pi } = await started();

				expect(wakes(pi)).toEqual([
					expect.objectContaining({
						display: true,
						content: `This session was parked ${how} and rested 8 minutes before it was started again just now. Anything sent to it meanwhile follows.`,
						details: {
							parkedAt: "2026-12-07T05:12:39.000Z",
							wokeAt: "2026-12-07T05:21:01.000Z",
							restedMs: 502_000,
						},
					}),
				]);
			} finally {
				vi.useRealTimers();
			}
		},
	);

	it.each([
		[20_000, "under a minute"],
		[60_000, "1 minute"],
		[89 * 60_000, "89 minutes"],
		[3 * 3_600_000 + 40 * 60_000, "4 hours"],
		[30 * 3_600_000, "30 hours"],
		[49 * 3_600_000, "2 days"],
	])("says a rest of %s ms as %s", async (restedMs, rested) => {
		vi.useFakeTimers({
			toFake: ["Date"],
			now: Date.parse("2026-12-07T05:21:01.000Z"),
		});
		try {
			parkedAt(new Date(Date.now() - restedMs).toISOString(), 0);

			const { pi } = await started();

			expect(wakes(pi).map((message) => message.content)).toEqual([
				`This session was parked as it was asked to and rested ${rested} before it was started again just now. Anything sent to it meanwhile follows.`,
			]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("starts no turn for the wake it says, which what woke it does", async () => {
		parkedAt("2026-12-07T05:12:39.000Z");

		const { pi } = await started();

		expect(
			pi.recorded.sentWith
				.filter(({ message }) => message.customType === PARK_WOKE)
				.map(({ options }) => options?.triggerTurn),
		).toEqual([false]);
	});

	it("says nothing of a wake on a start that found it awake", async () => {
		const { pi } = await started();

		expect(wakes(pi)).toEqual([]);
	});

	// One-writer's hand-over may have said a real park for this window.
	it("leaves a park no restart said", () => {
		parkWorkflow(fakePi());

		expect(readFileSync(parked, "utf8"), "a park stands").toBe("");
	});
});
