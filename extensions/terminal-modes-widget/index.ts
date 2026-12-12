/**
 * Terminal Modes Widget Extension
 *
 * Says pi's terminal modes again whenever its terminal changes size, and
 * draws the whole screen afresh. A held session is shown by a terminal
 * that joins it later and was never told the modes pi entered as it
 * started: after the 30 October restore, every window Joel used lacked
 * the mouse, bracketed paste and the alternate screen, and one lost its
 * editor's bottom rule. A joining terminal changes the size pi reads, so
 * a resize is when to say them. Entering a mode pi is already in changes
 * nothing (lib/ui/terminal-modes.ts), and the holder, which replays the
 * modes it saw itself, agrees (4UHC5Q, 3f071854).
 *
 * It also keeps pi-tui's log of full redraws on (redraws.ts), to count
 * which kind comes most before the dock changes.
 *
 * And it keeps a held session from being left stopped: no shell
 * stands above one to wake it, so its process hears the terminal stop
 * signal from its first session's start for as long as it lives,
 * which keeps it running, and each session takes the suspend key that
 * would send it (suspend.ts, lib/internal/session/stays-running.ts).
 * On 12 December a session Joel was typing into stood stopped and
 * blank.
 *
 * It holds no rows of its own: the widget is how an extension is handed
 * pi's TUI, and it draws nothing.
 */

import {
	type ExtensionAPI,
	getAgentDir,
} from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { sessionEnv } from "../../lib/core/session/env.ts";
import { hosted } from "../../lib/core/session/host.ts";
import { keepsRunning } from "../../lib/internal/session/stays-running.ts";
import { drawsToTerminal } from "../../lib/ui/dock.ts";
import { enterModes, modesOf } from "../../lib/ui/terminal-modes.ts";
import { countRedraws } from "./redraws.ts";
import { takeSuspend } from "./suspend.ts";

const KEY = "terminal-modes";

export default function terminalModesWidget(pi: ExtensionAPI) {
	let tui: TUI | undefined;
	const sayAgain = () => {
		if (!tui) return;
		tui.terminal.write(enterModes(modesOf(tui)));
		tui.requestRender(true);
	};
	let giveKeyBack: (() => void) | undefined;
	const stop = () => {
		process.stdout.off("resize", sayAgain);
		tui = undefined;
		giveKeyBack?.();
		giveKeyBack = undefined;
	};

	pi.on("session_start", async (_event, ctx) => {
		stop();
		// A host suspends only the viewer that pressed the key, and its
		// process is no conversation's to guard.
		const held = !hosted() && Boolean(process.env.MYCELIUM_HELD);
		// The process's guard, not this session's: it stays on through
		// this session's end, a reload and whatever starts next.
		if (held) keepsRunning(process);
		if (!drawsToTerminal(ctx)) return;
		countRedraws(sessionEnv(ctx), getAgentDir());
		ctx.ui.setWidget(KEY, (given) => {
			tui = given;
			return { render: () => [], invalidate: () => {} };
		});
		process.stdout.on("resize", sayAgain);
		if (!held) return;
		try {
			giveKeyBack = takeSuspend(ctx.ui);
		} catch {
			// The key is a courtesy: untaken, pi gives its terminal back
			// at it and the guard has it draw again at once.
		}
	});

	pi.on("session_shutdown", async () => stop());
}
