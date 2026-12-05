/**
 * A `review_see checks` watch asks the session's sense watcher for word
 * of its change by the unit its provider names: the join between the
 * tool, the provider and the watcher, which every other case of the
 * watch hands in by hand.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { expect, it } from "vitest";
import { announceJobHost, type Job } from "../../../lib/jobs/host.ts";
import { announceSenseWatcher } from "../../../lib/mesh/sense-watch.ts";
import { activate, HEADLESS, toolNamed } from "../support/review-extension.ts";

/** A GitHub change whose checks still run. */
const RUNNING = {
	"Shopify/other/pulls/7": {
		stdout: JSON.stringify({
			number: 7,
			title: "Something else entirely",
			body: "",
			state: "open",
			draft: false,
			merged_at: null,
			user: { login: "someone" },
			base: { ref: "main" },
			head: { ref: "topic", sha: "abc1234" },
			html_url: "https://github.com/Shopify/other/pull/7",
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	statusCheckRollup: {
		stdout: JSON.stringify({
			statusCheckRollup: [{ name: "slow", status: "QUEUED", conclusion: null }],
		}),
	},
};

it("asks for word of the change by its provider's unit", async () => {
	const stub = activate(RUNNING);
	const bus = stub.pi.events as unknown as EventBus;
	const stops: AbortController[] = [];
	announceJobHost(bus, {
		start(): Job {
			const stop = new AbortController();
			stops.push(stop);
			return {
				id: `j${stops.length}`,
				signal: stop.signal,
				finish: () => {},
				onDelivered: () => {},
				withdraw: () => false,
			};
		},
	});
	const asked: string[] = [];
	announceSenseWatcher(bus, () => ({
		watch(said) {
			asked.push(said);
			return () => {};
		},
		reads: () => false,
	}));

	await toolNamed(stub, "review_see").execute(
		"call-1",
		{ action: "checks", change: "Shopify/other#7", watch: true },
		undefined,
		undefined,
		HEADLESS,
	);
	for (const stop of stops) stop.abort();

	expect(asked).toEqual([
		"changes/github.com/Shopify/other/7 on=checks,state,queue",
	]);
});
