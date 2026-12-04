/**
 * A write that waits on the person's yes is refused when its panel is
 * taken back unanswered, at every site that opens one.
 *
 * The asker's type makes each site say what a taken-back panel comes
 * to, but not that it is a refusal: at the history and entity guardians
 * the allowing value is a line away, and for Slack and Google a missing
 * `approved: false` reads as a yes. So each site is raised here on a
 * screen nobody answers and held to refusing, with why
 * (lib/guardian/unanswered.ts says the whole of the cure).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	confirmCreateEvent,
	confirmDeleteEmail,
	confirmDeleteEvent,
	confirmSendEmail,
	confirmUpdateEvent,
} from "../../extensions/google-workspace-integration/confirmation.ts";
import { riskyHistoryGuardian } from "../../extensions/history-guardian/review.ts";
import {
	confirmEditMessage,
	confirmGatewayWrite,
	confirmReaction,
	confirmReply,
	confirmSendMessage,
	confirmSendThread,
	confirmUploadFile,
} from "../../extensions/slack-integration/confirmation.ts";
import { gateGatewayWrite } from "../../extensions/slack-integration/gateway-writes.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../lib/guardian/policy.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../lib/guardian/unanswered.ts";
import {
	hearLines,
	resetAway,
	sawTyping,
} from "../../lib/internal/away/state.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { reviewMarkdownEntity } from "../../lib/internal/guardian/review-entity.ts";

/** A screen whose panel nobody answers. */
const UNANSWERED = {
	hasUI: true,
	ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
} as unknown as ExtensionContext;

/** What the model is told of a panel that stood its ten minutes. */
const WHY = "nobody answered its panel in ten minutes";

const EMAIL = { to: ["a@example.com"], subject: "Hi", body: "Hello." };
const INVITED = {
	summary: "Sync",
	start: "2026-11-10T10:00:00Z",
	end: "2026-11-10T10:30:00Z",
	attendees: ["a@example.com"],
};

/** Every Slack and Google write that asks, raised on that screen. */
const sends: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
	["a Slack message", () => confirmSendMessage(UNANSWERED, "#general", "hi")],
	[
		"a Slack edit",
		() => confirmEditMessage(UNANSWERED, "#general", "1.1", "hi"),
	],
	["a Slack reply", () => confirmReply(UNANSWERED, "#general", "1.1", "hi")],
	[
		"a Slack upload",
		() =>
			confirmUploadFile(UNANSWERED, "#general", [
				{ path: "/tmp/a.txt", name: "a.txt", size: 1 },
			] as never),
	],
	[
		"a Slack thread",
		() => confirmSendThread(UNANSWERED, "#general", [{ text: "hi" }] as never),
	],
	[
		"a Slack reaction",
		() => confirmReaction(UNANSWERED, "#general", "1.1", "eyes", "add"),
	],
	[
		"a Slack write through the gateway",
		() => confirmGatewayWrite(UNANSWERED, "slack_update_canvas", { id: "F1" }),
	],
	["an email", () => confirmSendEmail(UNANSWERED, EMAIL, false)],
	["an email's deletion", () => confirmDeleteEmail(UNANSWERED, "m1", "Hi")],
	["an invitation", () => confirmCreateEvent(UNANSWERED, INVITED)],
	[
		"an invitation's change",
		() => confirmUpdateEvent(UNANSWERED, "e1", INVITED, { summary: "Later" }),
	],
	[
		"an invitation's cancelling",
		() => confirmDeleteEvent(UNANSWERED, "e1", "Sync", true),
	],
];

/** Every guardian whose review opens a panel before a command runs. */
const commands: ReadonlyArray<readonly [string, () => Promise<unknown>]> = [
	[
		"a risky history command",
		() => {
			const parsed = riskyHistoryGuardian.parse("git rebase main");
			if (!parsed) throw new Error("nothing risky found");
			return riskyHistoryGuardian.review(parsed, UNANSWERED, "block");
		},
	],
	[
		"a pull request",
		() =>
			reviewMarkdownEntity(
				UNANSWERED,
				{ action: "create", title: "Add a Thing", body: "It adds a thing." },
				{
					createTitle: "New PR",
					editTitle: "PR Edit",
					entityLabel: "PR",
					guard: GUARDS.pr.name,
				},
				"block",
			),
	],
	[
		"an issue's edit",
		() =>
			reviewMarkdownEntity(
				UNANSWERED,
				{ action: "edit", title: "Fix a Thing", body: "It is broken." },
				{
					createTitle: "New Issue",
					editTitle: "Issue Edit",
					entityLabel: "issue",
					guard: GUARDS.issue.name,
				},
				"block",
			),
	],
];

// Declared as each integration declares its guard when it loads.
beforeAll(() =>
	declareGuards(
		GUARDS.slack,
		GUARDS.google,
		GUARDS.history,
		GUARDS.pr,
		GUARDS.issue,
	),
);

beforeEach(() => {
	vi.useFakeTimers();
	resetAway();
	resetUnanswered();
	// As the away workflow says once it listens for the person's lines.
	hearLines();
	for (const guard of [GUARDS.history, GUARDS.pr, GUARDS.issue])
		setSessionMode(guard.name, "block");
});

afterEach(() => {
	vi.useRealTimers();
	restoreSessionModes({});
	resetAway();
	resetUnanswered();
});

describe("a write whose panel nobody answers in ten minutes", () => {
	it.each(sends)("doesn't send %s, and says why", async (_what, raise) => {
		const raised = raise();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await raised).toMatchObject({
			approved: false,
			redirect: expect.stringContaining(WHY),
		});
	});

	// The second round on #2751: nothing else gates pi's MCP road, so
	// at a screen the write is asked about here, helper or not.
	it.each([
		["the tool itself", "mcp__tool_gateway__slack_update_canvas", {}],
		[
			"the helper",
			"mcp__tool_gateway__run_tool",
			{ tool_name: "slack_update_canvas" },
		],
		[
			"a helper the helper runs",
			"mcp__tool_gateway__tool_gateway_run_tool",
			{
				tool_name: "run_read_tool",
				arguments: { name: "slack_update_canvas" },
			},
		],
		[
			"a helper whose input can't be read",
			"mcp__tool_gateway__run_tool",
			{ tool_name: "run_tool", arguments: "post it" },
		],
	])(
		"asks here for a Slack write on pi's MCP road by %s",
		async (_how, name, input) => {
			const gated = gateGatewayWrite(UNANSWERED, name, input);
			await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

			expect(await gated).toMatchObject({
				block: true,
				reason: expect.stringContaining(WHY),
			});
		},
	);

	it("refuses a Slack write the gateway's own gate would ask about, until the person is seen", async () => {
		const write = () =>
			gateGatewayWrite(UNANSWERED, "tool_gateway_run_tool", {
				tool_name: "slack_update_canvas",
			});
		expect(await write(), "before any panel went unanswered").toBeUndefined();

		const raised = confirmSendMessage(UNANSWERED, "#general", "hi");
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);
		await raised;

		expect(await write()).toMatchObject({
			block: true,
			reason: expect.stringContaining("hasn't been seen here since"),
		});

		await vi.advanceTimersByTimeAsync(60_000);
		sawTyping();
		expect(await write(), "once they are seen").toBeUndefined();
	});

	it.each(commands)("doesn't run %s, and says why", async (_what, raise) => {
		const raised = raise();
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await raised).toMatchObject({
			block: true,
			reason: expect.stringContaining(WHY),
		});
	});
});
