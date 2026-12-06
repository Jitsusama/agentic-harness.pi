/**
 * The asks this peer opened, held true to what they are of. A tool
 * opens and closes an ask as it points at a look or keeps a to-do,
 * but a look leaves the person's list by ways no tool of this
 * session sees (he clears it, its change merges, it expires, its
 * quest ends), a to-do is found done by the desktop's daemon, and
 * either may be raised while no steward could be told. So a pass,
 * run on the looks clock, closes each kept ask whose look or to-do
 * no longer stands, and opens one for each that stands with none
 * kept.
 *
 * How each close is said is FZ9MFJ's ruling (bfa87cf8): settled only
 * where the person acted or a to-do's check passed, since every door
 * reads settled as his act, and withdrawn with why for the rest. An
 * ask opened for what already stood says so (`restates`), so nothing
 * is put to him twice.
 */

import {
	askKept,
	askOfLook,
	askOfToDo,
	asksKeptIn,
	type KeptAsk,
	lookOfAsk,
	toDoOfAsk,
} from "../../../lib/mesh/asks-kept.ts";
import {
	heldBy,
	type Look,
	looksListed,
} from "../../../lib/mesh/looks/looks.ts";
import { waitingOf } from "../../../lib/mesh/waiting.ts";
import {
	type AskClose,
	askClosed,
	askRestated,
	lookSaid,
	toDoSaid,
} from "./ask.ts";
import type { Local } from "./local.ts";

/**
 * How long a look or a to-do stands before a pass opens an ask for
 * it: the tool that raised it opens its own as it answers, and a pass
 * that ran between the two would open a second.
 */
const RESTATES_AFTER_MS = 2 * 60 * 1000;

/** The most asks a pass opens, so what already stood reaches the steward a few lines a minute. */
export const RESTATES_A_PASS = 8;

/** Why an ask is withdrawn whose look or to-do is nowhere to be read. */
const GONE = "it is no longer on his list";

/**
 * How the ask of `look` closes once the look has left the person's
 * list, or nothing while it stands.
 */
export function lookClose(look: Look): AskClose | undefined {
	if (look.state === "waiting" || look.state === "opened") return undefined;
	if (look.state === "cleared") return { settles: true };
	if (look.state === "expired") {
		return {
			withdraws:
				look.openedAt === undefined
					? "unopened for a day"
					: "opened, unanswered for a day",
		};
	}
	const { how } = look;
	if (how === undefined) return { withdraws: GONE };
	if (how === "merged" || how === "closed") {
		return { withdraws: `its change ${how}` };
	}
	if (how.startsWith("answered: ")) {
		return {
			settles: true,
			answered: how.slice("answered: ".length),
			...(look.answeredInWords && look.answer ? { words: look.answer } : {}),
		};
	}
	return how === "seen" ||
		how === "cleared by you" ||
		how.startsWith("reviewed by ")
		? { settles: true }
		: { withdraws: how };
}

/** What a pass is told of the quests its to-dos wait for. */
interface Standing {
	/** Whether a quest has concluded or been retired. */
	ended(quest: string): boolean;
}

/** How the kept ask `kept` closes now, with its title, or nothing while what it is of stands. */
function closeOf(
	at: Local,
	kept: KeptAsk,
	looks: readonly Look[],
	standing: Standing,
): { readonly close: AskClose; readonly title: string } | undefined {
	const lookId = lookOfAsk(kept.of);
	if (lookId !== undefined) {
		const look = looks.find((one) => one.id === lookId);
		const close = look ? lookClose(look) : { withdraws: GONE };
		const title = kept.title ?? look?.title ?? "a look";
		return close ? { close, title } : undefined;
	}
	const toDo = toDoOfAsk(kept.of);
	const folder = at.waiting?.folder;
	if (toDo === undefined || folder === undefined) return undefined;
	if (waitingOf(folder, toDo.quest).some((one) => one.id === toDo.id)) {
		return undefined;
	}
	return {
		close: standing.ended(toDo.quest)
			? { withdraws: "its quest ended" }
			: { settles: true },
		title: kept.title ?? toDo.id,
	};
}

/** Whether what was raised at `raised` has stood long enough for a pass to open its ask. */
const settledIn = (raised: string | undefined, now: Date): boolean => {
	const at = Date.parse(raised ?? "");
	return Number.isNaN(at) || now.getTime() - at >= RESTATES_AFTER_MS;
};

/**
 * Hold this peer's asks true: close each it opened whose look or
 * to-do no longer stands, and open one for each of its standing looks
 * and waiting to-dos that has none kept, a few a pass. Nothing where
 * this peer has no steward above it, and nothing thrown: a line that
 * can't go now is tried by the next pass.
 */
export async function asksHeldTrue(
	at: Local,
	standing: Standing,
	now: Date = new Date(),
): Promise<void> {
	const dir = at.asks;
	// With no steward nothing could be told: nothing is read for it.
	if (!dir || at.peer.stewardedBy === undefined) return;
	// Off the thread, as the looks clock reads them: a host runs every
	// conversation's pass on one thread, and the list holds every look
	// there ever was.
	const looks = at.looks ? await looksListed(at.looks) : [];
	const mine = asksKeptIn(dir, now.getTime()).filter(
		(one) => one.from === at.peer.signature,
	);
	for (const kept of mine) {
		const closing = closeOf(at, kept, looks, standing);
		if (closing) await askClosed(at, kept.of, closing.close, closing.title);
	}
	// Each read as its tool reads it: a look's holder from this peer's
	// presence, a to-do's quest from where mesh_wait keeps it.
	const holds = at.presences.of(at.peer.session)?.quest;
	const pointer = {
		session: at.peer.session,
		...(holds ? { quest: holds } : {}),
	};
	const quest = at.waiting?.quest();
	const unsaid = (of: string) => askKept(dir, of, now.getTime()) === undefined;
	const folder = at.waiting?.folder;
	const restated = [
		...looks
			.filter(
				(look) =>
					lookClose(look) === undefined &&
					heldBy(look, pointer) &&
					settledIn(look.at, now),
			)
			.map((look) => ({
				of: askOfLook(look.id),
				said: lookSaid(look),
				raised: look.at,
			})),
		...(quest && folder ? waitingOf(folder, quest) : [])
			.filter(
				(item) =>
					item.owner?.session === at.peer.session &&
					settledIn(item.raisedAt, now),
			)
			.map((item) => ({
				of: askOfToDo(item.quest, item.id),
				said: toDoSaid(item),
				raised: item.raisedAt,
			})),
	]
		.filter((one) => unsaid(one.of))
		.slice(0, RESTATES_A_PASS);
	for (const one of restated) {
		await askRestated(at, one.of, one.said, one.raised, now);
	}
}
