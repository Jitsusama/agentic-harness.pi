/**
 * A session whose carry from this machine failed before anything
 * started elsewhere, as the word its node left beside the done file
 * says: a start of it here is let in and takes that done file away, so
 * the session is one never carried again; and one still open here,
 * turned away by that carry, takes its next prompt.
 */
import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { OPEN_HERE_ENV } from "../../../lib/internal/carry/went.ts";
import {
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import {
	asked,
	carried,
	context,
	doneFileIn,
	failedCarry,
	loaded,
	putBack,
	SESSION,
	start,
	takesInput,
} from "./support/pi.ts";

afterEach(putBack);

const LINE = "This session was carried to kestrel and is closing here.";

describe("a start on a session whose carry from here failed before it left", () => {
	it("is let in, asking no node where it went", async () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui");

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBeUndefined();
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(said).toEqual([]);
		expect(asked, "asks of the node").toBe(0);
		expect(ctx.shutdown).not.toHaveBeenCalled();
	});

	// Left standing, a later carry of its quest would push that done
	// file again as it is, and start a second copy on the other machine.
	it("takes the done file of that carry away, so it is a session never carried", async () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });

		await start(handlers, context("tui").ctx);

		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			false,
		);
	});

	it("leaves the done file of a carry nothing says failed, turned away or opened by the person's variable", async () => {
		const away = carried();
		await start(loaded({ workspaces: away }), context("tui").ctx);
		const named = carried();
		await start(
			loaded({
				workspaces: named,
				process: { env: { [OPEN_HERE_ENV]: SESSION }, pid: 1, args: [] },
			}),
			context("tui").ctx,
		);

		expect(existsSync(doneFileIn(away)), "turned away").toBe(true);
		expect(existsSync(doneFileIn(named)), "opened by the variable").toBe(true);
	});
});

// Its own carry marks a session turned away once its done file is
// written, and where its close then fails it stays open. Only a start
// asked what its carries left, so it refused every prompt for a carry
// that never left, and the word its node sent it to go on came to
// nothing.
describe("a prompt given to a session still open here whose carry failed before it left", () => {
	it("is taken once its node's word stands, and the mark and the done file go", () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(true);
		expect(turnedAway(SESSION)).toBeUndefined();
		expect(said).toEqual([]);
		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			false,
		);
	});

	it("is taken where an extension sent it, as its node's word to go on is", () => {
		const handlers = loaded({ workspaces: failedCarry(carried()) });
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(
			handlers.get("input")?.({ text: "go on", source: "extension" }, ctx),
		).toBeUndefined();
		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("comes to nothing where no word says its carry failed", () => {
		const workspaces = carried();
		const handlers = loaded({ workspaces });
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(said).toEqual([{ line: LINE, kind: "error" }]);
		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			true,
		);
	});

	// A carry under way has written no done file of its own yet: a word
	// there is of the carry before it, and the session is leaving.
	it("comes to nothing while a carry of it is under way, whatever word stands", () => {
		const workspaces = failedCarry(carried());
		const handlers = loaded({ workspaces });
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, { while: () => true });

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(turnedAway(SESSION)).toBe(LINE);
		expect(existsSync(doneFileIn(workspaces)), "its done file stands").toBe(
			true,
		);
	});

	// A start that was turned away ends its pi: its mark is no carry's.
	it("comes to nothing in a pi whose start was turned away", () => {
		const handlers = loaded({ workspaces: failedCarry(carried()) });
		const { ctx } = context("tui");
		turnAway(SESSION, LINE);

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
	});
});
