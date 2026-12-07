/**
 * The quest a session was started on: the one its start named, by a
 * spawn or the launcher, as this pi first read it and loaded it.
 *
 * The quest a session has loaded is its own to move with the quest
 * tool. This one is not: nothing a session calls sets it, and the
 * first start of a session settles it for good, a start that named no
 * quest included. That is what lets a spawn from inside a sandbox give
 * this quest, and no other, to another machine
 * (`../verbs/spawn-stage.ts`, `refusedAway`).
 *
 * It lasts as long as the pi process, through a reload. A pi started
 * again, reopened or adopted reads no start of its own, so it is
 * started on none, which refuses rather than guesses.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../../../lib/core/session/slot.ts";

/** What a pi keeps of the session whose start it first read. */
interface StartedOn {
	/** The session that start was. */
	session?: string;
	/** The quest it named and loaded, if it named one. */
	quest?: string;
}

function kept(ctx: ExtensionContext): StartedOn {
	return sessionSlot<StartedOn>("pi:quest-started-on", ctx, () => ({}));
}

/**
 * Keep the quest this session's start named, once: a later start of
 * the same session, a reload's among them, changes nothing.
 */
export function noteStartedOn(
	ctx: ExtensionContext,
	quest: string | undefined,
): void {
	const session = ctx.sessionManager.getSessionId();
	const slot = kept(ctx);
	if (slot.session === session) return;
	slot.session = session;
	if (quest === undefined) delete slot.quest;
	else slot.quest = quest;
}

/** The quest this session was started on, if its start named one. */
export function startedOn(ctx: ExtensionContext): string | undefined {
	const slot = kept(ctx);
	return slot.session === ctx.sessionManager.getSessionId()
		? slot.quest
		: undefined;
}
