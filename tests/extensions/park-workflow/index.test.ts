/**
 * Park Workflow as pi loads it: the pi a restart in place became takes
 * back the park that restart said, before any session starts.
 */

import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import parkWorkflow from "../../../extensions/park-workflow/index.ts";
import { PERSON_SPOKE } from "../../../extensions/park-workflow/spoke.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import {
	PARK_SAID_ENV,
	PARKED_ENV,
	WAKE_ENV,
} from "../../../lib/internal/session/park.ts";
import { fakePi } from "../../support/fake-pi.ts";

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
	const started = async (wake = true) => {
		if (!wake) vi.stubEnv(WAKE_ENV, "");
		const pi = fakePi();
		parkWorkflow(pi);
		const ctx = {
			hasUI: true,
			cwd: folder,
			isIdle: () => true,
			hasPendingMessages: () => false,
			shutdown: () => undefined,
			ui: { getEditorText: () => "" },
			sessionManager: {
				getSessionId: () => "01a1af3c-26bc-7b80-990f-37848859ff67",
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
	const spoken = (pi: ReturnType<typeof fakePi>) =>
		pi.recorded.entries
			.filter((entry) => entry.customType === PERSON_SPOKE)
			.map((entry) => entry.data);

	it("keeps in the session's log that its person wrote to it, typed or sent from the launcher, and nothing a machine sent", async () => {
		vi.useFakeTimers({ now: Date.parse("2026-12-05T04:53:00.000Z") });
		const { pi, say } = await started();
		try {
			await say("input", { source: "extension", text: "a peer's message" });
			await say("input", {
				source: "interactive",
				text: "[Automated message, no human input: a job is reporting.]",
			});
			expect(spoken(pi), "nothing a machine sent").toEqual([]);

			await say("input", { source: "interactive", text: "where are we at?" });
			pi.events.emit(PERSON_TALKED, { at: "2026-12-05T04:40:00.000Z" });
			pi.events.emit(PERSON_TALKED, { at: "no time at all" });

			expect(spoken(pi)).toEqual([
				{ at: "2026-12-05T04:53:00.000Z" },
				{ at: "2026-12-05T04:40:00.000Z" },
			]);
		} finally {
			await say("session_shutdown");
			vi.useRealTimers();
		}
	});

	it("keeps nothing for a session that never parks", async () => {
		const { pi, say } = await started(false);

		await say("input", { source: "interactive", text: "where are we at?" });
		await say("session_shutdown");

		expect(spoken(pi)).toEqual([]);
	});

	// One-writer's hand-over may have said a real park for this window.
	it("leaves a park no restart said", () => {
		parkWorkflow(fakePi());

		expect(readFileSync(parked, "utf8"), "a park stands").toBe("");
	});
});
