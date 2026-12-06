/**
 * A session saying what its hands laid for it: each line sent as news
 * in the session's own name, noted as its own and left in its log, and
 * nothing a folder or a node does ending the session.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handLinesSaid } from "../../../extensions/mesh-workflow/peer/hand-lines.ts";
import { HAND_LINE_SAID, layLine } from "../../../lib/mesh/hand-lines.ts";
import type { Draft, Message } from "../../../lib/mesh/message.ts";
import { stamped } from "../../../lib/mesh/transport.ts";

let dir: string;

beforeEach(() => {
	dir = join(mkdtempSync(join(tmpdir(), "hand-said-")), "hand-lines");
});

afterEach(() => {
	rmSync(join(dir, ".."), { recursive: true, force: true });
});

const hand = "session-1.hand.run-1.lens";

/** A session with its sends, what it noted as its own and its log kept. */
function session(refuses: (draft: Draft) => boolean = () => false) {
	const sends: Message[] = [];
	const own: string[] = [];
	const log: [string, unknown][] = [];
	let known = true;
	const lines = handLinesSaid({
		dir,
		peer: () =>
			known ? { session: "session-1", signature: "PARENT" } : undefined,
		send: (draft) => {
			if (refuses(draft)) throw new Error("the node refused it");
			const message = stamped(draft);
			sends.push(message);
			return message;
		},
		sent: (message) => own.push(message.id),
		log: (type, data) => log.push([type, data]),
	});
	return {
		...lines,
		sends,
		own,
		log,
		unknown: () => {
			known = false;
		},
	};
}

describe("a session saying its hands' lines", () => {
	it("sends each as news in its own name, notes it as its own and leaves which hand in its log", () => {
		layLine(dir, hand, { to: ["@OTHERS"], text: "PARENT builds too." });
		const { say, sends, own, log } = session();

		say();
		say();

		expect(sends).toMatchObject([
			{
				from: "PARENT",
				to: ["@OTHERS"],
				intent: "fyi",
				text: "PARENT builds too.",
			},
		]);
		expect(own).toEqual([sends[0]?.id]);
		expect(log).toEqual([
			[HAND_LINE_SAID, { hand, to: "@OTHERS", message: sends[0]?.id }],
		]);
	});

	it("leaves a line where it is while it doesn't know itself yet", () => {
		layLine(dir, hand, { to: ["@OTHERS"], text: "PARENT builds too." });
		const unknown = session();
		unknown.unknown();

		unknown.say();
		const later = session();
		later.say();

		expect(unknown.sends).toEqual([]);
		expect(later.sends).toHaveLength(1);
	});

	it("says the next line where the node refuses one, and throws at neither", () => {
		const now = Date.now();
		layLine(dir, hand, { to: ["@OTHERS"], text: "Refused." }, now);
		layLine(dir, hand, { to: ["@OTHERS"], text: "Taken." }, now + 1);
		const { say, sends, log } = session((draft) => draft.text === "Refused.");

		say();

		expect(sends.map((one) => one.text)).toEqual(["Taken."]);
		expect(log).toHaveLength(1);
	});
});
