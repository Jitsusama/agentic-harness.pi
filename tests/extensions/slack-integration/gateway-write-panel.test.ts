/**
 * The panel a gateway Slack write is asked about on shows every field
 * whole: the fourth round on #2757 found the cases read what a mock
 * of it was handed, while the panel itself drew each field on one
 * line that was cut at its edge.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { confirmGatewayWrite } from "../../../extensions/slack-integration/confirmation.ts";
import { resetUnanswered } from "../../../lib/guardian/unanswered.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { promptSingle } from "../../../lib/ui/panel.ts";

vi.mock("../../../lib/ui/panel.ts", () => ({
	promptSingle: vi.fn(() => new Promise(() => {})),
	promptTabbed: vi.fn(),
}));

const SCREEN = {
	hasUI: true,
	ui: { setStatus: () => {} },
} as unknown as ExtensionContext;

/** A theme that draws text as it is. */
const PLAIN = new Proxy(
	{},
	{
		get:
			() =>
			(...given: string[]) =>
				given.at(-1) ?? "",
	},
) as never;

beforeAll(() => declareGuards(GUARDS.slack));
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	resetUnanswered();
	resetAway();
	vi.useRealTimers();
	vi.mocked(promptSingle).mockClear();
});

it("draws every field of a gateway write whole at the panel's width", async () => {
	const text = Array.from({ length: 80 }, (_, at) => `word${at}`).join(" ");
	void confirmGatewayWrite(SCREEN, "slack_post_message", {
		channel: "C-all",
		text,
		blocks: [{ type: "section", text: "y".repeat(120) }],
	});
	await vi.advanceTimersByTimeAsync(0);
	const panel = vi.mocked(promptSingle).mock.calls[0]?.[1];
	if (typeof panel?.content !== "function") throw new Error("no panel opened");
	const lines = panel.content(PLAIN, 50);
	const drawn = lines.map((line) => line.trim()).join(" ");

	expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(50);
	expect(drawn).toContain("Run slack_post_message");
	expect(drawn).toContain("channel: C-all");
	expect(drawn).toContain(`text: ${text}`);
	expect(drawn.replaceAll(" ", "")).toContain("y".repeat(120));
});
