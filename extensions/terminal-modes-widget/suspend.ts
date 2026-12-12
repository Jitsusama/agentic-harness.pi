/**
 * A held session's suspend key does nothing but say so.
 *
 * pi's suspend stops pi for a shell to continue, and a session a
 * holder keeps has no shell above it (lib/internal/session/
 * stays-running.ts). Taking the key before pi hears it spares the
 * screen being given back and drawn again, and tells the person why
 * nothing happened.
 */

import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { getKeybindings, isKeyRelease } from "@earendil-works/pi-tui";
import { SUSPEND_SAID } from "../../lib/internal/session/stays-running.ts";

/** Does `data` press the key the person bound to suspend. */
export type SuspendKey = (data: string) => boolean;

/** pi's own suspend key, as the person bound it. */
export const boundSuspend: SuspendKey = (data) =>
	!isKeyRelease(data) && getKeybindings().matches(data, "app.suspend");

/** How long a key's repeats say nothing more: it repeats while held. */
const SAID_EVERY_MS = 2_000;

/**
 * Take the suspend key from pi on `ui`, saying why it does nothing,
 * once for a key held down. Answers what gives the key back.
 */
export function takeSuspend(
	ui: Pick<ExtensionUIContext, "onTerminalInput" | "notify">,
	pressed: SuspendKey = boundSuspend,
	now: () => number = Date.now,
): () => void {
	let saidAt: number | undefined;
	return ui.onTerminalInput((data) => {
		if (!pressed(data)) return undefined;
		const at = now();
		if (saidAt === undefined || at - saidAt >= SAID_EVERY_MS) {
			saidAt = at;
			ui.notify(SUSPEND_SAID, "info");
		}
		return { consume: true };
	});
}
