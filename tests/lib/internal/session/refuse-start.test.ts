/** A plain pi that must not open its conversation ends, saying why, its quit named. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { HELD_ELSEWHERE_EXIT } from "../../../../lib/internal/session/one-writer.ts";
import {
	quitAsker,
	takeBackQuit,
} from "../../../../lib/internal/session/quit-asker.ts";
import { refuseStart } from "../../../../lib/internal/session/refuse-start.ts";

const LINE = "Session s1 runs on penelope, so its log here wasn't opened.";

/** Exit listeners a test added, taken off after it whatever it checked. */
const listening: Array<() => void> = [];

/** A pi's context in `mode`, with what it was told and who had asked as it shut down. */
function context(mode: string) {
	const said: Array<{ line: string; kind: string }> = [];
	const askedAtShutdown: Array<string | undefined> = [];
	const ctx = {
		mode,
		ui: {
			notify: (line: string, kind: string) => said.push({ line, kind }),
		},
		shutdown: () => {
			askedAtShutdown.push(quitAsker());
		},
	};
	return { ctx, said, askedAtShutdown };
}

/** The exit listeners `run` adds, which pi's own end would call. */
function exitListenersOf(run: () => void): Array<() => void> {
	const before = process.listeners("exit");
	run();
	const added = process
		.listeners("exit")
		.filter((one) => !before.includes(one)) as Array<() => void>;
	listening.push(...added);
	return added;
}

afterEach(() => {
	for (const listener of listening.splice(0)) process.off("exit", listener);
	takeBackQuit(quitAsker() ?? "");
	vi.restoreAllMocks();
});

describe("refusing a start in pi's terminal", () => {
	it("says why on the screen, and names who asks before pi is asked to shut down", () => {
		const { ctx, said, askedAtShutdown } = context("tui");

		exitListenersOf(() => refuseStart(ctx, LINE, "carried-away"));

		expect(said).toEqual([{ line: LINE, kind: "error" }]);
		expect(askedAtShutdown, "shut down once, its asker already named").toEqual([
			`carried-away, refusing: ${LINE}`,
		]);
	});

	it("names whichever caller asked", () => {
		const { ctx, askedAtShutdown } = context("tui");

		exitListenersOf(() => refuseStart(ctx, LINE, "one-writer"));

		expect(askedAtShutdown).toEqual([`one-writer, refusing: ${LINE}`]);
	});

	it("ends with the code a holder takes as final, saying why once the screen is put back", () => {
		const { ctx } = context("tui");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run, should it ever be asked.
		}) as never);

		const added = exitListenersOf(() => refuseStart(ctx, LINE, "one-writer"));

		expect(exit, "pi's own shutdown ends it").not.toHaveBeenCalled();
		expect(added, "one exit listener sets the code").toHaveLength(1);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		const code = process.exitCode;
		added[0]?.();
		expect(process.exitCode).toBe(HELD_ELSEWHERE_EXIT);
		expect(write).toHaveBeenCalledWith(`\r\n${LINE}\r\n`);
		process.exitCode = code;
	});
});

describe("refusing a start outside a terminal", () => {
	it("says why on standard error and exits at once, asking no shutdown that would wait", () => {
		const { ctx, said, askedAtShutdown } = context("print");
		const exit = vi.spyOn(process, "exit").mockImplementation((() => {
			// Kept from ending the test run; the code is what's checked.
		}) as never);
		const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);

		const added = exitListenersOf(() => refuseStart(ctx, LINE, "one-writer"));

		expect(write).toHaveBeenCalledWith(`${LINE}\n`);
		expect(exit).toHaveBeenCalledWith(HELD_ELSEWHERE_EXIT);
		expect(said, "no screen is told").toEqual([]);
		expect(askedAtShutdown).toEqual([]);
		expect(added).toEqual([]);
	});
});
