/**
 * Shell Habit Interceptor Extension
 *
 * Three habits the standing rules forbid and the prompt did not stop,
 * caught as the command runs (lib/internal/shell/shell-habits.ts says how
 * often each was seen).
 *
 * A trailing `| tail -N` or `| head -N` on a build or a test run is
 * dropped without a word: pi keeps the end of what a command prints and
 * saves the rest, so the pipe only held the output back, and the
 * command's own exit status is what comes back instead of tail's.
 *
 * `sleep` sends a call that sleeps ten seconds or more to the
 * background, where it holds nothing, and says so in its result: until
 * 6 December it refused such a call, and of 546 refusals in the week
 * before, 436 came back with the sleep dropped and 71 sent to the
 * background, each a turn spent on what the guard could do itself.
 * Where a call can't be handed off (under a script's call, in a print
 * or JSON run, or with no job host) it is refused as before, since
 * background there would run it in place and say nothing true. It is
 * mended only once every other check here has let the call through. A
 * pause that spins a core is still refused wherever it runs.
 *
 * `stash` refuses git stash saving work, naming what to do instead,
 * and `mixed-turn` refuses VM work chained after a build in one call,
 * which would hold a VM slot through the build, printing the call split
 * in two. These redirect, so a repeat of the same command goes ahead.
 *
 * `shell-edit` lets a redirect, `tee`, `sed -i` or `perl -i` onto a
 * file git tracks run, and its result names the files written past the
 * edit path. It refused once and let the repeat through, which held
 * work the person asked for until a second word and told the session
 * nothing the result can't. It is reported only once the sleep check
 * has let the call through, as said rather than fixed, since the guard
 * changed nothing. Set to block, it refuses every time.
 */

import { homedir } from "node:os";

import {
	type ExtensionAPI,
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { mendUnder, refusalUnder, sayUnder } from "../../lib/guardian/apply.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import {
	mixedTurnRefusal,
	shellEditRefusal,
	shellEditSaid,
	sleepRefusal,
	spinningPauseRefusal,
	stashRefusal,
	trackedShellEdits,
	withoutOutputCut,
} from "../../lib/internal/shell/shell-habits.ts";
import { couldHandOff } from "../../lib/jobs/hand-off.ts";
import { stripHeredocBodies, stripShellData } from "../../lib/shell/index.ts";

/** What a call sent to the background for its sleep says in its result. */
const SENT_BACK =
	"It sleeps ten seconds or more, so it was sent to the background rather than hold the session; its result arrives as a message of its own.";

export default function shellHabitInterceptor(pi: ExtensionAPI) {
	declareGuards(GUARDS.stash, GUARDS.sleep, GUARDS.shellEdit, GUARDS.mixedTurn);
	// The calls sent to the background for their sleep, by id.
	const sentBack = new Set<string>();
	// What a call's result is to say of the tracked files it rewrites.
	const rewrote = new Map<string, string>();
	pi.on(
		"tool_call",
		async (event, ctx): Promise<ToolCallEventResult | undefined> => {
			if (!isToolCallEventType("bash", event)) return;
			const command = event.input.command;
			const stripped = stripShellData(stripHeredocBodies(command));

			const stash = stashRefusal(stripped);
			if (stash) {
				return refusalUnder(
					GUARDS.stash.name,
					{ block: true, reason: stash },
					"git stash",
					command,
				);
			}
			const spinning = spinningPauseRefusal(stripped);
			if (spinning) {
				const refused = refusalUnder(
					GUARDS.sleep.name,
					{ block: true, reason: spinning },
					"A spinning pause",
					command,
				);
				if (refused) return refused;
			}
			const mixed = mixedTurnRefusal(command);
			if (mixed) {
				const refused = refusalUnder(
					GUARDS.mixedTurn.name,
					{ block: true, reason: mixed },
					"VM work chained after a build",
					command,
				);
				if (refused) return refused;
			}
			const edited = await trackedShellEdits(command, {
				cwd: ctx.cwd,
				home: homedir(),
			});
			const rewrite =
				edited.length > 0
					? sayUnder(
							GUARDS.shellEdit.name,
							{ block: true as const, reason: shellEditRefusal(edited) },
							"A shell rewrite of a tracked file",
							shellEditSaid(edited),
							command,
						)
					: {};
			if (rewrite.refusal) return rewrite.refusal;
			const sleep = inBackground(event.input)
				? undefined
				: sleepRefusal(stripped);
			if (sleep) {
				const verdict = { block: true as const, reason: sleep };
				if (!couldHandOff(event.toolCallId, ctx.mode, pi.events)) {
					const refused = refusalUnder(
						GUARDS.sleep.name,
						verdict,
						"A long sleep",
						command,
					);
					if (refused) return refused;
				} else {
					const input = event.input;
					const mended = mendUnder(
						GUARDS.sleep.name,
						verdict,
						"A long sleep",
						() => {
							Object.assign(input, { background: true });
							return SENT_BACK;
						},
						command,
					);
					if (mended.refusal) return mended.refusal;
					if (mended.mended) sentBack.add(event.toolCallId);
				}
			}
			// Said last: a call the sleep check refused wrote nothing.
			const wrote = rewrite.say?.();
			if (wrote) rewrote.set(event.toolCallId, wrote);

			const uncut = withoutOutputCut(command, stripped);
			if (uncut !== undefined) {
				(event.input as { command: string }).command = uncut;
			}
			return undefined;
		},
	);

	pi.on("tool_result", async (event) => {
		const said = [...(sentBack.delete(event.toolCallId) ? [SENT_BACK] : [])];
		const wrote = rewrote.get(event.toolCallId);
		if (wrote !== undefined) said.push(wrote);
		rewrote.delete(event.toolCallId);
		if (said.length === 0) return undefined;
		return {
			content: [
				...event.content,
				...said.map((text) => ({ type: "text" as const, text })),
			],
		};
	});

	// A call another guard blocked has no tool_result, only this.
	pi.on("tool_execution_end", async (event) => {
		sentBack.delete(event.toolCallId);
		rewrote.delete(event.toolCallId);
	});
}

/**
 * Whether a bash call was sent to the background from the start, so a
 * sleep in it holds nothing: on 7 November, 828 of the 872 long
 * sleeps agents sent again past the guard already ran with
 * `background: true`, polling a remote run or waiting on a timer.
 */
function inBackground(input: object): boolean {
	return "background" in input && input.background === true;
}
