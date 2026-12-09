/**
 * The mesh tools, on a machine whose looks cross as wants, make each
 * load the teller of a pick on a look raised before it (council 000049
 * of harness #2641, A: nothing showed session_start sets it).
 */

import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it, vi } from "vitest";
import {
	forgetLookTeller,
	LOOK_PICKED,
	raiseLook,
} from "../../../extensions/mesh-workflow/look-want.ts";
import { registerTools } from "../../../extensions/mesh-workflow/tools.ts";
import {
	createWants,
	onWants,
	SEEN,
	type WantEvent,
	wantId,
} from "../../../lib/internal/session/wants.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../lib/mesh/worker-socket.ts";

afterEach(() => {
	forgetLookTeller();
	vi.unstubAllEnvs();
});

/** What a load registered and sent, through a pi that does nothing else. */
function aLoad() {
	const started: (() => void)[] = [];
	const sent: { message: unknown; options: unknown }[] = [];
	const pi = {
		registerTool() {},
		on(event: string, handler: () => void) {
			if (event === "session_start") started.push(handler);
		},
		sendMessage(message: unknown, options: unknown) {
			sent.push({ message, options });
		},
		events: { on: () => () => {}, emit: () => {} },
	};
	// The fake implements only what registerTools calls.
	registerTools(pi as unknown as ExtensionAPI, () => undefined);
	const start = () => {
		for (const handler of started) handler();
	};
	return { start, sent };
}

/** A look raised as a want told to `stale`, and its pick from away. */
function raised(stale: string[]): () => boolean | undefined {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	const wants = createWants();
	wants.bind(bus);
	raiseLook(
		{
			v: 1,
			id: "look-page",
			at: "2026-12-02T16:30:00.000Z",
			session: "s1",
			kind: "page",
			target: "https://example.test/page",
			title: "The room's page",
			why: "",
			state: "waiting",
			happened: "The room drew its page.",
			matters: "You can see what it found.",
		},
		(text) => stale.push(text),
		wants,
	);
	const said = heard.find((one) => one.said !== null);
	if (!(said && "since" in said)) throw new Error("no want stood");
	return () => wants.answer?.(wantId("approval", said.since), { value: SEEN });
}

it("tells a pick through a load started after the one that raised it, as a turn", () => {
	vi.stubEnv(WORKER_SOCKET_VARIABLE, "/run/mycelium/worker.sock");
	const stale: string[] = [];
	const pick = raised(stale);

	const load = aLoad();
	load.start();

	expect(pick(), "the pick taken").toBe(true);
	expect(stale, "not through the load that raised it").toEqual([]);
	expect(load.sent).toEqual([
		{
			message: expect.objectContaining({ customType: LOOK_PICKED }),
			options: { triggerTurn: true, deliverAs: "followUp" },
		},
	]);
});

it("sets no teller where looks stay on the list", () => {
	vi.stubEnv(WORKER_SOCKET_VARIABLE, "");
	const stale: string[] = [];
	const pick = raised(stale);

	const load = aLoad();
	load.start();

	expect(pick(), "the pick taken").toBe(true);
	expect(load.sent, "no load took the telling over").toEqual([]);
	expect(stale, "told through the load that raised it").toHaveLength(1);
});
