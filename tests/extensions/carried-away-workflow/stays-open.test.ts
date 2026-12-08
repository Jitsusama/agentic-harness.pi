/**
 * A session turned away while it stays open here, as one being carried
 * is by its own carry: a prompt comes to nothing, and whoever gave it is
 * told why, since no start ever told them.
 */
import { afterEach, describe, expect, it } from "vitest";
import { turnAway } from "../../../lib/internal/session/turned-away.ts";
import { context, loaded, putBack, SESSION, takesInput } from "./support/pi.ts";

afterEach(putBack);

const LINE = "This session is being carried to penelope.";

describe("a prompt given to a session turned away while it stays open here", () => {
	it("comes to nothing, and is answered with what the session was turned away with", () => {
		const handlers = loaded();
		const { ctx, said } = context("tui");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(said).toEqual([{ line: LINE, kind: "error" }]);
	});

	it("comes to nothing and says nothing where the session has no screen", () => {
		const handlers = loaded();
		const { ctx, said } = context("print");
		turnAway(SESSION, LINE, "open");

		expect(takesInput(handlers, ctx), "it takes a prompt").toBe(false);
		expect(said).toEqual([]);
	});

	it("stops a run begun on it", () => {
		const handlers = loaded();
		const { ctx } = context("tui");
		turnAway(SESSION, LINE, "open");

		handlers.get("agent_start")?.({}, ctx);

		expect(ctx.abort).toHaveBeenCalledOnce();
	});
});
