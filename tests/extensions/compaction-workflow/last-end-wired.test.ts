/**
 * The compaction workflow marks each request where the one before
 * ended ahead of keeping and warming it, so the summary written from
 * the kept request, and a warm, send it as it went.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { describe, expect, it, vi } from "vitest";

const registerLastEnd = vi.fn();
vi.mock("../../../extensions/compaction-workflow/last-end.ts", () => ({
	registerLastEnd,
}));

const { default: compactionWorkflow } = await import(
	"../../../extensions/compaction-workflow/index.ts"
);

describe("the compaction workflow", () => {
	it("marks the last request's end before any request is kept or warmed", () => {
		const heard: string[] = [];
		const pi = {
			events: { on: () => () => {}, emit: () => {} },
			on: (name: string) => heard.push(name),
			appendEntry: () => {},
			registerCommand: () => {},
			sendMessage: () => {},
			sendUserMessage: () => {},
		};
		let requestsHeardBefore: string[] | undefined;
		registerLastEnd.mockImplementation(() => {
			requestsHeardBefore = heard.filter(
				(name) => name === "before_provider_request",
			);
		});

		compactionWorkflow(pi as unknown as ExtensionAPI);

		expect(registerLastEnd).toHaveBeenCalledWith(pi);
		expect(requestsHeardBefore, "the thinking trim's alone").toEqual([
			"before_provider_request",
		]);
		expect(
			heard.filter((name) => name === "before_provider_request").length,
			"the keeping and the warming after it",
		).toBeGreaterThan(1);
	});
});
