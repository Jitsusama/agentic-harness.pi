/**
 * A model request carries the relay's attended header only while a turn
 * the person typed runs, never in a subagent, and never as config set it.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderHeaders } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import priorityWorkflow, {
	sayAttendedRequests,
	sayTypedTurns,
} from "../../../extensions/priority-workflow/index.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import { ATTENDED_HEADER } from "../../../lib/internal/priority/attended.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<void>;

let runtime: string;

beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "attended-"));
	vi.stubEnv("XDG_RUNTIME_DIR", runtime);
	vi.stubEnv("SUBAGENT_RUN_ID", "");
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(runtime, { recursive: true, force: true });
});

/** The typed turns and the attended header, and pi's events to raise at them. */
function loaded() {
	const handlers = new Map<string, Handler[]>();
	const pi = {
		on: (name: string, handler: Handler) =>
			handlers.set(name, [...(handlers.get(name) ?? []), handler]),
		events: { on: () => () => {} },
	} as unknown as Pick<ExtensionAPI, "on" | "events">;
	sayAttendedRequests(pi, sayTypedTurns(pi));
	// What pi's queue holds for a run of its own as a run ends.
	let waiting = false;
	const ctx = { hasPendingMessages: () => waiting };
	const fire = async (name: string, event: object = {}) => {
		for (const handler of handlers.get(name) ?? [])
			await handler({ type: name, ...event }, ctx);
	};
	const queue = (held: boolean) => {
		waiting = held;
	};
	/** The header a request made now carries, from the headers config gave it. */
	const requested = async (given: ProviderHeaders = {}) => {
		const headers = { ...given };
		await fire("before_provider_headers", { headers });
		return headers[ATTENDED_HEADER];
	};
	return { fire, requested, queue };
}

describe("the model relay's attended header", () => {
	it("marks the requests of a turn the person typed, until it ends", async () => {
		const { fire, requested } = loaded();
		expect(await requested(), "before anyone types").toBeNull();
		await fire("input", { source: "interactive", text: "fix the bar" });
		await fire("agent_start");
		expect(await requested()).toBe("1");
		expect(await requested(), "every request of the turn").toBe("1");
		await fire("agent_end");
		expect(await requested(), "after the turn").toBeNull();
		await fire("session_shutdown");
	});

	it("leaves a turn the harness started unmarked, and takes off config's copy", async () => {
		const { fire, requested } = loaded();
		const reopened = automatedText(
			"the machine restarted, and Reopen Them All reopened this session",
			"Carry on from where you left off.",
		);
		await fire("input", { source: "interactive", text: reopened });
		await fire("agent_start");
		expect(await requested({ [ATTENDED_HEADER]: "1" })).toBeNull();
		await fire("session_shutdown");
	});

	it("marks the run words typed into a running one went into, and not the next", async () => {
		const { fire, requested, queue } = loaded();
		await fire("agent_start");
		await fire("input", {
			source: "interactive",
			text: "and the footer",
			streamingBehavior: "steer",
		});
		expect(await requested(), "the run they went into").toBe("1");
		await fire("agent_end");
		await fire("agent_start");
		expect(await requested(), "the agent's own next run").toBeNull();
		await fire("agent_end");

		await fire("agent_start");
		await fire("input", { source: "interactive", text: "then the tests" });
		queue(true);
		await fire("agent_end");
		queue(false);
		await fire("agent_start");
		expect(
			await requested(),
			"the run pi gives words still waiting as the last ended",
		).toBe("1");
		await fire("session_shutdown");
	});

	it("marks only the conversation the person typed into, of two in one host", async () => {
		const typedInto = loaded();
		const beside = loaded();
		await typedInto.fire("input", { source: "interactive", text: "go" });
		await typedInto.fire("agent_start");
		await beside.fire("agent_start");
		expect([await typedInto.requested(), await beside.requested()]).toEqual([
			"1",
			null,
		]);
		await typedInto.fire("session_shutdown");
		await beside.fire("session_shutdown");
	});

	it("marks no run for a typed prompt an extension handled", async () => {
		const { fire, requested } = loaded();
		await fire("input", { source: "interactive", text: "ping" });
		await fire("before_agent_start", { messageType: "custom" });
		await fire("agent_start");
		expect(await requested(), "a run a mesh message started").toBeNull();
		await fire("agent_end");

		await fire("input", { source: "interactive", text: "ping" });
		await fire("input", { source: "extension", text: "carry on" });
		await fire("before_agent_start", { messageType: "user" });
		await fire("agent_start");
		expect(await requested(), "a run an extension's prompt started").toBeNull();
		await fire("agent_end");

		await fire("input", { source: "interactive", text: "fix the bar" });
		await fire("before_agent_start", { messageType: "user" });
		await fire("agent_start");
		expect(await requested(), "the run a typed prompt started").toBe("1");
		await fire("session_shutdown");
	});

	// Typed turns are followed only on Linux; elsewhere the extension
	// still takes the mark off, so config can't send one.
	it.each(["darwin", "win32"])(
		"marks no request on %s, and takes off config's copy",
		async (platform) => {
			const ran = process.platform;
			const handlers = new Map<string, Handler[]>();
			const pi = {
				on: (name: string, handler: Handler) =>
					handlers.set(name, [...(handlers.get(name) ?? []), handler]),
				events: { on: () => () => {}, emit: () => {} },
			} as unknown as ExtensionAPI;
			Object.defineProperty(process, "platform", { value: platform });
			try {
				priorityWorkflow(pi);
			} finally {
				Object.defineProperty(process, "platform", { value: ran });
			}
			const fire = async (name: string, event: object) => {
				for (const handler of handlers.get(name) ?? [])
					await handler({ type: name, ...event }, {});
			};
			await fire("input", { source: "interactive", text: "fix the bar" });
			const headers: ProviderHeaders = { [ATTENDED_HEADER]: "1" };
			await fire("before_provider_headers", { headers });
			expect(handlers.get("before_provider_headers")?.length).toBe(1);
			expect(headers[ATTENDED_HEADER]).toBeNull();
		},
	);

	it("never marks a subagent's requests", async () => {
		vi.stubEnv("SUBAGENT_RUN_ID", "run-1");
		const { fire, requested } = loaded();
		await fire("input", { source: "interactive", text: "review this" });
		await fire("agent_start");
		expect(await requested()).toBeNull();
		await fire("session_shutdown");
	});
});
