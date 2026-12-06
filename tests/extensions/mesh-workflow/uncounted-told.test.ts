/**
 * What a room's session was last told of the groups its node doesn't
 * count, read back from its log, and the session told through the
 * extension as the node's reply names them.
 */

import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { WORKER_REFUSED } from "../../../extensions/mesh-workflow/delivery.ts";
import {
	uncountedTelling,
	uncountedToldIn,
} from "../../../extensions/mesh-workflow/uncounted-told.ts";
import {
	UNCOUNTED_NO_MORE,
	uncountedText,
} from "../../../lib/mesh/worker-uncounted.ts";
import {
	type Answer,
	dir,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { noNode, startSession } from "./support/mesh.ts";

useStandInNode();

const WORDS =
	"The node holds this session's presence but doesn't count it in 1 group it lists";
const logged = (words: string | undefined) => ({
	type: "custom_message",
	...uncountedTelling(words),
});

describe("what the session's log says it was told", () => {
	it("is the words of the last telling, past any other word from the node", () => {
		expect(
			uncountedToldIn([
				logged("an earlier list"),
				logged(WORDS),
				{ type: "custom_message", customType: WORKER_REFUSED },
				{ type: "message" },
			]),
		).toBe(WORDS);
	});

	it("is nothing where it was told nothing, or last that a reply names none", () => {
		expect(uncountedToldIn([]), "an empty log").toBeUndefined();
		expect(
			uncountedToldIn([logged(WORDS), logged(undefined)]),
			"told none is named",
		).toBeUndefined();
	});

	it("shows what was read where a reply names none, and carries no words", () => {
		expect(uncountedTelling(undefined)).toEqual({
			customType: WORKER_REFUSED,
			content: UNCOUNTED_NO_MORE,
			display: true,
			details: { uncounted: "" },
		});
	});
});

describe("a session on a room whose node counts it out of a group", () => {
	const BEYOND = "beyond a worker's reach: its own quest and peers by address";
	const SAID = { uncounted: [{ group: "#g", why: BEYOND }], more: 0 };
	/** A node leaving a group uncounted at each presence, naming no place. */
	const leavingOut: Answer = (asked) => {
		if ("Presence" in asked) {
			return [JSON.stringify({ Ok: { Present: SAID } })];
		}
		if ("Watch" in asked) {
			return ['{"Ok":"Watching"}', '{"MessagesChanged":{"messages":[]}}'];
		}
		return ['{"Err":"not asked of a worker"}'];
	};
	const onAWorker = (): NodeJS.ProcessEnv => ({
		...noNode(),
		MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
	});
	interface Told {
		readonly message: { readonly details?: unknown };
		readonly options?: unknown;
	}
	const tellings = (sent: readonly Told[]): Told[] =>
		sent.filter(
			(one) =>
				typeof (one.message.details as { uncounted?: unknown } | undefined)
					?.uncounted === "string",
		);

	it("is shown it once, without a turn, in an entry the next start reads back", async () => {
		const held = await node(leavingOut);
		const { sent } = await startSession(onAWorker(), { isIdle: () => true });
		await vi.waitFor(() =>
			expect(held.connections, "the watch is open").toHaveLength(2),
		);
		await vi.waitFor(() => expect(tellings(sent), "told").toHaveLength(1));
		const [told] = tellings(sent);

		expect(told?.message).toEqual(uncountedTelling(uncountedText(SAID, [])));
		expect(told?.options, "no turn").toEqual({ triggerTurn: false });
	});

	it("is shown nothing by a start whose log says it was told the same", async () => {
		const held = await node(leavingOut);
		const { sent } = await startSession(onAWorker(), { isIdle: () => true }, [
			logged(uncountedText(SAID, [])),
		]);
		await vi.waitFor(() =>
			expect(held.connections, "the watch is open").toHaveLength(2),
		);

		expect(tellings(sent)).toEqual([]);
	});
});
