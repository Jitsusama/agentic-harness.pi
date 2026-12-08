/**
 * Ending a plain pi that must not open its conversation, saying why:
 * one a host holds (one-writer-workflow), or one carried to another
 * machine (carried-away-workflow). Both end with
 * {@link HELD_ELSEWHERE_EXIT}, so a holder or unit takes the end as
 * final rather than starting the pi again.
 */

import { HELD_ELSEWHERE_EXIT } from "./one-writer.ts";
import { askQuit } from "./quit-asker.ts";

/** What refusing a start needs of pi's context. */
export interface Refusing {
	/** How pi runs: in its terminal as `tui`, or anything else. */
	readonly mode: string;
	readonly ui: { notify(line: string, kind: "error"): void };
	shutdown(): void;
}

/**
 * End this pi, saying `line`, with `who` named as the quit's asker. In
 * its terminal, pi's own shutdown puts the screen back first and an
 * exit listener sets the code, as a park does; elsewhere pi's shutdown
 * waits for a command or run that must not come, so it exits at once.
 */
export function refuseStart(ctx: Refusing, line: string, who: string): void {
	if (ctx.mode === "tui") {
		ctx.ui.notify(line, "error");
		// pi ends a quit with process.exit(0); an exit listener's code wins.
		process.once("exit", () => {
			process.exitCode = HELD_ELSEWHERE_EXIT;
			process.stderr.write(`\r\n${line}\r\n`);
		});
		askQuit(`${who}, refusing: ${line}`);
		ctx.shutdown();
		return;
	}
	process.stderr.write(`${line}\n`);
	process.exit(HELD_ELSEWHERE_EXIT);
}
