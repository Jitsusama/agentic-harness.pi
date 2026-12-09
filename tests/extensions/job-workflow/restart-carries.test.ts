/**
 * A session quitting to start again on its own log lets its bash calls
 * go unstopped and names them in its log, as a move does, once its park
 * watch said so; any other quit of its own stops them as before.
 */

import { EventEmitter } from "node:events";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import jobWorkflow from "../../../extensions/job-workflow/index.ts";
import { CARRIED_ENTRY } from "../../../extensions/job-workflow/moved.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import {
	RESTART_CARRIES_FOR_MS,
	sayRestartCarries,
} from "../../../lib/internal/session/restart-carries.ts";
import { findJobHost } from "../../../lib/jobs/index.ts";

/** Just enough of pi and a session, its log the entries it appends. */
function activate(id = "s1") {
	const handlers = new Map<string, ((e: unknown, c: unknown) => unknown)[]>();
	const events = createEventBus();
	const log: { customType: string; data: unknown }[] = [];
	const pi = {
		events,
		on: (name: string, handler: (e: unknown, c: unknown) => unknown) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => {},
		registerTool: () => {},
		sendUserMessage: () => {},
		appendEntry: (customType: string, data: unknown) =>
			log.push({ customType, data }),
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getBranch: () => log, getSessionId: () => id },
		ui: {
			setStatus: () => {},
			theme: { fg: (_colour: string, text: string) => text },
			notify: () => {},
		},
	};
	jobWorkflow(pi as unknown as ExtensionAPI, { signals: new EventEmitter() });
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? [])
			await withSession(id, () => handler(event, ctx));
	};
	return { events, log, fire };
}

/** A session with one call out that another process could take up. */
async function withCallOut() {
	const pi = activate();
	await pi.fire("session_start", { reason: "startup" });
	const call = { handed: false };
	const job = findJobHost(pi.events)?.start({
		kind: "shell",
		label: "until grep -q rc= run.log",
		carry: {
			what: () => ({ kind: "made-up", of: "a call" }),
			handed: () => {
				call.handed = true;
			},
		},
	});
	/** The jobs its log names as carried, by label. */
	const carried = () =>
		pi.log
			.filter((entry) => entry.customType === CARRIED_ENTRY)
			.flatMap((entry) => (entry.data as { jobs: { label: string }[] }).jobs)
			.map((one) => one.label);
	/** Whether the call was told to stop. */
	const stopped = () => job?.signal.aborted === true;
	return { ...pi, call, carried, stopped };
}

describe("a session quitting to start again on its own log", () => {
	it("lets its call go unstopped and names it in its log", async () => {
		const pi = await withCallOut();

		sayRestartCarries(pi.events, "s1");
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual(["until grep -q rc= run.log"]);
		expect(pi.call.handed, "handed on").toBe(true);
		expect(pi.stopped(), "stopped").toBe(false);
	});

	it("stops its call at a quit nobody said starts it again", async () => {
		const pi = await withCallOut();

		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.call.handed, "handed on").toBe(false);
		expect(pi.stopped(), "stopped").toBe(true);
	});

	it("stops its call where another session starts again", async () => {
		const pi = await withCallOut();

		sayRestartCarries(pi.events, "another");
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.stopped(), "stopped").toBe(true);
	});

	// A start again that never ended the process, then a quit its
	// person asks for long after.
	it("stops its call at a quit long after the word", async () => {
		const pi = await withCallOut();

		sayRestartCarries(pi.events, "s1", Date.now() - RESTART_CARRIES_FOR_MS);
		await pi.fire("session_shutdown", { reason: "quit" });

		expect(pi.carried()).toEqual([]);
		expect(pi.stopped(), "stopped").toBe(true);
	});

	it("stops its call where a reload, not a quit, follows the word", async () => {
		const pi = await withCallOut();

		sayRestartCarries(pi.events, "s1");
		await pi.fire("session_shutdown", { reason: "reload" });

		expect(pi.carried()).toEqual([]);
		expect(pi.call.handed, "handed on").toBe(false);
	});
});
