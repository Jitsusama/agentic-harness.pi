/**
 * A session with the standing's extension loaded, driven through pi's
 * events by hand, for the cases of the two notes it says: what pi
 * reads, the runs and turns that begin and end, and what a request is
 * sent. Their clock is moved by hand, so each file sets it at START.
 */

import type { TUI } from "@earendil-works/pi-tui";
import { vi } from "vitest";
import { ENDED_MESSAGE } from "../../../extensions/standing-widget/ended.ts";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import { PASSED_MESSAGE } from "../../../extensions/standing-widget/passed.ts";
import {
	OWED_MESSAGE,
	STALE_MESSAGE,
} from "../../../extensions/standing-widget/told.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { ROLLOVER_CARRY } from "../../../lib/internal/session/rollover.ts";
import {
	announceJobHost,
	type Job,
	type JobSpec,
} from "../../../lib/jobs/host.ts";
import { ASKING_FROM_OUTSIDE } from "../../../lib/mesh/steer.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../lib/mesh/worker-socket.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";
import { fakePi } from "../../support/fake-pi.ts";

/** A user message as pi makes one. */
export interface Line {
	role: "user";
	content: string;
	timestamp: number;
}

/** Half past two on a Friday afternoon, in the machine's own zone. */
export const START = new Date(2026, 11, 4, 14, 30);
export const MINUTE = 60_000;

/** A message a session's log keeps, as its branch reads it back. */
export const kept = (message: Line) => ({
	type: "message",
	timestamp: new Date(message.timestamp).toISOString(),
	message,
});

/**
 * A job a stand-in host was handed, and what became of it. The host
 * tells a job's listeners as its result is read, and as it is taken
 * back, each once, as job-workflow's does (jobs.ts).
 */
export interface HeldJob {
	readonly spec: JobSpec;
	/** What it finished with, once it has. */
	summary?: string;
	/** Whether it was taken back before it went out. */
	withdrawn: boolean;
	/** Its result is read by the session, as a host's delivery is. */
	deliver(): void;
}

/** A cloud room's environment: it names its node's worker socket. */
export const ROOM = {
	[WORKER_SOCKET_VARIABLE]: "/run/mycelium/work-worker.sock",
};

/** Enough of pi's TUI for a docked widget to be mounted and drawn. */
const tui = {
	children: [],
	terminal: { rows: 40, columns: 100 },
	requestRender() {},
	setFocus() {},
} as unknown as TUI;

/**
 * A session with the extension loaded, on the entries of `began`, on
 * a machine of the environment `env`. In `mode` "rpc" it has no
 * terminal, so no strip is mounted: most cases are about notes.
 */
export function loaded(
	began: unknown[] = [],
	env: NodeJS.ProcessEnv = {},
	mode: "rpc" | "tui" = "rpc",
) {
	let branch = began;
	const pi = fakePi();
	standingWidget(pi, env);
	const widgets = new Map<string, { render(width: number): string[] }>();
	const notified: string[] = [];
	const ctx = {
		// Whether anybody reads the session; `unread` says nobody does.
		hasUI: true as boolean,
		mode,
		isIdle: () => true,
		sessionManager: {
			getBranch: () => branch,
			getSessionId: () => "the-session",
		},
		ui: {
			theme: plainTheme(),
			setWidget: (key: string, factory: unknown) => {
				if (typeof factory !== "function") {
					widgets.delete(key);
					return;
				}
				widgets.set(key, factory(tui, plainTheme()));
			},
			onTerminalInput: () => () => {},
			notify: (text: string) => {
				notified.push(text);
			},
		},
	};
	const fire = async (event: string, payload: unknown = {}) => {
		let answer: unknown;
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			answer = (await handler(payload, ctx)) ?? answer;
		}
		return answer;
	};
	/** pi reads `text` as a user's message, made now. */
	const reads = async (text: string): Promise<Line> => {
		const message: Line = {
			role: "user",
			content: text,
			timestamp: Date.now(),
		};
		await fire("message_start", { message });
		return message;
	};
	/** A turn's answer comes in, ending as `stopReason` says. */
	const answered = async (stopReason = "stop") => {
		const message = { role: "assistant", content: [], stopReason };
		await fire("message_start", { message });
		await fire("message_end", { message });
	};
	return {
		pi,
		/** The notes placed behind a line so far, as the session records them. */
		placed: () =>
			pi.recorded.entries.filter((entry) => entry.customType === OWED_MESSAGE),
		/** The notes of the Landed line said to the model, and beside which turn. */
		stale: () =>
			pi.recorded.sentWith
				.filter((one) => one.message.customType === STALE_MESSAGE)
				.map((one) => ({
					content: one.message.content,
					how: one.options?.deliverAs,
				})),
		/** The notes that work has passed the Now line, and beside which turn. */
		passed: () =>
			pi.recorded.sentWith
				.filter((one) => one.message.customType === PASSED_MESSAGE)
				.map((one) => ({
					content: one.message.content,
					how: one.options?.deliverAs,
				})),
		/** What the session's window was told in a notice. */
		notified: () => [...notified],
		/** The strip as drawn at `width`, where a terminal shows one. */
		strip: (width = 100) => widgets.get("standing")?.render(width),
		start: () => fire("session_start", { reason: "startup" }),
		/** The session moves to another branch of its tree. */
		movesTo: (entries: unknown[]) => {
			branch = entries;
			return fire("session_tree");
		},
		/** pi reads a line of the person's, typed or sent by a client. */
		says: (text = "where are we at?") => reads(text),
		/** pi reads words that came as a user's and are nobody's own. */
		reads,
		/** A run the person's line starts, of one turn. */
		asks: async (text = "where are we at?", during?: () => void) => {
			await fire("agent_start");
			const line = await reads(text);
			during?.();
			await answered();
			await fire("agent_end", { messages: [] });
			return line;
		},
		/** The person's words from the launcher, written at `writtenAt`, are read. */
		talks: async (writtenAt?: number) => {
			pi.events.emit(PERSON_TALKED, {
				intoRun: false,
				...(writtenAt === undefined
					? {}
					: { at: new Date(writtenAt).toISOString() }),
			});
			return reads(`[The person${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`);
		},
		/** A run nobody's line started begins. */
		begins: () => fire("agent_start"),
		/** What a rollover would carry into the fresh log. */
		carries: () => {
			const carry = { carried: {} as Record<string, unknown> };
			pi.events.emit(ROLLOVER_CARRY, carry);
			return carry.carried;
		},
		/** The launcher says words were written, which pi has yet to read. */
		talked: (writtenAt: number) =>
			pi.events.emit(PERSON_TALKED, {
				intoRun: true,
				at: new Date(writtenAt).toISOString(),
			}),
		/** The run under way ends. */
		ends: () => fire("agent_end", { messages: [] }),
		/** What a request holding `messages` is sent. */
		sends: (messages: unknown[]) => fire("context", { messages }),
		/** A turn of the run under way ends, and the next begins. */
		turn: async () => {
			await answered();
			await fire("turn_start");
		},
		/** A turn ends, and the run with it, as `stopReason` says. */
		lastTurn: async (stopReason = "stop") => {
			await answered(stopReason);
			await fire("agent_end", { messages: [] });
		},
		/** The run that ended settles: nothing more of it is to come. */
		settles: (aborted = false) => fire("agent_settled", { aborted }),
		/** Nobody reads the session from here on, as one with no window. */
		unread: () => {
			ctx.hasUI = false;
		},
		/** The notes a run that ended behind its strip left beside the next. */
		ended: () =>
			pi.recorded.sentWith
				.filter((one) => one.message.customType === ENDED_MESSAGE)
				.map((one) => ({
					content: one.message.content,
					how: one.options?.deliverAs,
				})),
		/** A job host comes to listen; the jobs it is handed, as they go. */
		hosts: (): HeldJob[] => {
			const held: HeldJob[] = [];
			announceJobHost(pi.events, {
				start(spec) {
					const delivered: (() => void)[] = [];
					const tell = () => {
						for (const listener of delivered.splice(0)) listener();
					};
					const one: HeldJob = { spec, withdrawn: false, deliver: tell };
					held.push(one);
					const job: Job = {
						id: `job-${held.length}`,
						signal: new AbortController().signal,
						finish: (outcome) => {
							one.summary ??= outcome.summary;
						},
						onDelivered: (listener) => {
							delivered.push(listener);
						},
						withdraw: () => {
							one.withdrawn = true;
							tell();
							return true;
						},
					};
					return job;
				},
			});
			return held;
		},
		call: (params: object) =>
			pi.recorded.tools
				.find((tool) => tool.name === "standing")
				?.execute(
					"call-1",
					params as never,
					undefined,
					undefined,
					ctx as never,
				),
		shutdown: () => fire("session_shutdown", { reason: "quit" }),
	};
}

/** Move the clock on by `minutes`. */
export const later = (minutes: number) =>
	vi.setSystemTime(new Date(Date.now() + minutes * MINUTE));
