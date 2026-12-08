/**
 * A session turned away while it stays open here, as one being carried
 * is by its own carry: a prompt comes to nothing, and whoever gave it is
 * told why, since no start ever told them. What nobody typed comes to
 * nothing without a word, a command typed with `!` is refused before it
 * runs, and a start of the session again leaves the mark of a carry
 * still under way.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import {
	context,
	folder,
	loaded,
	putBack,
	SESSION,
	start,
	takesInput,
} from "./support/pi.ts";

afterEach(putBack);

const LINE = "This session is being carried to penelope.";

describe("a prompt given to a session turned away while it stays open here", () => {
	it("comes to nothing, and is answered on its screen alone with what the session was turned away with", () => {
		const wrote = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const handlers = loaded();
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(said).toEqual([{ line: LINE, kind: "error" }]);
		expect(wrote.mock.calls, "written under its screen").toEqual([]);
	});

	// With no screen, standard error, as a start the person's variable
	// opened says its line: a script's, or whatever ran the pi.
	it("comes to nothing, answered on standard error where the session has no screen", () => {
		const wrote = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const handlers = loaded();
		const { ctx, said } = context("print");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(said).toEqual([]);
		expect(wrote.mock.calls).toEqual([[`${LINE}\n`]]);
	});

	it("says nothing on standard error of what an extension sent", () => {
		const wrote = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const handlers = loaded();
		const { ctx } = context("print");
		turnAway(SESSION, LINE, "open");

		handlers.get("input")?.({ text: "a job ended", source: "extension" }, ctx);

		expect(wrote.mock.calls).toEqual([]);
	});

	// A job's result is sent again every half minute, and a person's talk
	// from outside the window is answered where it is taken (the mesh's
	// steerer), so neither is told here.
	it("comes to nothing without a word where an extension sent it", () => {
		const handlers = loaded();
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		const answer = handlers.get("input")?.(
			{ text: "a job ended", source: "extension" },
			ctx,
		);

		expect(answer).toEqual({ action: "handled" });
		expect(said).toEqual([]);
	});

	it("is answered where it came over the wire, as where it was typed", () => {
		const handlers = loaded();
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		handlers.get("input")?.({ text: "hello", source: "rpc" }, ctx);
		handlers.get("input")?.({ text: "hello", source: "interactive" }, ctx);

		expect(said).toEqual([
			{ line: LINE, kind: "error" },
			{ line: LINE, kind: "error" },
		]);
	});

	// pi writes a typed command's result into the log as a message, which
	// a later start would read as the session having run here since.
	it("refuses a command typed with ! before it runs, saying why", () => {
		const handlers = loaded();
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(() => handlers.get("user_bash")?.({ command: "ls" }, ctx)).toThrow(
			LINE,
		);
	});

	it("leaves a command typed with ! to pi where nothing turned the session away", () => {
		const handlers = loaded();
		const { ctx } = context("tui");

		expect(handlers.get("user_bash")?.({ command: "ls" }, ctx)).toBeUndefined();
	});

	it("stops a run begun on it", () => {
		const handlers = loaded();
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, "open");

		handlers.get("agent_start")?.({}, ctx);

		expect(ctx.abort).toHaveBeenCalledOnce();
	});
});

describe("a start of a session its own carry turned away", () => {
	// A host's conversation closed part-way through its carry may be
	// opened again before the carry ends, with no done file yet.
	it("leaves the mark of a carry still under way", async () => {
		const handlers = loaded({ workspaces: folder("never-carried") });
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, { while: () => true });

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBe(LINE);
		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
	});

	// What its carries left says it never left, or has run here since.
	it("lets it in where the mark was for good and nothing says it left", async () => {
		const handlers = loaded({ workspaces: folder("never-carried") });
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, "open");

		await start(handlers, ctx);

		expect(turnedAway(SESSION)).toBeUndefined();
	});
});
