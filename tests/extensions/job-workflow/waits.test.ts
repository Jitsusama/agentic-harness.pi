/**
 * The job workflow says on pi's bus what its session waits on each time
 * a job starts or ends, and answers a peer that starts after the jobs
 * did, so the session's presence says the same jobs as its note.
 *
 * On 3 December the node's idle notice could read only this machine's
 * running notes, so a lane on another machine waiting on a job read as
 * idle (KP0L6A).
 */

import { EventEmitter } from "node:events";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import jobWorkflow from "../../../extensions/job-workflow/index.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import { findJobHost } from "../../../lib/jobs/index.ts";
import {
	onWaits,
	type SessionWaits,
	waitsOf,
} from "../../../lib/jobs/waits.ts";

const disposers: (() => void)[] = [];
afterEach(() => {
	for (const dispose of disposers.splice(0)) dispose();
});

/** Just enough of pi and a session `id` to start the workflow. */
function activate(id = "s1") {
	const handlers = new Map<string, ((e: unknown, c: unknown) => unknown)[]>();
	const events = createEventBus();
	const pi = {
		events,
		on: (name: string, handler: (e: unknown, c: unknown) => unknown) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => {},
		registerTool: () => {},
		sendUserMessage: () => {},
		appendEntry: () => {},
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getBranch: () => [], getSessionId: () => id },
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
	return { events, fire };
}

describe("what a session waits on", () => {
	it("is said as each job starts and ends, and answered to a peer that starts late", async () => {
		const { events, fire } = activate();
		const heard: SessionWaits[] = [];
		disposers.push(onWaits(events, (said) => heard.push(said)));
		await fire("session_start", { reason: "startup" });
		expect(waitsOf(events, "s1"), "nothing runs yet").toEqual([]);

		const job = findJobHost(events)?.start({
			kind: "subagent",
			label: "three lanes",
		});
		const id = heard.at(-1)?.waits[0]?.job;
		expect(heard.at(-1)).toMatchObject({
			session: "s1",
			waits: [{ job: id, label: "three lanes" }],
		});
		expect(heard.at(-1)?.waits[0]?.since, "since when it runs").toEqual(
			expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
		);
		expect(waitsOf(events, "s1"), "the same to a peer starting now").toEqual(
			heard.at(-1)?.waits,
		);
		expect(waitsOf(events, "s2"), "another session's").toBeUndefined();

		job?.finish({ summary: "done" });
		expect(heard.at(-1)).toEqual({ session: "s1", waits: [] });
		expect(waitsOf(events, "s1")).toEqual([]);
	});

	it("is no longer answered once the session ends", async () => {
		const { events, fire } = activate();
		await fire("session_start", { reason: "startup" });
		findJobHost(events)?.start({ kind: "subagent", label: "lanes" });
		expect(waitsOf(events, "s1")).toHaveLength(1);

		await fire("session_shutdown", { reason: "quit" });
		expect(waitsOf(events, "s1")).toBeUndefined();
	});
});
